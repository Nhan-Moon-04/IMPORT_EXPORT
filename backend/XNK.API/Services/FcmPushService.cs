using System.Net.Http.Headers;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using XNK.Infrastructure.Data;

namespace XNK.API.Services;

public class FcmCredentialStatus
{
    public bool Configured { get; set; }
    public string? ProjectId { get; set; }
    public string? ClientEmail { get; set; }
    public string Source { get; set; } = "none"; // env | file | none
    public string? Error { get; set; }
}

public class FcmSendResult
{
    public int TargetCount { get; set; }
    public int SuccessCount { get; set; }
    public int FailCount { get; set; }
    public List<string> Errors { get; set; } = new();
    public List<string> DeactivatedTokens { get; set; } = new();
}

internal class FirebaseServiceAccount
{
    public string Type { get; set; } = string.Empty;
    public string ProjectId { get; set; } = string.Empty;
    public string PrivateKeyId { get; set; } = string.Empty;
    public string PrivateKey { get; set; } = string.Empty;
    public string ClientEmail { get; set; } = string.Empty;
    public string TokenUri { get; set; } = "https://oauth2.googleapis.com/token";
}

/// <summary>
/// Pure .NET 8 Firebase Cloud Messaging (FCM HTTP v1) sender.
/// Uses built-in RSA RS256 JWT + Google OAuth2 token exchange with zero external NuGet dependencies.
/// </summary>
public class FcmPushService
{
    private readonly IWebHostEnvironment _env;
    private readonly ILogger<FcmPushService> _logger;
    private readonly HttpClient _http;
    private readonly SemaphoreSlim _tokenLock = new(1, 1);

    private string? _cachedAccessToken;
    private DateTime _cachedAccessTokenExpUtc = DateTime.MinValue;
    private string? _cachedProjectId;
    private string? _cachedDbRawJson;
    private bool _dbLoaded;

    private static readonly JsonSerializerOptions SnakeReadOpts = new()
    {
        PropertyNameCaseInsensitive = true
    };

    public FcmPushService(IWebHostEnvironment env, ILogger<FcmPushService> logger)
    {
        _env = env;
        _logger = logger;
        _http = new HttpClient { Timeout = TimeSpan.FromSeconds(15) };
    }

    public string DefaultSecretFilePath =>
        Path.Combine(_env.ContentRootPath, "secrets", "firebase-service-account.json");

    private (string? Path, string Source) ResolveCredentialPath()
    {
        var envPath = Environment.GetEnvironmentVariable("FCM_SERVICE_ACCOUNT_PATH")?.Trim();
        if (!string.IsNullOrWhiteSpace(envPath) && File.Exists(envPath))
            return (envPath, "env");

        var localPath = DefaultSecretFilePath;
        if (File.Exists(localPath))
            return (localPath, "file");

        return (null, "none");
    }

    private async Task<string?> LoadRawFromDbAsync(AppDbContext? db, CancellationToken ct)
    {
        if (_dbLoaded) return _cachedDbRawJson;
        if (db == null) return null;
        try
        {
            var conn = (NpgsqlConnection)db.Database.GetDbConnection();
            if (conn.State != System.Data.ConnectionState.Open) await conn.OpenAsync(ct);
            await using var cmd = conn.CreateCommand();
            cmd.CommandText = "SELECT value::text FROM admin_platform_config WHERE key = 'fcm_service_account';";
            var raw = await cmd.ExecuteScalarAsync(ct) as string;
            _cachedDbRawJson = string.IsNullOrWhiteSpace(raw) ? null : raw;
            _dbLoaded = true;
            return _cachedDbRawJson;
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Could not read fcm_service_account from database.");
            return null;
        }
    }

    private async Task<(FirebaseServiceAccount? Account, string Source, string? Error)> LoadServiceAccountAsync(
        AppDbContext? db, CancellationToken ct = default)
    {
        // 1. Database (uploaded via Admin Center — immune to VPS folder permissions & persists across deploys)
        var dbRaw = await LoadRawFromDbAsync(db, ct);
        if (!string.IsNullOrWhiteSpace(dbRaw))
        {
            var saDb = ParseAndValidateServiceAccount(dbRaw, out var dbErr);
            if (saDb != null) return (saDb, "database", null);
            return (null, "database", dbErr);
        }

        // 2. Fallback to env var / local file
        var (path, src) = ResolveCredentialPath();
        if (string.IsNullOrEmpty(path)) return (null, "none", null);

        try
        {
            var raw = await File.ReadAllTextAsync(path, Encoding.UTF8, ct);
            var sa = ParseAndValidateServiceAccount(raw, out var err);
            return (sa, src, err);
        }
        catch (Exception ex)
        {
            return (null, src, $"Không thể đọc file Firebase Service Account: {ex.Message}");
        }
    }

