using System.Globalization;
using System.Net;
using System.Security.Cryptography;
using System.Text;
using System.Xml.Linq;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging;
using XNK.Core.DTOs;
using XNK.Core.Interfaces;
using XNK.Core.Security;

namespace XNK.Infrastructure.Services;

public sealed class CloudflareR2Options
{
    public string Endpoint { get; set; } = string.Empty;
    public string Bucket { get; set; } = string.Empty;
    public string AccessKeyId { get; set; } = string.Empty;
    public string SecretAccessKey { get; set; } = string.Empty;
    public string EncryptionKey { get; set; } = string.Empty;
    /// <summary>
    /// Strict safe cap below Cloudflare R2 10 GB free tier (10^9 decimal GB).
    /// Default = 9,000,000,000 bytes (9.00 GB).
    /// </summary>
    public long QuotaBytes { get; set; } = 9_000_000_000L;

    public bool IsValid =>
        !string.IsNullOrWhiteSpace(Endpoint) &&
        !string.IsNullOrWhiteSpace(Bucket) &&
        !string.IsNullOrWhiteSpace(AccessKeyId) &&
        !string.IsNullOrWhiteSpace(SecretAccessKey);
}

/// <summary>
/// Zero-dependency Cloudflare R2 (S3-compatible AWS SigV4) client with:
/// - AES-256-GCM encrypted object reference tokens (`r2enc:...`) stored in PostgreSQL
/// - Real-time bucket storage usage check enforcing a strict 9 GB quota guard (10 GB free tier safety)
/// - Automatic credential resolution: Env/Config -> appsettings.Local.json -> gitignored api.md
/// </summary>
public sealed class CloudflareR2Service : ICloudStorageService
{
    public const string RefPrefix = "r2enc:";
    private const string Region = "auto";
    private const string Service = "s3";
    private static readonly string EmptySha256 = Sha256Hex(Array.Empty<byte>());

    private readonly CloudflareR2Options _options;
    private readonly byte[] _aesKey;
    private readonly HttpClient _http;
    private readonly ILogger<CloudflareR2Service> _logger;
    private readonly SemaphoreSlim _quotaGate = new(1, 1);

    private CloudStorageQuotaDto? _cachedQuota;
    private DateTime _cachedQuotaAtUtc = DateTime.MinValue;
    private static readonly TimeSpan QuotaCacheTtl = TimeSpan.FromSeconds(30);

    public CloudflareR2Service(IConfiguration config, string contentRootPath, ILogger<CloudflareR2Service> logger)
    {
        _logger = logger;
        _options = LoadOptions(config, contentRootPath);
        _http = new HttpClient { Timeout = TimeSpan.FromMinutes(5) };

        var keyMaterial = !string.IsNullOrWhiteSpace(_options.EncryptionKey)
            ? _options.EncryptionKey
            : (!string.IsNullOrWhiteSpace(_options.SecretAccessKey)
                ? $"{_options.SecretAccessKey}|imexn-r2-ref-v1"
                : $"{config["Jwt:Key"] ?? "imexn-fallback-key"}|imexn-r2-ref-v1");
        _aesKey = SHA256.HashData(Encoding.UTF8.GetBytes(keyMaterial));

        if (_options.IsValid)
        {
            _logger.LogInformation(
                "Cloudflare R2 storage ENABLED (bucket={Bucket}, safeQuota={Quota})",
                _options.Bucket, FormatSizeDecimal(_options.QuotaBytes));
        }
        else
        {
            _logger.LogWarning("Cloudflare R2 credentials not found — falling back to local disk storage.");
        }
    }

    public bool IsConfigured => _options.IsValid;
    public long QuotaBytes => _options.QuotaBytes;

    public bool IsEncryptedRef(string? path) =>
        !string.IsNullOrWhiteSpace(path) && path.StartsWith(RefPrefix, StringComparison.Ordinal);

