using System.Collections.Concurrent;
using System.Net;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using XNK.Core.Entities;
using XNK.Infrastructure.Data;

namespace XNK.API.Security;

public sealed record AdminSecurityPolicyDto(
    bool PinConfigured,
    bool RequirePinOnEnter,
    bool RequirePinOnCritical,
    bool RequireSecretKey,
    bool ServerSecretKeyConfigured,
    int ElevationTimeoutMinutes,
    DateTime? UpdatedAt,
    string? UpdatedBy
);

public sealed record AdminElevationPayload(
    string Uid,
    string Role,
    string Ip,
    long Iat,
    long Exp,
    string Nonce
);

public sealed record BannedIpCacheEntry(
    Guid Id,
    string IpAddress,
    string Reason,
    DateTime? ExpiresAt
);

public sealed record CachedRbacUser(
    Guid Id,
    bool IsActive,
    int TokenVersion,
    string RoleName,
    IReadOnlyList<Permission> Permissions,
    long ExpiresAtUnixMs
);

/// <summary>
/// Centralized security engine for Super Admin Step-Up Authentication (BCrypt PIN/Password +
/// HMAC-SHA256 Server-Secret Elevation Token + Revocation List + Real-Time IP Ban Firewall).
/// </summary>
public class AdminSecurityService
{
    private readonly IConfiguration _config;
    private readonly ILogger<AdminSecurityService> _logger;
    private readonly byte[] _hmacSecret;
    private readonly string? _configuredMasterPassphrase;

    // Revoked elevation token nonces (until expiry)
    private readonly ConcurrentDictionary<string, long> _revokedNonces = new();

    // Live IP ban cache (ip -> entry), refreshed from PostgreSQL and updated immediately on ban/unban
    private readonly ConcurrentDictionary<string, BannedIpCacheEntry> _bannedIps = new(StringComparer.OrdinalIgnoreCase);
    private volatile bool _ipCacheLoaded;
    private readonly SemaphoreSlim _ipCacheLock = new(1, 1);

    // Live Navigation Maintenance cache (enforced server-side by RbacAuthorizationFilter -> HTTP 503)
    private volatile HashSet<string> _maintenanceTabs = new(StringComparer.OrdinalIgnoreCase);
    private volatile string _maintenanceMessage = "Phân hệ này đang được Quản trị viên bảo trì định kỳ. Vui lòng quay lại sau.";

    // High-speed in-memory RBAC user snapshot cache (30s TTL + instant invalidation via AppDbContext.RbacDataChanged)
    private readonly ConcurrentDictionary<Guid, CachedRbacUser> _rbacUserCache = new();
    private const long RbacCacheTtlMs = 30_000;

    // Public branding & active announcements micro-cache (invalidated instantly on Admin updates)
    private volatile object? _cachedPublicBranding;
    private long _cachedPublicBrandingExpiresMs;
    private readonly ConcurrentDictionary<string, (object Data, long ExpiresMs)> _announcementsCache = new(StringComparer.OrdinalIgnoreCase);

    // Cached Public WAN IP for local/private-network deployments (refreshed lazily every 15 min)
    private static readonly HttpClient PublicIpHttp = new() { Timeout = TimeSpan.FromMilliseconds(2500) };
    private volatile string? _cachedPublicWanIp;
    private long _publicWanIpFetchedAtUnix;
    private int _publicWanIpRefreshing;