    private static FirebaseServiceAccount? ParseAndValidateServiceAccount(string rawJson, out string? error)
    {
        error = null;
        if (string.IsNullOrWhiteSpace(rawJson))
        {
            error = "Nội dung JSON trống.";
            return null;
        }

        try
        {
            using var doc = JsonDocument.Parse(rawJson);
            var root = doc.RootElement;
            if (root.ValueKind != JsonValueKind.Object)
            {
                error = "File JSON không đúng định dạng đối tượng.";
                return null;
            }

            string GetStr(string prop) =>
                root.TryGetProperty(prop, out var el) && el.ValueKind == JsonValueKind.String
                    ? el.GetString()?.Trim() ?? string.Empty
                    : string.Empty;

            var sa = new FirebaseServiceAccount
            {
                Type = GetStr("type"),
                ProjectId = GetStr("project_id"),
                PrivateKeyId = GetStr("private_key_id"),
                PrivateKey = GetStr("private_key"),
                ClientEmail = GetStr("client_email"),
                TokenUri = string.IsNullOrWhiteSpace(GetStr("token_uri"))
                    ? "https://oauth2.googleapis.com/token"
                    : GetStr("token_uri")
            };

            if (!string.Equals(sa.Type, "service_account", StringComparison.OrdinalIgnoreCase))
            {
                error = "File JSON phải có \"type\": \"service_account\" (tải từ Firebase Console -> Project Settings -> Service Accounts).";
                return null;
            }

            if (string.IsNullOrWhiteSpace(sa.ProjectId) ||
                string.IsNullOrWhiteSpace(sa.ClientEmail) ||
                string.IsNullOrWhiteSpace(sa.PrivateKey))
            {
                error = "Thiếu project_id, client_email hoặc private_key trong Service Account JSON.";
                return null;
            }

            // Validate PEM RSA key can be imported cleanly
            using var rsa = RSA.Create();
            rsa.ImportFromPem(sa.PrivateKey.AsSpan());
            return sa;
        }
        catch (Exception ex)
        {
            error = $"Service Account JSON không hợp lệ: {ex.Message}";
            return null;
        }
    }

    public async Task<FcmCredentialStatus> GetCredentialStatusAsync(AppDbContext? db, CancellationToken ct = default)
    {
        var (sa, source, error) = await LoadServiceAccountAsync(db, ct);
        if (sa == null)
        {
            return new FcmCredentialStatus
            {
                Configured = false,
                Source = source,
                Error = error
            };
        }

        return new FcmCredentialStatus
        {
            Configured = true,
            ProjectId = sa.ProjectId,
            ClientEmail = sa.ClientEmail,
            Source = source
        };
    }

    public async Task<(bool Ok, FcmCredentialStatus Status, string Error)> SaveServiceAccountJsonAsync(
        AppDbContext db, string rawJson, string updatedBy, CancellationToken ct = default)
    {
        var sa = ParseAndValidateServiceAccount(rawJson, out var err);
        if (sa == null)
        {
            return (false, await GetCredentialStatusAsync(db, ct), err ?? "File JSON không hợp lệ.");
        }

        var trimmed = rawJson.Trim();

        // 1. Persist reliably in PostgreSQL (works regardless of VPS folder ownership / read-only app dir)
        var conn = (NpgsqlConnection)db.Database.GetDbConnection();
        if (conn.State != System.Data.ConnectionState.Open) await conn.OpenAsync(ct);
        await using (var cmd = conn.CreateCommand())
        {
            cmd.CommandText = @"
                INSERT INTO admin_platform_config (key, value, updated_at, updated_by)
                VALUES ('fcm_service_account', @val::jsonb, NOW(), @by)
                ON CONFLICT (key) DO UPDATE SET
                    value = EXCLUDED.value,
                    updated_at = NOW(),
                    updated_by = EXCLUDED.updated_by;";
            cmd.Parameters.AddWithValue("val", trimmed);
            cmd.Parameters.AddWithValue("by", string.IsNullOrWhiteSpace(updatedBy) ? "admin" : updatedBy);
            await cmd.ExecuteNonQueryAsync(ct);
        }

        // 2. Best-effort mirror to local secrets/ file (never fail HTTP request if directory is read-only)
        try
        {
            var dir = Path.GetDirectoryName(DefaultSecretFilePath)!;
            if (!Directory.Exists(dir)) Directory.CreateDirectory(dir);
            await File.WriteAllTextAsync(DefaultSecretFilePath, trimmed, new UTF8Encoding(false), ct);
            if (!OperatingSystem.IsWindows())
            {
                File.SetUnixFileMode(DefaultSecretFilePath, UnixFileMode.UserRead | UnixFileMode.UserWrite);
            }
        }
        catch (Exception ex)
        {
            _logger.LogInformation("Skipped local secrets file write (saved safely in PostgreSQL): {Message}", ex.Message);
        }

        await _tokenLock.WaitAsync(ct);
        try
        {
            _cachedDbRawJson = trimmed;
            _dbLoaded = true;
            _cachedAccessToken = null;
            _cachedAccessTokenExpUtc = DateTime.MinValue;
            _cachedProjectId = null;
        }
        finally
        {
            _tokenLock.Release();
        }

        return (true, await GetCredentialStatusAsync(db, ct), string.Empty);
    }