    public string EncryptKey(string objectKey)
    {
        if (string.IsNullOrWhiteSpace(objectKey))
            throw new ArgumentException("Object key cannot be empty.", nameof(objectKey));

        var normalized = objectKey.Trim().TrimStart('/');
        var plaintext = Encoding.UTF8.GetBytes(normalized);
        var nonce = RandomNumberGenerator.GetBytes(12);
        var ciphertext = new byte[plaintext.Length];
        var tag = new byte[16];

        using (var aes = new AesGcm(_aesKey, 16))
        {
            aes.Encrypt(nonce, plaintext, ciphertext, tag);
        }

        var combined = new byte[12 + 16 + ciphertext.Length];
        Buffer.BlockCopy(nonce, 0, combined, 0, 12);
        Buffer.BlockCopy(tag, 0, combined, 12, 16);
        Buffer.BlockCopy(ciphertext, 0, combined, 28, ciphertext.Length);

        return RefPrefix + Base64UrlEncode(combined);
    }

    public string DecryptKey(string encryptedRef)
    {
        if (string.IsNullOrWhiteSpace(encryptedRef))
            throw new ArgumentException("Storage reference cannot be empty.", nameof(encryptedRef));

        if (!IsEncryptedRef(encryptedRef))
            return encryptedRef.Trim().TrimStart('/');

        var payload = Base64UrlDecode(encryptedRef[RefPrefix.Length..]);
        if (payload.Length < 29)
            throw new CryptographicException("Mã lưu trữ đám mây không hợp lệ.");

        var nonce = payload.AsSpan(0, 12);
        var tag = payload.AsSpan(12, 16);
        var ciphertext = payload.AsSpan(28);
        var plaintext = new byte[ciphertext.Length];

        using (var aes = new AesGcm(_aesKey, 16))
        {
            aes.Decrypt(nonce, ciphertext, tag, plaintext);
        }

        return Encoding.UTF8.GetString(plaintext);
    }

    public async Task<CloudStorageQuotaDto> GetQuotaStatusAsync(bool forceRefresh = false, CancellationToken ct = default)
    {
        if (!IsConfigured)
        {
            return new CloudStorageQuotaDto
            {
                IsConfigured = false,
                Provider = "Local Disk (R2 chưa cấu hình)",
                QuotaBytes = _options.QuotaBytes,
                QuotaFormatted = FormatSizeDecimal(_options.QuotaBytes),
                RemainingBytes = _options.QuotaBytes,
                RemainingFormatted = FormatSizeDecimal(_options.QuotaBytes),
                CheckedAtUtc = DateTime.UtcNow
            };
        }

        if (!forceRefresh && _cachedQuota != null && (DateTime.UtcNow - _cachedQuotaAtUtc) < QuotaCacheTtl)
            return _cachedQuota;

        var objects = await ListObjectsAsync(null, ct);
        long totalBytes = 0, backupBytes = 0, docBytes = 0;
        int backupCount = 0, docCount = 0;

        foreach (var obj in objects)
        {
            totalBytes += obj.SizeBytes;
            if (obj.Key.StartsWith("backups/", StringComparison.OrdinalIgnoreCase))
            {
                backupBytes += obj.SizeBytes;
                backupCount++;
            }
            else
            {
                docBytes += obj.SizeBytes;
                docCount++;
            }
        }

        var remaining = Math.Max(0L, _options.QuotaBytes - totalBytes);
        var pct = _options.QuotaBytes > 0
            ? Math.Round((double)totalBytes / _options.QuotaBytes * 100.0, 2)
            : 0;

        var dto = new CloudStorageQuotaDto
        {
            IsConfigured = true,
            Provider = "Cloudflare R2",
            Bucket = _options.Bucket,
            UsedBytes = totalBytes,
            UsedFormatted = FormatSizeDecimal(totalBytes),
            QuotaBytes = _options.QuotaBytes,
            QuotaFormatted = FormatSizeDecimal(_options.QuotaBytes),
            RemainingBytes = remaining,
            RemainingFormatted = FormatSizeDecimal(remaining),
            UsedPercent = Math.Min(100, pct),
            ObjectCount = objects.Count,
            DocumentUsedBytes = docBytes,
            DocumentUsedFormatted = FormatSizeDecimal(docBytes),
            DocumentObjectCount = docCount,
            BackupUsedBytes = backupBytes,
            BackupUsedFormatted = FormatSizeDecimal(backupBytes),
            BackupObjectCount = backupCount,
            CheckedAtUtc = DateTime.UtcNow
        };

        _cachedQuota = dto;
        _cachedQuotaAtUtc = DateTime.UtcNow;
        return dto;
    }