    private static readonly JsonSerializerOptions JsonOpts = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        PropertyNameCaseInsensitive = true
    };

    public AdminSecurityService(IConfiguration config, ILogger<AdminSecurityService> logger)
    {
        _config = config;
        _logger = logger;

        var rawSecret = config["AdminSecurity:SecretKey"];
        if (string.IsNullOrWhiteSpace(rawSecret))
        {
            // Derive a dedicated HMAC key from Jwt:Key + domain separator (NEVER exposed to frontend)
            var jwtKey = config["Jwt:Key"] ?? "IMEX_N_DEFAULT_FALLBACK_KEY_CHANGE_IN_PROD";
            rawSecret = $"{jwtKey}::IMEX_N_SUPER_ADMIN_VAULT_HMAC_V1";
        }
        _hmacSecret = SHA256.HashData(Encoding.UTF8.GetBytes(rawSecret));

        var masterPass = config["AdminSecurity:MasterPassphrase"];
        _configuredMasterPassphrase = string.IsNullOrWhiteSpace(masterPass) ? null : masterPass.Trim();

        AppDbContext.RbacDataChanged += InvalidateRbacCache;
    }

    public void InvalidateRbacCache(Guid? userId = null)
    {
        if (userId.HasValue) _rbacUserCache.TryRemove(userId.Value, out _);
        else _rbacUserCache.Clear();
    }

    public async Task<CachedRbacUser?> GetOrLoadRbacUserAsync(Guid userId, AppDbContext db)
    {
        var nowMs = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
        if (_rbacUserCache.TryGetValue(userId, out var cached) && cached.ExpiresAtUnixMs > nowMs)
            return cached;

        var dbUser = await db.Users
            .AsNoTracking()
            .Include(u => u.Role)
                .ThenInclude(r => r.Permissions)
            .FirstOrDefaultAsync(u => u.Id == userId && !u.IsDeleted);

        if (dbUser == null)
        {
            _rbacUserCache.TryRemove(userId, out _);
            return null;
        }

        var snapshot = new CachedRbacUser(
            Id: dbUser.Id,
            IsActive: dbUser.IsActive,
            TokenVersion: dbUser.TokenVersion,
            RoleName: dbUser.Role?.Name ?? string.Empty,
            Permissions: dbUser.Role?.Permissions?.ToList() ?? new List<Permission>(),
            ExpiresAtUnixMs: nowMs + RbacCacheTtlMs
        );
        _rbacUserCache[userId] = snapshot;
        return snapshot;
    }

    public bool TryGetCachedPublicBranding(out object? payload)
    {
        var nowMs = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
        var data = _cachedPublicBranding;
        if (data != null && Volatile.Read(ref _cachedPublicBrandingExpiresMs) > nowMs)
        {
            payload = data;
            return true;
        }
        payload = null;
        return false;
    }

    public void SetCachedPublicBranding(object payload)
    {
        _cachedPublicBranding = payload;
        Volatile.Write(ref _cachedPublicBrandingExpiresMs, DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() + 60_000);
    }

    public void InvalidatePublicBrandingCache()
    {
        _cachedPublicBranding = null;
        Volatile.Write(ref _cachedPublicBrandingExpiresMs, 0);
    }

    public bool TryGetCachedAnnouncements(string roleKey, out object? data)
    {
        var nowMs = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
        if (_announcementsCache.TryGetValue(roleKey, out var entry) && entry.ExpiresMs > nowMs)
        {
            data = entry.Data;
            return true;
        }
        data = null;
        return false;
    }

    public void SetCachedAnnouncements(string roleKey, object data)
    {
        _announcementsCache[roleKey] = (data, DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() + 30_000);
    }

    public void InvalidateAnnouncementsCache() => _announcementsCache.Clear();

    public bool HasServerMasterPassphrase => !string.IsNullOrEmpty(_configuredMasterPassphrase);

    public bool VerifyMasterPassphrase(string? candidate)
    {
        if (string.IsNullOrEmpty(_configuredMasterPassphrase)) return true;
        if (string.IsNullOrEmpty(candidate)) return false;
        var expected = SHA256.HashData(Encoding.UTF8.GetBytes(_configuredMasterPassphrase));
        var actual = SHA256.HashData(Encoding.UTF8.GetBytes(candidate.Trim()));
        return CryptographicOperations.FixedTimeEquals(expected, actual);
    }

    public (string Token, DateTime ExpiresAtUtc, string Nonce) IssueElevationToken(Guid userId, string clientIp, int timeoutMinutes)
    {
        var safeMinutes = Math.Clamp(timeoutMinutes, 5, 120);
        var now = DateTimeOffset.UtcNow;
        var exp = now.AddMinutes(safeMinutes);
        var nonce = Convert.ToHexString(RandomNumberGenerator.GetBytes(16)).ToLowerInvariant();

        var payload = new AdminElevationPayload(
            Uid: userId.ToString("D"),
            Role: "Admin",
            Ip: NormalizeIp(clientIp),
            Iat: now.ToUnixTimeSeconds(),
            Exp: exp.ToUnixTimeSeconds(),
            Nonce: nonce
        );

        var payloadBytes = Encoding.UTF8.GetBytes(JsonSerializer.Serialize(payload, JsonOpts));
        var payloadB64 = Base64UrlEncode(payloadBytes);
        var sigB64 = Base64UrlEncode(ComputeHmac(payloadB64));
        return ($"{payloadB64}.{sigB64}", exp.UtcDateTime, nonce);
    }

    public (bool Valid, AdminElevationPayload? Payload, string Error) ValidateElevationToken(
        string? token, Guid expectedUserId, string? currentIp = null)
    {
        if (string.IsNullOrWhiteSpace(token))
            return (false, null, "Yêu cầu xác thực mã PIN / mật khẩu Quản trị viên.");

        var parts = token.Trim().Split('.');
        if (parts.Length != 2)
            return (false, null, "Mã phiên Quản trị viên không hợp lệ.");

        var expectedSig = ComputeHmac(parts[0]);
        byte[] providedSig;
        try { providedSig = Base64UrlDecode(parts[1]); }
        catch { return (false, null, "Chữ ký phiên Quản trị viên không hợp lệ."); }

        if (!CryptographicOperations.FixedTimeEquals(expectedSig, providedSig))
            return (false, null, "Chữ ký phiên Quản trị viên không khớp Secret Key máy chủ.");

        AdminElevationPayload? payload;
        try
        {
            var json = Encoding.UTF8.GetString(Base64UrlDecode(parts[0]));
            payload = JsonSerializer.Deserialize<AdminElevationPayload>(json, JsonOpts);
        }
        catch
        {
            return (false, null, "Dữ liệu phiên Quản trị viên bị lỗi.");
        }

        if (payload == null || !string.Equals(payload.Role, "Admin", StringComparison.OrdinalIgnoreCase))
            return (false, null, "Phiên không mang quyền Quản trị viên.");

        if (!Guid.TryParse(payload.Uid, out var tokenUid) || tokenUid != expectedUserId)
            return (false, null, "Phiên Quản trị viên không khớp tài khoản hiện tại.");

        var nowUnix = DateTimeOffset.UtcNow.ToUnixTimeSeconds();
        if (payload.Exp <= nowUnix)
            return (false, null, "Phiên mở khóa Quản trị viên đã hết hạn. Vui lòng nhập lại mã PIN / mật khẩu.");

        if (_revokedNonces.ContainsKey(payload.Nonce))
            return (false, null, "Phiên mở khóa Quản trị viên đã bị khóa thủ công.");

        if (!string.IsNullOrWhiteSpace(currentIp) && !string.IsNullOrWhiteSpace(payload.Ip))
        {
            if (!string.Equals(NormalizeIp(currentIp), NormalizeIp(payload.Ip), StringComparison.OrdinalIgnoreCase))
                return (false, null, "Địa chỉ IP đã thay đổi so với phiên mở khóa ban đầu. Vui lòng xác thực lại.");
        }

        return (true, payload, string.Empty);
    }

    public void RevokeElevationToken(string? token)
    {
        if (string.IsNullOrWhiteSpace(token)) return;
        var parts = token.Trim().Split('.');
        if (parts.Length != 2) return;
        try
        {
            var json = Encoding.UTF8.GetString(Base64UrlDecode(parts[0]));
            var payload = JsonSerializer.Deserialize<AdminElevationPayload>(json, JsonOpts);
            if (payload != null && !string.IsNullOrWhiteSpace(payload.Nonce))
            {
                _revokedNonces[payload.Nonce] = payload.Exp;
                PruneExpiredRevocations();
            }
        }
        catch { }
    }

    private void PruneExpiredRevocations()
    {
        var now = DateTimeOffset.UtcNow.ToUnixTimeSeconds();
        foreach (var kv in _revokedNonces)
        {
            if (kv.Value <= now) _revokedNonces.TryRemove(kv.Key, out _);
        }
    }

    // ─── Admin Security Policy Persistence (PostgreSQL) ────────────────────────
    public async Task<(AdminSecurityPolicyDto Policy, string? PinHash)> LoadPolicyAsync(AppDbContext db)
    {
        var conn = (NpgsqlConnection)db.Database.GetDbConnection();
        if (conn.State != System.Data.ConnectionState.Open) await conn.OpenAsync();

        await using var cmd = new NpgsqlCommand(@"
            SELECT admin_pin_hash, require_pin_on_enter, require_pin_on_critical,
                   require_secret_key, elevation_timeout_minutes, updated_at, updated_by
            FROM admin_security_state
            WHERE id = 1;", conn);

        await using var r = await cmd.ExecuteReaderAsync();
        if (await r.ReadAsync())
        {
            var pinHash = r.IsDBNull(0) ? null : r.GetString(0);
            var dto = new AdminSecurityPolicyDto(
                PinConfigured: !string.IsNullOrWhiteSpace(pinHash),
                RequirePinOnEnter: r.GetBoolean(1),
                RequirePinOnCritical: r.GetBoolean(2),
                RequireSecretKey: r.GetBoolean(3),
                ServerSecretKeyConfigured: HasServerMasterPassphrase,
                ElevationTimeoutMinutes: Math.Clamp(r.GetInt32(4), 5, 120),
                UpdatedAt: r.IsDBNull(5) ? null : r.GetDateTime(5),
                UpdatedBy: r.IsDBNull(6) ? null : r.GetString(6)
            );
            return (dto, pinHash);
        }

        return (new AdminSecurityPolicyDto(
            PinConfigured: false,
            RequirePinOnEnter: true,
            RequirePinOnCritical: true,
            RequireSecretKey: false,
            ServerSecretKeyConfigured: HasServerMasterPassphrase,
            ElevationTimeoutMinutes: 15,
            UpdatedAt: null,
            UpdatedBy: null
        ), null);
    }

    public async Task SavePolicyAsync(
        AppDbContext db,
        string? newPinHash,
        bool clearPin,
        bool requirePinOnEnter,
        bool requirePinOnCritical,
        bool requireSecretKey,
        int elevationTimeoutMinutes,
        string updatedBy)
    {
        var conn = (NpgsqlConnection)db.Database.GetDbConnection();
        if (conn.State != System.Data.ConnectionState.Open) await conn.OpenAsync();

        var (_, existingPinHash) = await LoadPolicyAsync(db);
        var finalPinHash = clearPin ? null : (newPinHash ?? existingPinHash);
        var safeTimeout = Math.Clamp(elevationTimeoutMinutes, 5, 120);

        await using var cmd = new NpgsqlCommand(@"
            INSERT INTO admin_security_state
                (id, admin_pin_hash, require_pin_on_enter, require_pin_on_critical, require_secret_key, elevation_timeout_minutes, updated_at, updated_by)
            VALUES (1, @pin, @enter, @crit, @sec, @timeout, @ts, @by)
            ON CONFLICT (id) DO UPDATE SET
                admin_pin_hash = EXCLUDED.admin_pin_hash,
                require_pin_on_enter = EXCLUDED.require_pin_on_enter,
                require_pin_on_critical = EXCLUDED.require_pin_on_critical,
                require_secret_key = EXCLUDED.require_secret_key,
                elevation_timeout_minutes = EXCLUDED.elevation_timeout_minutes,
                updated_at = EXCLUDED.updated_at,
                updated_by = EXCLUDED.updated_by;", conn);

        cmd.Parameters.AddWithValue("pin", (object?)finalPinHash ?? DBNull.Value);
        cmd.Parameters.AddWithValue("enter", requirePinOnEnter);
        cmd.Parameters.AddWithValue("crit", requirePinOnCritical);
        cmd.Parameters.AddWithValue("sec", requireSecretKey);
        cmd.Parameters.AddWithValue("timeout", safeTimeout);
        cmd.Parameters.AddWithValue("ts", DateTime.UtcNow);
        cmd.Parameters.AddWithValue("by", updatedBy);
        await cmd.ExecuteNonQueryAsync();
    }

    // ─── Live IP Ban Firewall Cache ────────────────────────────────────────────
    public async Task RefreshIpBanCacheAsync(IServiceProvider services)
    {
        await _ipCacheLock.WaitAsync();
        try
        {
            using var scope = services.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            await ReloadIpBanCacheInternalAsync(db);
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Could not refresh IP ban cache from PostgreSQL.");
        }
        finally
        {
            _ipCacheLock.Release();
        }
    }

    public async Task ReloadIpBanCacheInternalAsync(AppDbContext db)
    {
        var conn = (NpgsqlConnection)db.Database.GetDbConnection();
        if (conn.State != System.Data.ConnectionState.Open) await conn.OpenAsync();

        var fresh = new Dictionary<string, BannedIpCacheEntry>(StringComparer.OrdinalIgnoreCase);
        await using var cmd = new NpgsqlCommand(@"
            SELECT id, ip_address, reason, expires_at
            FROM admin_banned_ips
            WHERE is_active = true AND (expires_at IS NULL OR expires_at > NOW());", conn);

        await using var r = await cmd.ExecuteReaderAsync();
        while (await r.ReadAsync())
        {
            var ip = NormalizeIp(r.GetString(1));
            fresh[ip] = new BannedIpCacheEntry(
                Id: r.GetGuid(0),
                IpAddress: ip,
                Reason: r.IsDBNull(2) ? string.Empty : r.GetString(2),
                ExpiresAt: r.IsDBNull(3) ? null : r.GetDateTime(3)
            );
        }

        _bannedIps.Clear();
        foreach (var kv in fresh)
            _bannedIps[kv.Key] = kv.Value;

        _ipCacheLoaded = true;
    }

    public async Task<(bool IsBanned, BannedIpCacheEntry? Entry)> CheckIpBannedAsync(string? rawIp, IServiceProvider services)
    {
        if (!_ipCacheLoaded)
            await RefreshIpBanCacheAsync(services);

        var ip = NormalizeIp(rawIp);
        if (string.IsNullOrEmpty(ip) || !IsPublicIpAddress(ip)) return (false, null);

        if (_bannedIps.TryGetValue(ip, out var entry))
        {
            if (entry.ExpiresAt.HasValue && entry.ExpiresAt.Value <= DateTime.UtcNow)
            {
                _bannedIps.TryRemove(ip, out _);
                return (false, null);
            }
            return (true, entry);
        }
        return (false, null);
    }

    // ─── Navigation Maintenance Cache (Server-Side Enforcement) ────────────────
    public async Task ReloadNavigationCacheInternalAsync(AppDbContext db)
    {
        try
        {
            var conn = (NpgsqlConnection)db.Database.GetDbConnection();
            if (conn.State != System.Data.ConnectionState.Open) await conn.OpenAsync();
            await using var cmd = new NpgsqlCommand(
                "SELECT value::text FROM admin_platform_config WHERE key = 'navigation';", conn);
            var raw = await cmd.ExecuteScalarAsync() as string;
            if (string.IsNullOrWhiteSpace(raw))
            {
                UpdateNavigationCache(Array.Empty<string>(), null);
                return;
            }
            using var doc = JsonDocument.Parse(raw);
            var tabs = new List<string>();
            if (doc.RootElement.TryGetProperty("maintenanceTabs", out var arr) && arr.ValueKind == JsonValueKind.Array)
            {
                foreach (var el in arr.EnumerateArray())
                {
                    var t = el.GetString();
                    if (!string.IsNullOrWhiteSpace(t)) tabs.Add(t.Trim());
                }
            }
            string? msg = null;
            if (doc.RootElement.TryGetProperty("maintenanceMessage", out var msgEl) && msgEl.ValueKind == JsonValueKind.String)
                msg = msgEl.GetString();
            UpdateNavigationCache(tabs, msg);
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Could not load navigation maintenance cache.");
        }
    }

    public void UpdateNavigationCache(IEnumerable<string>? maintenanceTabs, string? message)
    {
        var set = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        if (maintenanceTabs != null)
        {
            foreach (var t in maintenanceTabs)
            {
                var clean = (t ?? string.Empty).Trim();
                if (!string.IsNullOrWhiteSpace(clean) && !string.Equals(clean, "admin-center", StringComparison.OrdinalIgnoreCase))
                    set.Add(clean);
            }
        }
        _maintenanceTabs = set;
        if (!string.IsNullOrWhiteSpace(message))
            _maintenanceMessage = message.Trim();
    }

    public (bool InMaintenance, string Message) CheckTabMaintenance(string? tab)
    {
        if (string.IsNullOrWhiteSpace(tab)) return (false, string.Empty);
        return _maintenanceTabs.Contains(tab.Trim()) ? (true, _maintenanceMessage) : (false, string.Empty);
    }

    // ─── Real Client Public IP Resolution (Proxy Headers + WAN Fallback) ───────
    public string? CachedPublicWanIp => _cachedPublicWanIp;

    public async Task<string?> WarmPublicWanIpAsync()
    {
        var now = DateTimeOffset.UtcNow.ToUnixTimeSeconds();
        if (!string.IsNullOrEmpty(_cachedPublicWanIp) && now - Interlocked.Read(ref _publicWanIpFetchedAtUnix) < 900)
            return _cachedPublicWanIp;

        if (Interlocked.CompareExchange(ref _publicWanIpRefreshing, 1, 0) != 0)
            return _cachedPublicWanIp;

        try
        {
            foreach (var endpoint in new[] { "https://api.ipify.org", "https://icanhazip.com", "https://ifconfig.me/ip" })
            {
                try
                {
                    var text = (await PublicIpHttp.GetStringAsync(endpoint)).Trim();
                    var norm = NormalizeIp(text);
                    if (IsPublicIpAddress(norm))
                    {
                        _cachedPublicWanIp = norm;
                        Interlocked.Exchange(ref _publicWanIpFetchedAtUnix, DateTimeOffset.UtcNow.ToUnixTimeSeconds());
                        return norm;
                    }
                }
                catch { /* try next echo endpoint */ }
            }
        }
        finally
        {
            Interlocked.Exchange(ref _publicWanIpRefreshing, 0);
        }
        return _cachedPublicWanIp;
    }

    public string ResolveClientPublicIp(HttpContext? httpContext)
    {
        if (httpContext == null)
            return _cachedPublicWanIp ?? "127.0.0.1";

        if (httpContext.Items.TryGetValue("XnkResolvedPublicIp", out var cachedObj) && cachedObj is string cached && !string.IsNullOrWhiteSpace(cached))
            return cached;

        // 1. Check trusted reverse-proxy headers (Cloudflare / Nginx / Caddy on VPS)
        string? firstValidAny = null;
        foreach (var headerName in new[] { "CF-Connecting-IP", "True-Client-IP", "X-Real-IP", "X-Forwarded-For" })
        {
            var rawHeader = httpContext.Request.Headers[headerName].FirstOrDefault();
            if (string.IsNullOrWhiteSpace(rawHeader)) continue;

            foreach (var part in rawHeader.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
            {
                var candidate = NormalizeIp(part);
                if (!IsValidIpAddress(candidate)) continue;
                firstValidAny ??= candidate;
                if (IsPublicIpAddress(candidate))
                    return candidate;
            }
        }

        // 2. Direct socket remote IP
        var remote = NormalizeIp(httpContext.Connection.RemoteIpAddress?.ToString());
        if (IsPublicIpAddress(remote))
            return remote;

        // 3. Localhost / Private LAN deployment -> return detected real Public WAN IP
        var now = DateTimeOffset.UtcNow.ToUnixTimeSeconds();
        if (string.IsNullOrEmpty(_cachedPublicWanIp) || now - Interlocked.Read(ref _publicWanIpFetchedAtUnix) >= 900)
        {
            _ = Task.Run(WarmPublicWanIpAsync);
        }

        if (!string.IsNullOrEmpty(_cachedPublicWanIp))
            return _cachedPublicWanIp;

        return !string.IsNullOrEmpty(firstValidAny) ? firstValidAny : (string.IsNullOrEmpty(remote) ? "127.0.0.1" : remote);
    }

    public static bool IsPublicIpAddress(string? rawIp)
    {
        var ipStr = NormalizeIp(rawIp);
        if (string.IsNullOrWhiteSpace(ipStr) || !IPAddress.TryParse(ipStr, out var addr))
            return false;

        if (addr.IsIPv4MappedToIPv6)
            addr = addr.MapToIPv4();

        if (IPAddress.IsLoopback(addr)) return false;

        if (addr.AddressFamily == System.Net.Sockets.AddressFamily.InterNetwork)
        {
            var b = addr.GetAddressBytes();
            if (b[0] == 0) return false;                                     // 0.0.0.0/8 (this network)
            if (b[0] == 10) return false;                                    // 10.0.0.0/8 (RFC1918 private)
            if (b[0] == 100 && b[1] >= 64 && b[1] <= 127) return false;      // 100.64.0.0/10 (CGNAT)
            if (b[0] == 127) return false;                                   // 127.0.0.0/8 (loopback)
            if (b[0] == 169 && b[1] == 254) return false;                    // 169.254.0.0/16 (link-local)
            if (b[0] == 172 && b[1] >= 16 && b[1] <= 31) return false;       // 172.16.0.0/12 (RFC1918 private)
            if (b[0] == 192 && b[1] == 168) return false;                    // 192.168.0.0/16 (RFC1918 private)
            if (b[0] == 192 && b[1] == 0 && b[2] == 0) return false;         // 192.0.0.0/24 (IETF protocol)
            if (b[0] >= 224) return false;                                   // Multicast & reserved >= 224.0.0.0
            return true;
        }

        if (addr.AddressFamily == System.Net.Sockets.AddressFamily.InterNetworkV6)
        {
            if (addr.Equals(IPAddress.IPv6None) || addr.Equals(IPAddress.IPv6Any)) return false;
            if (addr.IsIPv6LinkLocal || addr.IsIPv6SiteLocal || addr.IsIPv6Multicast || addr.IsIPv6Teredo) return false;
            var b = addr.GetAddressBytes();
            if ((b[0] & 0xFE) == 0xFC) return false;                         // fc00::/7 Unique Local (ULA)
            return true;
        }

        return false;
    }

    public async Task IncrementBanHitAsync(Guid banId, IServiceProvider services)
    {
        try
        {
            using var scope = services.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var conn = (NpgsqlConnection)db.Database.GetDbConnection();
            if (conn.State != System.Data.ConnectionState.Open) await conn.OpenAsync();
            await using var cmd = new NpgsqlCommand(
                "UPDATE admin_banned_ips SET hit_count = hit_count + 1 WHERE id = @id;", conn);
            cmd.Parameters.AddWithValue("id", banId);
            await cmd.ExecuteNonQueryAsync();
        }
        catch { /* non-blocking telemetry */ }
    }

    public static string NormalizeIp(string? ip)
    {
        var s = (ip ?? string.Empty).Trim();
        if (s == "::1" || s == "::ffff:127.0.0.1") return "127.0.0.1";
        if (s.StartsWith("::ffff:", StringComparison.OrdinalIgnoreCase))
            s = s[7..];
        return s;
    }

    public static bool IsValidIpAddress(string? rawIp)
    {
        var ip = NormalizeIp(rawIp);
        return !string.IsNullOrWhiteSpace(ip) && IPAddress.TryParse(ip, out _);
    }

    private byte[] ComputeHmac(string data)
    {
        using var hmac = new HMACSHA256(_hmacSecret);
        return hmac.ComputeHash(Encoding.UTF8.GetBytes(data));
    }

    private static string Base64UrlEncode(byte[] bytes) =>
        Convert.ToBase64String(bytes).TrimEnd('=').Replace('+', '-').Replace('/', '_');

    private static byte[] Base64UrlDecode(string s)
    {
        var padded = s.Replace('-', '+').Replace('_', '/');
        var mod = padded.Length % 4;
        if (mod == 2) padded += "==";
        else if (mod == 3) padded += "=";
        return Convert.FromBase64String(padded);
    }
}