    private static string Base64UrlEncode(byte[] bytes) =>
        Convert.ToBase64String(bytes).TrimEnd('=').Replace('+', '-').Replace('/', '_');

    private async Task<(string? AccessToken, string? ProjectId, string? Error)> GetAccessTokenAsync(AppDbContext db, CancellationToken ct)
    {
        if (!string.IsNullOrEmpty(_cachedAccessToken) &&
            !string.IsNullOrEmpty(_cachedProjectId) &&
            DateTime.UtcNow < _cachedAccessTokenExpUtc)
        {
            return (_cachedAccessToken, _cachedProjectId, null);
        }

        await _tokenLock.WaitAsync(ct);
        try
        {
            if (!string.IsNullOrEmpty(_cachedAccessToken) &&
                !string.IsNullOrEmpty(_cachedProjectId) &&
                DateTime.UtcNow < _cachedAccessTokenExpUtc)
            {
                return (_cachedAccessToken, _cachedProjectId, null);
            }

            var (sa, _, err) = await LoadServiceAccountAsync(db, ct);
            if (sa == null)
                return (null, null, err ?? "Chưa cấu hình Firebase Service Account JSON.");

            var now = DateTimeOffset.UtcNow.ToUnixTimeSeconds();
            var headerJson = JsonSerializer.Serialize(new
            {
                alg = "RS256",
                typ = "JWT",
                kid = string.IsNullOrWhiteSpace(sa.PrivateKeyId) ? null : sa.PrivateKeyId
            });
            var payloadJson = JsonSerializer.Serialize(new
            {
                iss = sa.ClientEmail,
                scope = "https://www.googleapis.com/auth/firebase.messaging",
                aud = sa.TokenUri,
                iat = now,
                exp = now + 3600
            });

            var signingInput = $"{Base64UrlEncode(Encoding.UTF8.GetBytes(headerJson))}.{Base64UrlEncode(Encoding.UTF8.GetBytes(payloadJson))}";
            byte[] signature;
            using (var rsa = RSA.Create())
            {
                rsa.ImportFromPem(sa.PrivateKey.AsSpan());
                signature = rsa.SignData(Encoding.UTF8.GetBytes(signingInput), HashAlgorithmName.SHA256, RSASignaturePadding.Pkcs1);
            }

            var assertion = $"{signingInput}.{Base64UrlEncode(signature)}";
            using var form = new FormUrlEncodedContent(new Dictionary<string, string>
            {
                ["grant_type"] = "urn:ietf:params:oauth:grant-type:jwt-bearer",
                ["assertion"] = assertion
            });

            using var resp = await _http.PostAsync(sa.TokenUri, form, ct);
            var body = await resp.Content.ReadAsStringAsync(ct);
            if (!resp.IsSuccessStatusCode)
            {
                _logger.LogWarning("Firebase OAuth2 token exchange failed ({Status}): {Body}", (int)resp.StatusCode, body);
                return (null, null, $"Lỗi xác thực Google OAuth2 ({(int)resp.StatusCode}). Kiểm tra lại Service Account JSON và giờ hệ thống.");
            }

            using var doc = JsonDocument.Parse(body);
            var token = doc.RootElement.TryGetProperty("access_token", out var tokEl) ? tokEl.GetString() : null;
            var expiresIn = doc.RootElement.TryGetProperty("expires_in", out var expEl) ? expEl.GetInt32() : 3600;
            if (string.IsNullOrWhiteSpace(token))
                return (null, null, "Google OAuth2 không trả về access_token.");

            _cachedAccessToken = token;
            _cachedProjectId = sa.ProjectId;
            _cachedAccessTokenExpUtc = DateTime.UtcNow.AddSeconds(Math.Max(60, expiresIn - 300));
            return (_cachedAccessToken, _cachedProjectId, null);
        }
        finally
        {
            _tokenLock.Release();
        }
    }