    public async Task<CloudStorageQuotaDto> EnsureQuotaForUploadAsync(
        long incomingBytes, long bytesBeingFreed = 0, CancellationToken ct = default)
    {
        if (!IsConfigured)
            return await GetQuotaStatusAsync(false, ct);

        if (incomingBytes < 0) incomingBytes = 0;
        if (bytesBeingFreed < 0) bytesBeingFreed = 0;

        // Refresh live usage whenever cache is stale or projected usage is within 500 MB of cap
        var status = await GetQuotaStatusAsync(forceRefresh: false, ct);
        var projected = Math.Max(0L, status.UsedBytes - bytesBeingFreed) + incomingBytes;
        if (projected > _options.QuotaBytes - 500_000_000L)
        {
            status = await GetQuotaStatusAsync(forceRefresh: true, ct);
            projected = Math.Max(0L, status.UsedBytes - bytesBeingFreed) + incomingBytes;
        }

        if (projected > _options.QuotaBytes)
        {
            var effectiveRemaining = Math.Max(0L, _options.QuotaBytes - Math.Max(0L, status.UsedBytes - bytesBeingFreed));
            var msg =
                $"Không thể tải tệp lên Cloudflare R2 vì sẽ vượt ngưỡng an toàn {FormatSizeDecimal(_options.QuotaBytes)} (giới hạn miễn phí 10 GB). " +
                $"Đang dùng: {FormatSizeDecimal(status.UsedBytes)} · Còn trống: {FormatSizeDecimal(effectiveRemaining)} · " +
                $"Tệp sắp tải: {FormatSizeDecimal(incomingBytes)}. Vui lòng dọn bớt tệp cũ trước khi tải lên.";
            throw new StorageQuotaExceededException(status.UsedBytes, _options.QuotaBytes, incomingBytes, msg);
        }

        return status;
    }

    public async Task<string> UploadAsync(
        Stream content, string objectKey, string contentType, long bytesBeingFreed = 0, CancellationToken ct = default)
    {
        EnsureConfigured();
        var cleanKey = objectKey.Trim().TrimStart('/');

        byte[] data;
        using (var ms = new MemoryStream())
        {
            if (content.CanSeek) content.Position = 0;
            await content.CopyToAsync(ms, ct);
            data = ms.ToArray();
        }

        await _quotaGate.WaitAsync(ct);
        try
        {
            await EnsureQuotaForUploadAsync(data.Length, bytesBeingFreed, ct);

            var payloadHash = Sha256Hex(data);
            using var req = BuildSignedRequest(HttpMethod.Put, cleanKey, null, payloadHash);
            req.Content = new ByteArrayContent(data);
            req.Content.Headers.TryAddWithoutValidation(
                "Content-Type", string.IsNullOrWhiteSpace(contentType) ? "application/octet-stream" : contentType);

            using var resp = await _http.SendAsync(req, ct);
            if (!resp.IsSuccessStatusCode)
            {
                var body = await resp.Content.ReadAsStringAsync(ct);
                _logger.LogError("Cloudflare R2 PUT failed ({Status}) for {Key}: {Body}", (int)resp.StatusCode, cleanKey, body);
                throw new InvalidOperationException($"Tải tệp lên Cloudflare R2 thất bại (HTTP {(int)resp.StatusCode}).");
            }

            InvalidateQuotaCache();
            return EncryptKey(cleanKey);
        }
        finally
        {
            _quotaGate.Release();
        }
    }

    public async Task<(Stream Stream, string ContentType, long ContentLength)> DownloadAsync(
        string refOrKey, CancellationToken ct = default)
    {
        EnsureConfigured();
        var key = DecryptKey(refOrKey);

        using var req = BuildSignedRequest(HttpMethod.Get, key, null, EmptySha256);
        var resp = await _http.SendAsync(req, HttpCompletionOption.ResponseHeadersRead, ct);
        if (resp.StatusCode == HttpStatusCode.NotFound)
        {
            resp.Dispose();
            throw new FileNotFoundException("Không tìm thấy tệp trên Cloudflare R2.");
        }
        if (!resp.IsSuccessStatusCode)
        {
            var body = await resp.Content.ReadAsStringAsync(ct);
            var status = (int)resp.StatusCode;
            resp.Dispose();
            _logger.LogError("Cloudflare R2 GET failed ({Status}) for {Key}: {Body}", status, key, body);
            throw new InvalidOperationException($"Tải tệp từ Cloudflare R2 thất bại (HTTP {status}).");
        }

        var ctHeader = resp.Content.Headers.ContentType?.ToString() ?? "application/octet-stream";
        var len = resp.Content.Headers.ContentLength ?? 0L;
        var inner = await resp.Content.ReadAsStreamAsync(ct);
        return (new ResponseDisposingStream(inner, resp), ctHeader, len);
    }

    public async Task DeleteAsync(string refOrKey, CancellationToken ct = default)
    {
        EnsureConfigured();
        var key = DecryptKey(refOrKey);

        using var req = BuildSignedRequest(HttpMethod.Delete, key, null, EmptySha256);
        using var resp = await _http.SendAsync(req, ct);
        if (!resp.IsSuccessStatusCode && resp.StatusCode != HttpStatusCode.NotFound)
        {
            var body = await resp.Content.ReadAsStringAsync(ct);
            _logger.LogWarning("Cloudflare R2 DELETE returned ({Status}) for {Key}: {Body}", (int)resp.StatusCode, key, body);
        }
        InvalidateQuotaCache();
    }

    public async Task<List<R2ObjectInfo>> ListObjectsAsync(string? prefix = null, CancellationToken ct = default)
    {
        EnsureConfigured();
        var results = new List<R2ObjectInfo>();
        string? continuationToken = null;
        int guard = 0;

        do
        {
            var query = new List<KeyValuePair<string, string>>
            {
                new("list-type", "2"),
                new("max-keys", "1000")
            };
            if (!string.IsNullOrWhiteSpace(prefix))
                query.Add(new("prefix", prefix.Trim().TrimStart('/')));
            if (!string.IsNullOrWhiteSpace(continuationToken))
                query.Add(new("continuation-token", continuationToken));

            using var req = BuildSignedRequest(HttpMethod.Get, string.Empty, query, EmptySha256);
            using var resp = await _http.SendAsync(req, ct);
            var xmlText = await resp.Content.ReadAsStringAsync(ct);
            if (!resp.IsSuccessStatusCode)
            {
                _logger.LogError("Cloudflare R2 ListObjectsV2 failed ({Status}): {Body}", (int)resp.StatusCode, xmlText);
                throw new InvalidOperationException($"Không thể kiểm tra dung lượng Cloudflare R2 (HTTP {(int)resp.StatusCode}).");
            }

            var doc = XDocument.Parse(xmlText);
            var root = doc.Root;
            if (root == null) break;

            foreach (var item in root.Elements().Where(e => e.Name.LocalName == "Contents"))
            {
                var key = item.Elements().FirstOrDefault(e => e.Name.LocalName == "Key")?.Value;
                var sizeStr = item.Elements().FirstOrDefault(e => e.Name.LocalName == "Size")?.Value;
                var modStr = item.Elements().FirstOrDefault(e => e.Name.LocalName == "LastModified")?.Value;
                if (string.IsNullOrWhiteSpace(key)) continue;

                long.TryParse(sizeStr, NumberStyles.Integer, CultureInfo.InvariantCulture, out var size);
                DateTime.TryParse(modStr, CultureInfo.InvariantCulture, DateTimeStyles.AdjustToUniversal | DateTimeStyles.AssumeUniversal, out var lastMod);

                results.Add(new R2ObjectInfo
                {
                    Key = key,
                    SizeBytes = size,
                    LastModifiedUtc = lastMod == default ? DateTime.UtcNow : lastMod
                });
            }

            var truncated = string.Equals(
                root.Elements().FirstOrDefault(e => e.Name.LocalName == "IsTruncated")?.Value,
                "true",
                StringComparison.OrdinalIgnoreCase);

            continuationToken = truncated
                ? root.Elements().FirstOrDefault(e => e.Name.LocalName == "NextContinuationToken")?.Value
                : null;
            guard++;
        } while (!string.IsNullOrWhiteSpace(continuationToken) && guard < 200);

        return results;
    }