    public async Task<FcmSendResult> SendToTokensAsync(
        AppDbContext db,
        IReadOnlyList<string> tokens,
        string title,
        string body,
        Dictionary<string, string>? data = null,
        CancellationToken ct = default)
    {
        var result = new FcmSendResult { TargetCount = tokens.Count };
        if (tokens.Count == 0) return result;

        var (accessToken, projectId, authErr) = await GetAccessTokenAsync(db, ct);
        if (string.IsNullOrEmpty(accessToken) || string.IsNullOrEmpty(projectId))
        {
            result.FailCount = tokens.Count;
            result.Errors.Add(authErr ?? "Chưa cấu hình Firebase.");
            return result;
        }

        var endpoint = $"https://fcm.googleapis.com/v1/projects/{projectId}/messages:send";
        var payloadData = new Dictionary<string, string>(StringComparer.Ordinal)
        {
            ["click_action"] = "FLUTTER_NOTIFICATION_CLICK",
            ["title"] = title,
            ["body"] = body
        };
        if (data != null)
        {
            foreach (var kv in data)
            {
                if (!string.IsNullOrEmpty(kv.Key) && kv.Value != null)
                    payloadData[kv.Key] = kv.Value;
            }
        }

        foreach (var fcmToken in tokens)
        {
            if (string.IsNullOrWhiteSpace(fcmToken)) continue;
            try
            {
                var messageBody = new
                {
                    message = new
                    {
                        token = fcmToken,
                        notification = new
                        {
                            title,
                            body
                        },
                        data = payloadData,
                        android = new
                        {
                            priority = "HIGH",
                            notification = new
                            {
                                channel_id = "imex_alerts_v2",
                                icon = "ic_stat_imexn",
                                color = "#154D86",
                                sound = "default",
                                default_sound = true,
                                default_vibrate_timings = true,
                                notification_priority = "PRIORITY_MAX",
                                visibility = "PUBLIC"
                            }
                        }
                    }
                };

                using var req = new HttpRequestMessage(HttpMethod.Post, endpoint);
                req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", accessToken);
                req.Content = new StringContent(JsonSerializer.Serialize(messageBody), Encoding.UTF8, "application/json");

                using var resp = await _http.SendAsync(req, ct);
                if (resp.IsSuccessStatusCode)
                {
                    result.SuccessCount++;
                    continue;
                }

                var respText = await resp.Content.ReadAsStringAsync(ct);
                result.FailCount++;

                // Detect permanently invalid/unregistered device tokens so we deactivate them cleanly
                var isDeadToken = resp.StatusCode == System.Net.HttpStatusCode.NotFound
                    || respText.Contains("UNREGISTERED", StringComparison.OrdinalIgnoreCase)
                    || respText.Contains("registration-token-not-registered", StringComparison.OrdinalIgnoreCase)
                    || respText.Contains("Requested entity was not found", StringComparison.OrdinalIgnoreCase);

                if (isDeadToken)
                {
                    result.DeactivatedTokens.Add(fcmToken);
                }
                else if (result.Errors.Count < 5)
                {
                    result.Errors.Add($"HTTP {(int)resp.StatusCode}: {(respText.Length > 180 ? respText[..180] : respText)}");
                }
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                result.FailCount++;
                if (result.Errors.Count < 5)
                    result.Errors.Add(ex.Message);
            }
        }

        if (result.DeactivatedTokens.Count > 0)
        {
            try
            {
                await DeactivateTokensAsync(db, result.DeactivatedTokens, ct);
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Failed to deactivate {Count} stale FCM tokens", result.DeactivatedTokens.Count);
            }
        }

        return result;
    }

    public static async Task<List<string>> GetActiveTokensAsync(
        AppDbContext db,
        IReadOnlyList<string>? targetRoles,
        CancellationToken ct = default)
    {
        var conn = (NpgsqlConnection)db.Database.GetDbConnection();
        if (conn.State != System.Data.ConnectionState.Open) await conn.OpenAsync(ct);

        var filterByRoles = targetRoles != null
            && targetRoles.Count > 0
            && !targetRoles.Any(r => string.Equals(r, "ALL", StringComparison.OrdinalIgnoreCase));

        await using var cmd = conn.CreateCommand();
        if (filterByRoles)
        {
            var lowerRoles = targetRoles!.Select(r => r.Trim().ToLowerInvariant()).Where(r => !string.IsNullOrEmpty(r)).Distinct().ToArray();
            cmd.CommandText = @"
                SELECT DISTINCT fcm_token
                FROM fcm_device_tokens
                WHERE is_active = true AND LOWER(role_name) = ANY(@roles);";
            cmd.Parameters.AddWithValue("roles", lowerRoles);
        }
        else
        {
            cmd.CommandText = @"
                SELECT DISTINCT fcm_token
                FROM fcm_device_tokens
                WHERE is_active = true;";
        }

        var list = new List<string>();
        await using var reader = await cmd.ExecuteReaderAsync(ct);
        while (await reader.ReadAsync(ct))
        {
            var tok = reader.GetString(0);
            if (!string.IsNullOrWhiteSpace(tok)) list.Add(tok);
        }
        return list;
    }

    public static async Task DeactivateTokensAsync(AppDbContext db, IReadOnlyList<string> tokens, CancellationToken ct = default)
    {
        if (tokens.Count == 0) return;
        var conn = (NpgsqlConnection)db.Database.GetDbConnection();
        if (conn.State != System.Data.ConnectionState.Open) await conn.OpenAsync(ct);

        await using var cmd = conn.CreateCommand();
        cmd.CommandText = @"
            UPDATE fcm_device_tokens
            SET is_active = false, updated_at = NOW()
            WHERE fcm_token = ANY(@tokens);";
        cmd.Parameters.AddWithValue("tokens", tokens.ToArray());
        await cmd.ExecuteNonQueryAsync(ct);
    }

    public static async Task LogPushAsync(
        AppDbContext db,
        string slotKey,
        string ruleType,
        string title,
        string body,
        Guid? shipmentId,
        FcmSendResult res,
        string triggeredBy,
        CancellationToken ct = default)
    {
        var conn = (NpgsqlConnection)db.Database.GetDbConnection();
        if (conn.State != System.Data.ConnectionState.Open) await conn.OpenAsync(ct);

        var errSummary = res.Errors.Count > 0 ? string.Join(" | ", res.Errors) : null;
        await using var cmd = conn.CreateCommand();
        cmd.CommandText = @"
            INSERT INTO fcm_push_logs
                (id, slot_key, rule_type, title, body, shipment_id, target_count, success_count, fail_count, error_summary, triggered_by, created_at)
            VALUES
                (@id, @slot, @rule, @title, @body, @sid, @target, @ok, @fail, @err, @by, NOW());";
        cmd.Parameters.AddWithValue("id", Guid.NewGuid());
        cmd.Parameters.AddWithValue("slot", slotKey.Length > 120 ? slotKey[..120] : slotKey);
        cmd.Parameters.AddWithValue("rule", ruleType);
        cmd.Parameters.AddWithValue("title", title.Length > 200 ? title[..200] : title);
        cmd.Parameters.AddWithValue("body", body);
        cmd.Parameters.AddWithValue("sid", (object?)shipmentId ?? DBNull.Value);
        cmd.Parameters.AddWithValue("target", res.TargetCount);
        cmd.Parameters.AddWithValue("ok", res.SuccessCount);
        cmd.Parameters.AddWithValue("fail", res.FailCount);
        cmd.Parameters.AddWithValue("err", (object?)errSummary ?? DBNull.Value);
        cmd.Parameters.AddWithValue("by", triggeredBy);
        await cmd.ExecuteNonQueryAsync(ct);

        // Keep log table lightweight on VPS (retain latest 500 entries)
        await using var prune = conn.CreateCommand();
        prune.CommandText = @"
            DELETE FROM fcm_push_logs
            WHERE id IN (
                SELECT id FROM fcm_push_logs
                ORDER BY created_at DESC
                OFFSET 500
            );";
        await prune.ExecuteNonQueryAsync(ct);
    }
}