    private void InvalidateQuotaCache()
    {
        _cachedQuota = null;
        _cachedQuotaAtUtc = DateTime.MinValue;
    }

    private void EnsureConfigured()
    {
        if (!IsConfigured)
            throw new InvalidOperationException("Chưa cấu hình kết nối Cloudflare R2 (thiếu api.md hoặc biến môi trường CloudflareR2).");
    }

    // ==================== AWS SigV4 Request Builder ====================

    private HttpRequestMessage BuildSignedRequest(
        HttpMethod method,
        string objectKey,
        List<KeyValuePair<string, string>>? queryParams,
        string payloadSha256Hex)
    {
        var baseUri = new Uri(_options.Endpoint.TrimEnd('/'));
        var canonicalUri = BuildCanonicalUri(_options.Bucket, objectKey);
        var canonicalQuery = BuildCanonicalQuery(queryParams);

        var url = string.IsNullOrEmpty(canonicalQuery)
            ? $"{baseUri.GetLeftPart(UriPartial.Authority)}{canonicalUri}"
            : $"{baseUri.GetLeftPart(UriPartial.Authority)}{canonicalUri}?{canonicalQuery}";

        var now = DateTime.UtcNow;
        var amzDate = now.ToString("yyyyMMdd'T'HHmmss'Z'", CultureInfo.InvariantCulture);
        var dateStamp = now.ToString("yyyyMMdd", CultureInfo.InvariantCulture);
        var host = baseUri.IsDefaultPort ? baseUri.Host : $"{baseUri.Host}:{baseUri.Port}";

        const string signedHeaders = "host;x-amz-content-sha256;x-amz-date";
        var canonicalHeaders =
            $"host:{host}\n" +
            $"x-amz-content-sha256:{payloadSha256Hex}\n" +
            $"x-amz-date:{amzDate}\n";

        var canonicalRequest =
            $"{method.Method}\n" +
            $"{canonicalUri}\n" +
            $"{canonicalQuery}\n" +
            $"{canonicalHeaders}\n" +
            $"{signedHeaders}\n" +
            $"{payloadSha256Hex}";

        var credentialScope = $"{dateStamp}/{Region}/{Service}/aws4_request";
        var stringToSign =
            $"AWS4-HMAC-SHA256\n" +
            $"{amzDate}\n" +
            $"{credentialScope}\n" +
            $"{Sha256Hex(Encoding.UTF8.GetBytes(canonicalRequest))}";

        var signingKey = DeriveSigningKey(_options.SecretAccessKey, dateStamp, Region, Service);
        var signature = ToHexLower(HmacSha256(signingKey, stringToSign));

        var authHeader =
            $"AWS4-HMAC-SHA256 Credential={_options.AccessKeyId}/{credentialScope}, " +
            $"SignedHeaders={signedHeaders}, Signature={signature}";

        var req = new HttpRequestMessage(method, url);
        req.Headers.TryAddWithoutValidation("x-amz-date", amzDate);
        req.Headers.TryAddWithoutValidation("x-amz-content-sha256", payloadSha256Hex);
        req.Headers.TryAddWithoutValidation("Authorization", authHeader);
        return req;
    }

    private static string BuildCanonicalUri(string bucket, string objectKey)
    {
        var sb = new StringBuilder();
        sb.Append('/').Append(AwsEncode(bucket.Trim('/')));
        if (!string.IsNullOrEmpty(objectKey))
        {
            foreach (var seg in objectKey.Split('/', StringSplitOptions.RemoveEmptyEntries))
            {
                sb.Append('/').Append(AwsEncode(seg));
            }
        }
        return sb.ToString();
    }

    private static string BuildCanonicalQuery(List<KeyValuePair<string, string>>? queryParams)
    {
        if (queryParams == null || queryParams.Count == 0) return string.Empty;
        return string.Join("&", queryParams
            .Select(kv => (K: AwsEncode(kv.Key), V: AwsEncode(kv.Value)))
            .OrderBy(x => x.K, StringComparer.Ordinal)
            .ThenBy(x => x.V, StringComparer.Ordinal)
            .Select(x => $"{x.K}={x.V}"));
    }

    private static string AwsEncode(string value)
    {
        var sb = new StringBuilder(value.Length * 2);
        foreach (var b in Encoding.UTF8.GetBytes(value))
        {
            if ((b >= 'A' && b <= 'Z') || (b >= 'a' && b <= 'z') || (b >= '0' && b <= '9')
                || b == '-' || b == '_' || b == '.' || b == '~')
            {
                sb.Append((char)b);
            }
            else
            {
                sb.Append('%').Append(b.ToString("X2", CultureInfo.InvariantCulture));
            }
        }
        return sb.ToString();
    }

    private static byte[] DeriveSigningKey(string secretKey, string dateStamp, string region, string service)
    {
        var kDate = HmacSha256(Encoding.UTF8.GetBytes("AWS4" + secretKey), dateStamp);
        var kRegion = HmacSha256(kDate, region);
        var kService = HmacSha256(kRegion, service);
        return HmacSha256(kService, "aws4_request");
    }

    private static byte[] HmacSha256(byte[] key, string data)
    {
        using var hmac = new HMACSHA256(key);
        return hmac.ComputeHash(Encoding.UTF8.GetBytes(data));
    }

    private static string Sha256Hex(byte[] bytes) => ToHexLower(SHA256.HashData(bytes));

    private static string ToHexLower(byte[] bytes) => Convert.ToHexString(bytes).ToLowerInvariant();

    private static string Base64UrlEncode(byte[] bytes) =>
        Convert.ToBase64String(bytes).Replace('+', '-').Replace('/', '_').TrimEnd('=');

    private static byte[] Base64UrlDecode(string value)
    {
        var s = value.Replace('-', '+').Replace('_', '/');
        switch (s.Length % 4)
        {
            case 2: s += "=="; break;
            case 3: s += "="; break;
        }
        return Convert.FromBase64String(s);
    }

    public static string FormatSizeDecimal(long bytes)
    {
        if (bytes >= 1_000_000_000L) return $"{bytes / 1_000_000_000.0:F2} GB";
        if (bytes >= 1_000_000L) return $"{bytes / 1_000_000.0:F2} MB";
        if (bytes >= 1_000L) return $"{bytes / 1_000.0:F1} KB";
        return $"{bytes} B";
    }

    // ==================== Configuration & gitignored api.md Loader ====================

    private static CloudflareR2Options LoadOptions(IConfiguration config, string contentRootPath)
    {
        var opt = new CloudflareR2Options
        {
            Endpoint = (config["CloudflareR2:Endpoint"] ?? string.Empty).Trim(),
            Bucket = (config["CloudflareR2:Bucket"] ?? string.Empty).Trim(),
            AccessKeyId = (config["CloudflareR2:AccessKeyId"] ?? string.Empty).Trim(),
            SecretAccessKey = (config["CloudflareR2:SecretAccessKey"] ?? string.Empty).Trim(),
            EncryptionKey = (config["CloudflareR2:EncryptionKey"] ?? string.Empty).Trim(),
        };

        if (long.TryParse(config["CloudflareR2:QuotaBytes"], out var q) && q > 0)
            opt.QuotaBytes = q;

        if (!opt.IsValid)
        {
            var candidates = new List<string>();
            var configuredPath = config["CloudflareR2:ApiMdPath"];
            if (!string.IsNullOrWhiteSpace(configuredPath)) candidates.Add(configuredPath);
            candidates.Add(Path.Combine(contentRootPath, "api.md"));
            candidates.Add(Path.GetFullPath(Path.Combine(contentRootPath, "..", "api.md")));
            candidates.Add(Path.GetFullPath(Path.Combine(contentRootPath, "..", "..", "api.md")));
            candidates.Add("/opt/imex-n/api.md");

            foreach (var p in candidates.Distinct(StringComparer.OrdinalIgnoreCase))
            {
                if (!File.Exists(p)) continue;
                ParseApiMd(p, opt);
                if (opt.IsValid) break;
            }
        }

        return opt;
    }

    private static void ParseApiMd(string path, CloudflareR2Options opt)
    {
        try
        {
            var lines = File.ReadAllLines(path, Encoding.UTF8)
                .Select(l => l.Trim())
                .Where(l => !string.IsNullOrEmpty(l))
                .ToArray();

            for (int i = 0; i < lines.Length; i++)
            {
                var line = lines[i];
                if (string.IsNullOrEmpty(opt.Bucket) && line.Equals("Buckets:", StringComparison.OrdinalIgnoreCase) && i + 1 < lines.Length)
                {
                    opt.Bucket = lines[i + 1];
                }
                else if (string.IsNullOrEmpty(opt.AccessKeyId) && line.Equals("Access Key ID", StringComparison.OrdinalIgnoreCase) && i + 1 < lines.Length)
                {
                    opt.AccessKeyId = lines[i + 1];
                }
                else if (string.IsNullOrEmpty(opt.SecretAccessKey) && line.Equals("Secret Access Key", StringComparison.OrdinalIgnoreCase) && i + 1 < lines.Length)
                {
                    opt.SecretAccessKey = lines[i + 1];
                }
                else if (string.IsNullOrEmpty(opt.Endpoint) && line.StartsWith("https://", StringComparison.OrdinalIgnoreCase) && line.Contains(".r2.cloudflarestorage.com", StringComparison.OrdinalIgnoreCase))
                {
                    opt.Endpoint = line;
                }
            }
        }
        catch
        {
            // Ignore malformed file; fallback remains local disk
        }
    }

    private sealed class ResponseDisposingStream : Stream
    {
        private readonly Stream _inner;
        private readonly HttpResponseMessage _response;

        public ResponseDisposingStream(Stream inner, HttpResponseMessage response)
        {
            _inner = inner;
            _response = response;
        }

        public override bool CanRead => _inner.CanRead;
        public override bool CanSeek => _inner.CanSeek;
        public override bool CanWrite => false;
        public override long Length => _inner.Length;
        public override long Position { get => _inner.Position; set => _inner.Position = value; }
        public override void Flush() => _inner.Flush();
        public override int Read(byte[] buffer, int offset, int count) => _inner.Read(buffer, offset, count);
        public override ValueTask<int> ReadAsync(Memory<byte> buffer, CancellationToken ct = default) => _inner.ReadAsync(buffer, ct);
        public override Task<int> ReadAsync(byte[] buffer, int offset, int count, CancellationToken ct) => _inner.ReadAsync(buffer, offset, count, ct);
        public override long Seek(long offset, SeekOrigin origin) => _inner.Seek(offset, origin);
        public override void SetLength(long value) => throw new NotSupportedException();
        public override void Write(byte[] buffer, int offset, int count) => throw new NotSupportedException();

        protected override void Dispose(bool disposing)
        {
            if (disposing)
            {
                _inner.Dispose();
                _response.Dispose();
            }
            base.Dispose(disposing);
        }

        public override async ValueTask DisposeAsync()
        {
            await _inner.DisposeAsync();
            _response.Dispose();
            await base.DisposeAsync();
        }
    }
}
