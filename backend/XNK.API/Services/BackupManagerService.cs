using System.Diagnostics;
using System.IO.Compression;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using XNK.Core.DTOs;
using XNK.Core.Interfaces;
using XNK.Core.Security;
using XNK.Infrastructure.Data;

namespace XNK.API.Services;

/// <summary>
/// Unified PostgreSQL backup engine with tiered Cloudflare R2 + VPS retention:
/// - Keeps at most 15 newest backups on VPS disk (oldest beyond #15 is deleted automatically).
/// - Mirrors the 5 newest backups (#1-#5) to Cloudflare R2 and stores only AES-256-GCM encrypted
///   references in PostgreSQL (admin_platform_config key 'backup_cloud_refs').
/// - In listings, ranks #1-#5 appear as Cloudflare R2 (their VPS mirror is hidden) and ranks #6-#15
///   appear as VPS local backups (10 visible).
/// - Enforces per-file limits (100 MB upload) and the global 9 GB Cloudflare R2 cap before upload.
/// </summary>
public sealed class BackupManagerService
{
    public const int MaxCloudBackups = 5;
    public const int MaxTotalBackups = 15;
    public const long MaxUploadBackupBytes = 100L * 1024 * 1024;
    private const string CloudRefsConfigKey = "backup_cloud_refs";
    private const string R2BackupPrefix = "backups/";

    private static readonly string[] AllowedExtensions = { ".sql.gz", ".sql", ".dump", ".gz" };

    private static readonly JsonSerializerOptions JsonOpts = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        PropertyNameCaseInsensitive = true
    };

    private readonly IConfiguration _config;
    private readonly IWebHostEnvironment _env;
    private readonly ICloudStorageService _cloud;
    private readonly ILogger<BackupManagerService> _logger;
    private readonly SemaphoreSlim _opLock = new(1, 1);

    public BackupManagerService(
        IConfiguration config,
        IWebHostEnvironment env,
        ICloudStorageService cloud,
        ILogger<BackupManagerService> logger)
    {
        _config = config;
        _env = env;
        _cloud = cloud;
        _logger = logger;
    }

    public string BackupDirectory
    {
        get
        {
            var dir = Path.Combine(_env.ContentRootPath, "backups");
            if (!Directory.Exists(dir)) Directory.CreateDirectory(dir);
            return dir;
        }
    }

    public static string FormatBytes(long bytes)
    {
        if (bytes >= 1_000_000_000L) return $"{bytes / 1_000_000_000.0:F2} GB";
        if (bytes >= 1024L * 1024) return $"{bytes / (1024.0 * 1024):F2} MB";
        if (bytes >= 1024L) return $"{bytes / 1024.0:F1} KB";
        return $"{bytes} B";
    }

    private sealed class CloudBackupRefRecord
    {
        public string FileName { get; set; } = string.Empty;
        public string EncryptedRef { get; set; } = string.Empty;
        public long SizeBytes { get; set; }
        public DateTime CreatedAtUtc { get; set; }
    }

    private sealed class MergedBackupItem
    {
        public string FileName { get; set; } = string.Empty;
        public long SizeBytes { get; set; }
        public DateTime CreatedAtUtc { get; set; }
        public string? LocalPath { get; set; }
        public CloudBackupRefRecord? CloudRef { get; set; }
    }

    private (string Host, int Port, string Database, string Username, string Password) ParsePgConnection()
    {
        var cs = _config.GetConnectionString("DefaultConnection") ?? string.Empty;
        var sb = new NpgsqlConnectionStringBuilder(cs);
        return (
            string.IsNullOrWhiteSpace(sb.Host) ? "localhost" : sb.Host,
            sb.Port > 0 ? sb.Port : 5432,
            string.IsNullOrWhiteSpace(sb.Database) ? "xnk_db" : sb.Database,
            string.IsNullOrWhiteSpace(sb.Username) ? "xnk_admin" : sb.Username,
            sb.Password ?? string.Empty);
    }

    private static string ClassifyBackupType(string fileName)
    {
        if (fileName.Contains("_upload", StringComparison.OrdinalIgnoreCase) ||
            fileName.StartsWith("upload_", StringComparison.OrdinalIgnoreCase))
            return "Tải lên thủ công";
        if (fileName.Contains("_auto", StringComparison.OrdinalIgnoreCase) ||
            fileName.StartsWith("xnk_auto_", StringComparison.OrdinalIgnoreCase))
            return "Tự động";
        return "Thủ công (pg_dump)";
    }

    private static string GetBackupContentType(string fileName)
    {
        if (fileName.EndsWith(".gz", StringComparison.OrdinalIgnoreCase)) return "application/gzip";
        if (fileName.EndsWith(".sql", StringComparison.OrdinalIgnoreCase)) return "text/plain; charset=utf-8";
        return "application/octet-stream";
    }

    // ==================== OVERVIEW & LISTING ====================

    public async Task<BackupOverviewDto> GetOverviewAsync(
        AppDbContext db, bool forceRefreshQuota = false, CancellationToken ct = default)
    {
        var pg = ParsePgConnection();
        var cloudRefs = await LoadCloudRefsAsync(db, ct);
        var localFiles = GetLocalBackupFiles();
        var merged = BuildMergedSortedList(localFiles, cloudRefs);

        var items = new List<BackupFileDto>(Math.Min(merged.Count, MaxTotalBackups));
        int rank = 0;
        foreach (var entry in merged.Take(MaxTotalBackups))
        {
            rank++;
            bool isOnCloud = rank <= MaxCloudBackups && entry.CloudRef != null && _cloud.IsEncryptedRef(entry.CloudRef.EncryptedRef);
            items.Add(new BackupFileDto
            {
                FileName = entry.FileName,
                SizeBytes = entry.SizeBytes,
                SizeFormatted = FormatBytes(entry.SizeBytes),
                CreatedAt = entry.CreatedAtUtc,
                Type = ClassifyBackupType(entry.FileName),
                Status = "Success",
                Rank = rank,
                StorageLocation = isOnCloud ? "Cloud" : "Vps",
                StorageLabel = isOnCloud ? "Cloudflare R2" : "VPS cục bộ",
                MirroredOnVps = entry.LocalPath != null,
                HasEncryptedRef = isOnCloud
            });
        }

        CloudStorageQuotaDto? quota = null;
        try
        {
            quota = await _cloud.GetQuotaStatusAsync(forceRefreshQuota, ct);
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Could not query Cloudflare R2 storage quota during backup overview.");
            quota = new CloudStorageQuotaDto
            {
                IsConfigured = _cloud.IsConfigured,
                QuotaBytes = _cloud.QuotaBytes,
                QuotaFormatted = FormatBytes(_cloud.QuotaBytes)
            };
        }

        var overview = new BackupOverviewDto
        {
            DatabaseName = pg.Database,
            Backups = items,
            CloudCount = items.Count(x => x.StorageLocation == "Cloud"),
            VpsVisibleCount = items.Count(x => x.StorageLocation == "Vps"),
            TotalStoredOnVps = localFiles.Count,
            MaxCloudBackups = MaxCloudBackups,
            MaxTotalBackups = MaxTotalBackups,
            CloudStorage = quota
        };

        try
        {
            var conn = (NpgsqlConnection)db.Database.GetDbConnection();
            if (conn.State != System.Data.ConnectionState.Open) await conn.OpenAsync(ct);
            overview.Connected = true;

            await using (var cmd = new NpgsqlCommand(
                "SELECT version(), pg_database_size(current_database()), (SELECT count(*) FROM pg_stat_activity WHERE datname = current_database())::int",
                conn))
            await using (var r = await cmd.ExecuteReaderAsync(ct))
            {
                if (await r.ReadAsync(ct))
                {
                    var ver = r.GetString(0);
                    var parts = ver.Split(' ', StringSplitOptions.RemoveEmptyEntries);
                    overview.DatabaseEngine = parts.Length >= 2 ? $"PostgreSQL {parts[1]}" : "PostgreSQL";
                    overview.DatabaseSizeBytes = r.GetInt64(1);
                    overview.DatabaseSizeFormatted = FormatBytes(overview.DatabaseSizeBytes);
                    overview.ActiveConnections = r.GetInt32(2);
                }
            }

            long totalRows = 0;
            totalRows += await db.Shipments.CountAsync(ct);
            totalRows += await db.Products.CountAsync(ct);
            totalRows += await db.Invoices.CountAsync(ct);
            totalRows += await db.Documents.CountAsync(ct);
            totalRows += await db.Users.CountAsync(ct);
            totalRows += await db.AuditLogs.CountAsync(ct);
            overview.TotalRecords = totalRows;
        }
        catch
        {
            overview.Connected = false;
        }

        return overview;
    }

    // ==================== CREATE BACKUP (MANUAL / AUTO / ADMIN) ====================

    public async Task<(bool Ok, BackupFileDto? File, string Error)> CreateBackupAsync(
        AppDbContext db, string filePrefix, string triggeredBy, CancellationToken ct = default)
    {
        var pg = ParsePgConnection();
        var (ok, sqlBytes, err) = await RunPgDumpAsync(pg, ct);
        if (!ok || sqlBytes.Length == 0)
        {
            _logger.LogError("pg_dump failed while creating backup ({Prefix}): {Error}", filePrefix, err);
            return (false, null, err);
        }

        var stamp = DateTime.UtcNow.AddHours(7).ToString("yyyyMMdd_HHmmss");
        var fileName = $"{filePrefix}_{stamp}.sql.gz";
        var destPath = Path.Combine(BackupDirectory, fileName);
        var tmpPath = destPath + ".tmp";

        await _opLock.WaitAsync(ct);
        try
        {
            await using (var fs = new FileStream(tmpPath, FileMode.Create, FileAccess.Write, FileShare.None))
            await using (var gz = new GZipStream(fs, CompressionLevel.Optimal))
            {
                await gz.WriteAsync(sqlBytes, ct);
            }

            var tmpInfo = new FileInfo(tmpPath);
            var createdAtUtc = DateTime.UtcNow;
            var cloudRefs = await LoadCloudRefsAsync(db, ct);

            string? encryptedRef = null;
            if (_cloud.IsConfigured)
            {
                try
                {
                    await PrepareCloudQuotaForNewBackupAsync(cloudRefs, tmpInfo.Length, ct);
                    await using var uploadStream = new FileStream(tmpPath, FileMode.Open, FileAccess.Read, FileShare.Read);
                    encryptedRef = await _cloud.UploadAsync(
                        uploadStream,
                        R2BackupPrefix + fileName,
                        "application/gzip",
                        bytesBeingFreed: 0,
                        ct);
                }
                catch (StorageQuotaExceededException)
                {
                    TryDeleteLocalFile(tmpPath);
                    throw;
                }
                catch (Exception ex)
                {
                    TryDeleteLocalFile(tmpPath);
                    _logger.LogError(ex, "Failed to upload backup {FileName} to Cloudflare R2.", fileName);
                    return (false, null, $"Không thể tải bản sao lưu lên Cloudflare R2: {ex.Message}");
                }
            }

            File.Move(tmpPath, destPath, overwrite: true);
            try { File.SetCreationTimeUtc(destPath, createdAtUtc); } catch { }
            try { File.SetLastWriteTimeUtc(destPath, createdAtUtc); } catch { }

            if (!string.IsNullOrEmpty(encryptedRef))
            {
                cloudRefs[fileName] = new CloudBackupRefRecord
                {
                    FileName = fileName,
                    EncryptedRef = encryptedRef,
                    SizeBytes = tmpInfo.Length,
                    CreatedAtUtc = createdAtUtc
                };
            }

            await EnforceTieredRetentionLockedAsync(db, cloudRefs, triggeredBy, ct);

            var dto = new BackupFileDto
            {
                FileName = fileName,
                SizeBytes = tmpInfo.Length,
                SizeFormatted = FormatBytes(tmpInfo.Length),
                CreatedAt = createdAtUtc,
                Type = ClassifyBackupType(fileName),
                Status = "Success",
                Rank = 1,
                StorageLocation = !string.IsNullOrEmpty(encryptedRef) ? "Cloud" : "Vps",
                StorageLabel = !string.IsNullOrEmpty(encryptedRef) ? "Cloudflare R2" : "VPS cục bộ",
                MirroredOnVps = true,
                HasEncryptedRef = !string.IsNullOrEmpty(encryptedRef)
            };

            return (true, dto, string.Empty);
        }
        catch
        {
            TryDeleteLocalFile(tmpPath);
            throw;
        }
        finally
        {
            _opLock.Release();
        }
    }

    // ==================== UPLOAD MANUAL BACKUP ====================

    public async Task<(bool Ok, int StatusCode, BackupFileDto? File, string Error)> UploadBackupAsync(
        AppDbContext db, IFormFile? file, string triggeredBy, CancellationToken ct = default)
    {
        if (file == null || file.Length <= 0)
            return (false, 400, null, "Vui lòng chọn tệp sao lưu hợp lệ (.sql, .sql.gz hoặc .dump).");

        if (file.Length > MaxUploadBackupBytes)
            return (false, 413, null, "Dung lượng tệp sao lưu vượt quá giới hạn 100 MB.");

        var origName = Path.GetFileName(file.FileName ?? string.Empty).Trim();
        var lower = origName.ToLowerInvariant();
        string ext;
        if (lower.EndsWith(".sql.gz")) ext = ".sql.gz";
        else if (lower.EndsWith(".sql")) ext = ".sql";
        else if (lower.EndsWith(".dump")) ext = ".dump";
        else if (lower.EndsWith(".gz")) ext = ".gz";
        else
            return (false, 400, null, "Chỉ chấp nhận tệp sao lưu PostgreSQL định dạng .sql, .sql.gz, .gz hoặc .dump.");

        var rawStem = origName[..^ext.Length];
        var safeStem = Regex.Replace(rawStem, @"[^a-zA-Z0-9._-]+", "_").Trim('_', '.');
        if (string.IsNullOrWhiteSpace(safeStem)) safeStem = "backup";
        if (safeStem.Length > 64) safeStem = safeStem[..64];

        var stamp = DateTime.UtcNow.AddHours(7).ToString("yyyyMMdd_HHmmss");
        var finalName = safeStem.StartsWith("upload_", StringComparison.OrdinalIgnoreCase)
            ? $"{safeStem}{ext}"
            : $"upload_{safeStem}_{stamp}{ext}";
        var rootFull = Path.GetFullPath(BackupDirectory).TrimEnd(Path.DirectorySeparatorChar) + Path.DirectorySeparatorChar;
        var destPath = Path.GetFullPath(Path.Combine(rootFull, finalName));
        if (!destPath.StartsWith(rootFull, StringComparison.OrdinalIgnoreCase))
            return (false, 400, null, "Tên tệp sao lưu không hợp lệ.");

        if (File.Exists(destPath))
        {
            finalName = $"upload_{safeStem}_{stamp}_{Guid.NewGuid().ToString("N")[..4]}{ext}";
            destPath = Path.GetFullPath(Path.Combine(rootFull, finalName));
        }

        // Defense-in-Depth header signature validation
        var headerBuf = new byte[Math.Min(4096, (int)file.Length)];
        await using (var peek = file.OpenReadStream())
        {
            var read = await peek.ReadAsync(headerBuf, ct);
            if (read < 2)
                return (false, 400, null, "Tệp sao lưu quá nhỏ hoặc bị hỏng.");

            if (ext is ".sql.gz" or ".gz")
            {
                if (headerBuf[0] != 0x1F || headerBuf[1] != 0x8B)
                    return (false, 400, null, "Tệp .gz không đúng chuẩn GZip (sai chữ ký đầu tệp).");
            }
            else if (ext == ".dump")
            {
                var sig = Encoding.ASCII.GetString(headerBuf, 0, Math.Min(5, read));
                if (sig != "PGDMP")
                    return (false, 400, null, "Tệp .dump không đúng định dạng PostgreSQL Custom Dump (PGDMP).");
            }
            else
            {
                for (int i = 0; i < read; i++)
                {
                    if (headerBuf[i] == 0x00)
                        return (false, 400, null, "Tệp .sql chứa dữ liệu nhị phân không hợp lệ.");
                }
            }
        }

        var tmpPath = destPath + ".tmp";
        await _opLock.WaitAsync(ct);
        try
        {
            try
            {
                await using (var fs = new FileStream(tmpPath, FileMode.Create, FileAccess.Write, FileShare.None))
                {
                    await file.CopyToAsync(fs, ct);
                }

                if (ext is ".sql.gz" or ".gz")
                {
                    await using var checkFs = new FileStream(tmpPath, FileMode.Open, FileAccess.Read);
                    await using var gz = new GZipStream(checkFs, CompressionMode.Decompress);
                    var testBuf = new byte[512];
                    var n = await gz.ReadAsync(testBuf, ct);
                    if (n <= 0) throw new InvalidDataException("Empty gzip payload.");
                }
            }
            catch (Exception ex)
            {
                TryDeleteLocalFile(tmpPath);
                _logger.LogWarning(ex, "Uploaded backup file failed validation: {FileName}", origName);
                return (false, 400, null, "Tệp sao lưu bị lỗi nén hoặc không thể giải nén. Vui lòng kiểm tra lại tệp.");
            }

            var fi = new FileInfo(tmpPath);
            var createdAtUtc = DateTime.UtcNow;
            var cloudRefs = await LoadCloudRefsAsync(db, ct);

            string? encryptedRef = null;
            if (_cloud.IsConfigured)
            {
                try
                {
                    await PrepareCloudQuotaForNewBackupAsync(cloudRefs, fi.Length, ct);
                    await using var uploadStream = new FileStream(tmpPath, FileMode.Open, FileAccess.Read, FileShare.Read);
                    encryptedRef = await _cloud.UploadAsync(
                        uploadStream,
                        R2BackupPrefix + finalName,
                        GetBackupContentType(finalName),
                        bytesBeingFreed: 0,
                        ct);
                }
                catch (StorageQuotaExceededException)
                {
                    TryDeleteLocalFile(tmpPath);
                    throw;
                }
                catch (Exception ex)
                {
                    TryDeleteLocalFile(tmpPath);
                    _logger.LogError(ex, "Failed to upload manual backup {FileName} to Cloudflare R2.", finalName);
                    return (false, 502, null, $"Không thể tải tệp sao lưu lên Cloudflare R2: {ex.Message}");
                }
            }

            File.Move(tmpPath, destPath, overwrite: false);
            try { File.SetCreationTimeUtc(destPath, createdAtUtc); } catch { }
            try { File.SetLastWriteTimeUtc(destPath, createdAtUtc); } catch { }

            if (!string.IsNullOrEmpty(encryptedRef))
            {
                cloudRefs[finalName] = new CloudBackupRefRecord
                {
                    FileName = finalName,
                    EncryptedRef = encryptedRef,
                    SizeBytes = fi.Length,
                    CreatedAtUtc = createdAtUtc
                };
            }

            await EnforceTieredRetentionLockedAsync(db, cloudRefs, triggeredBy, ct);

            var dto = new BackupFileDto
            {
                FileName = finalName,
                SizeBytes = fi.Length,
                SizeFormatted = FormatBytes(fi.Length),
                CreatedAt = createdAtUtc,
                Type = "Tải lên thủ công",
                Status = "Success",
                Rank = 1,
                StorageLocation = !string.IsNullOrEmpty(encryptedRef) ? "Cloud" : "Vps",
                StorageLabel = !string.IsNullOrEmpty(encryptedRef) ? "Cloudflare R2" : "VPS cục bộ",
                MirroredOnVps = true,
                HasEncryptedRef = !string.IsNullOrEmpty(encryptedRef)
            };

            return (true, 200, dto, string.Empty);
        }
        finally
        {
            _opLock.Release();
        }
    }

    // ==================== DOWNLOAD & RESTORE ====================

    public async Task<(bool Found, Stream? Stream, string ContentType, string SafeName)> OpenBackupReadAsync(
        AppDbContext db, string fileName, CancellationToken ct = default)
    {
        var safeName = Path.GetFileName(fileName ?? string.Empty);
        if (string.IsNullOrWhiteSpace(safeName))
            return (false, null, "application/octet-stream", string.Empty);

        var cloudRefs = await LoadCloudRefsAsync(db, ct);
        if (_cloud.IsConfigured && cloudRefs.TryGetValue(safeName, out var cloudRef) && !string.IsNullOrWhiteSpace(cloudRef.EncryptedRef))
        {
            try
            {
                var (stream, contentType, _) = await _cloud.DownloadAsync(cloudRef.EncryptedRef, ct);
                return (true, stream, string.IsNullOrWhiteSpace(contentType) ? GetBackupContentType(safeName) : contentType, safeName);
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "R2 download failed for backup {FileName}; falling back to local VPS copy.", safeName);
            }
        }

        var fullPath = Path.Combine(BackupDirectory, safeName);
        if (File.Exists(fullPath))
        {
            var stream = new FileStream(fullPath, FileMode.Open, FileAccess.Read, FileShare.Read);
            return (true, stream, GetBackupContentType(safeName), safeName);
        }

        return (false, null, "application/octet-stream", safeName);
    }

    public async Task<(bool Found, bool Ok, string Error)> RestoreBackupAsync(
        AppDbContext db, string fileName, CancellationToken ct = default)
    {
        var (found, stream, _, safeName) = await OpenBackupReadAsync(db, fileName, ct);
        if (!found || stream == null)
            return (false, false, "Không tìm thấy tệp sao lưu.");

        byte[] rawBytes;
        await using (stream)
        using (var ms = new MemoryStream())
        {
            await stream.CopyToAsync(ms, ct);
            rawBytes = ms.ToArray();
        }

        var pg = ParsePgConnection();
        bool ok;
        string err;

        if (safeName.EndsWith(".dump", StringComparison.OrdinalIgnoreCase))
        {
            (ok, err) = await RunPgRestoreAsync(pg, rawBytes, ct);
        }
        else if (safeName.EndsWith(".gz", StringComparison.OrdinalIgnoreCase))
        {
            using var inMs = new MemoryStream(rawBytes);
            await using var gz = new GZipStream(inMs, CompressionMode.Decompress);
            using var outMs = new MemoryStream();
            await gz.CopyToAsync(outMs, ct);
            (ok, err) = await RunPsqlRestoreAsync(pg, outMs.ToArray(), ct);
        }
        else
        {
            (ok, err) = await RunPsqlRestoreAsync(pg, rawBytes, ct);
        }

        if (ok)
        {
            AppDbContext.BumpDataVersion();
        }

        return (true, ok, err);
    }

    // ==================== DELETE BACKUP (+ AUTO-PROMOTE #6 -> CLOUD #5) ====================

    public async Task<(bool Found, string SafeName)> DeleteBackupAsync(
        AppDbContext db, string fileName, string triggeredBy, CancellationToken ct = default)
    {
        var safeName = Path.GetFileName(fileName ?? string.Empty);
        if (string.IsNullOrWhiteSpace(safeName))
            return (false, string.Empty);

        await _opLock.WaitAsync(ct);
        try
        {
            var cloudRefs = await LoadCloudRefsAsync(db, ct);
            var fullPath = Path.Combine(BackupDirectory, safeName);
            var existsLocal = File.Exists(fullPath);
            var existsCloud = cloudRefs.TryGetValue(safeName, out var cloudRef);

            if (!existsLocal && !existsCloud)
                return (false, safeName);

            if (existsCloud && cloudRef != null && _cloud.IsConfigured)
            {
                try
                {
                    await _cloud.DeleteAsync(cloudRef.EncryptedRef, ct);
                }
                catch (Exception ex)
                {
                    _logger.LogWarning(ex, "Could not delete backup {FileName} from Cloudflare R2.", safeName);
                }
            }
            cloudRefs.Remove(safeName);

            if (existsLocal)
            {
                TryDeleteLocalFile(fullPath);
            }

            // Re-enforce 5 Cloud / 15 VPS: if a Cloud backup was deleted, former #6 promotes to Cloud #5.
            await EnforceTieredRetentionLockedAsync(db, cloudRefs, triggeredBy, ct);
            return (true, safeName);
        }
        finally
        {
            _opLock.Release();
        }
    }

    // ==================== TIERED RETENTION ENGINE (5 CLOUD / 15 VPS) ====================

    /// <summary>
    /// Ensures uploading a new backup (which becomes rank #1) will NEVER push Cloudflare R2 over 9 GB.
    /// If R2 already has >= 5 backups, evicts the outgoing rank #5+ cloud copies first (their copies stay safe on VPS)
    /// when needed, or throws StorageQuotaExceededException (HTTP 413) if still above 9 GB.
    /// </summary>
    private async Task PrepareCloudQuotaForNewBackupAsync(
        Dictionary<string, CloudBackupRefRecord> cloudRefs, long incomingBytes, CancellationToken ct)
    {
        var sortedCloud = cloudRefs.Values
            .OrderByDescending(c => c.CreatedAtUtc)
            .ThenByDescending(c => c.FileName, StringComparer.OrdinalIgnoreCase)
            .ToList();

        // Backups that will move from Cloud (#5+) down to VPS (#6+) once the new backup becomes #1
        var outgoingCloud = sortedCloud.Skip(MaxCloudBackups - 1).ToList();
        var outgoingBytes = outgoingCloud.Sum(x => x.SizeBytes);

        // First validate whether total usage AFTER evicting outgoing cloud backups fits within 9 GB
        var quota = await _cloud.EnsureQuotaForUploadAsync(incomingBytes, bytesBeingFreed: outgoingBytes, ct);

        // If transient usage before eviction would exceed 9 GB, evict outgoing cloud copies first (VPS copies remain intact)
        if (quota.UsedBytes + incomingBytes > quota.QuotaBytes && outgoingCloud.Count > 0)
        {
            foreach (var old in outgoingCloud)
            {
                try
                {
                    await _cloud.DeleteAsync(old.EncryptedRef, ct);
                    cloudRefs.Remove(old.FileName);
                }
                catch (Exception ex)
                {
                    _logger.LogWarning(ex, "Failed pre-evicting backup {FileName} from R2.", old.FileName);
                }
            }
        }
    }

    private async Task EnforceTieredRetentionLockedAsync(
        AppDbContext db,
        Dictionary<string, CloudBackupRefRecord> cloudRefs,
        string updatedBy,
        CancellationToken ct)
    {
        var localFiles = GetLocalBackupFiles();
        var merged = BuildMergedSortedList(localFiles, cloudRefs);

        // 1. Delete everything older than rank #15 (from both VPS and R2)
        var evictedBeyond15 = merged.Skip(MaxTotalBackups).ToList();
        foreach (var item in evictedBeyond15)
        {
            if (item.LocalPath != null) TryDeleteLocalFile(item.LocalPath);
            if (item.CloudRef != null)
            {
                if (_cloud.IsConfigured)
                {
                    try { await _cloud.DeleteAsync(item.CloudRef.EncryptedRef, ct); }
                    catch (Exception ex) { _logger.LogWarning(ex, "Failed deleting evicted backup {FileName} from R2.", item.FileName); }
                }
                cloudRefs.Remove(item.FileName);
            }
        }

        var retained = merged.Take(MaxTotalBackups).ToList();
        var top5 = retained.Take(MaxCloudBackups).ToList();
        var vpsOnly6To15 = retained.Skip(MaxCloudBackups).ToList();

        // 2. Remove ranks #6-#15 from Cloudflare R2 (they remain stored on VPS!)
        foreach (var item in vpsOnly6To15)
        {
            if (item.CloudRef != null)
            {
                if (_cloud.IsConfigured)
                {
                    try { await _cloud.DeleteAsync(item.CloudRef.EncryptedRef, ct); }
                    catch (Exception ex) { _logger.LogWarning(ex, "Failed demoting backup {FileName} out of R2.", item.FileName); }
                }
                cloudRefs.Remove(item.FileName);
            }
        }

        // 3. Ensure top 5 newest are uploaded to Cloudflare R2 (e.g. promotion after delete)
        if (_cloud.IsConfigured)
        {
            foreach (var item in top5)
            {
                if (item.CloudRef != null && _cloud.IsEncryptedRef(item.CloudRef.EncryptedRef))
                    continue;
                if (item.LocalPath == null || !File.Exists(item.LocalPath))
                    continue;

                try
                {
                    await using var fs = new FileStream(item.LocalPath, FileMode.Open, FileAccess.Read, FileShare.Read);
                    var encRef = await _cloud.UploadAsync(
                        fs,
                        R2BackupPrefix + item.FileName,
                        GetBackupContentType(item.FileName),
                        bytesBeingFreed: 0,
                        ct);

                    cloudRefs[item.FileName] = new CloudBackupRefRecord
                    {
                        FileName = item.FileName,
                        EncryptedRef = encRef,
                        SizeBytes = item.SizeBytes,
                        CreatedAtUtc = item.CreatedAtUtc
                    };
                }
                catch (StorageQuotaExceededException qex)
                {
                    _logger.LogWarning("Skipped promoting backup {FileName} to R2 due to 9 GB quota: {Message}", item.FileName, qex.Message);
                }
                catch (Exception ex)
                {
                    _logger.LogWarning(ex, "Could not promote backup {FileName} to Cloudflare R2.", item.FileName);
                }
            }

            // 4. Sweep any orphaned R2 objects under backups/ not in top 5
            try
            {
                var top5Keys = new HashSet<string>(
                    top5.Select(t => R2BackupPrefix + t.FileName),
                    StringComparer.OrdinalIgnoreCase);

                var remoteBackups = await _cloud.ListObjectsAsync(R2BackupPrefix, ct);
                foreach (var obj in remoteBackups)
                {
                    if (!top5Keys.Contains(obj.Key))
                    {
                        try { await _cloud.DeleteAsync(obj.Key, ct); }
                        catch (Exception ex) { _logger.LogWarning(ex, "Failed sweeping orphan R2 backup {Key}.", obj.Key); }
                    }
                }
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Could not sweep orphaned R2 backup objects.");
            }
        }

        // Keep dictionary clean — only entries in retained top 5
        var validCloudNames = new HashSet<string>(top5.Select(x => x.FileName), StringComparer.OrdinalIgnoreCase);
        foreach (var staleKey in cloudRefs.Keys.Where(k => !validCloudNames.Contains(k)).ToList())
        {
            cloudRefs.Remove(staleKey);
        }

        await SaveCloudRefsAsync(db, cloudRefs, updatedBy, ct);
    }

    private List<FileInfo> GetLocalBackupFiles()
    {
        var dir = BackupDirectory;
        return Directory.GetFiles(dir)
            .Select(path => new FileInfo(path))
            .Where(fi =>
                AllowedExtensions.Any(ext => fi.Name.EndsWith(ext, StringComparison.OrdinalIgnoreCase)) &&
                !fi.Name.EndsWith(".tmp", StringComparison.OrdinalIgnoreCase))
            .OrderByDescending(fi => fi.CreationTimeUtc)
            .ThenByDescending(fi => fi.Name, StringComparer.OrdinalIgnoreCase)
            .ToList();
    }

    private static List<MergedBackupItem> BuildMergedSortedList(
        List<FileInfo> localFiles,
        Dictionary<string, CloudBackupRefRecord> cloudRefs)
    {
        var map = new Dictionary<string, MergedBackupItem>(StringComparer.OrdinalIgnoreCase);

        foreach (var fi in localFiles)
        {
            var ts = fi.CreationTimeUtc > fi.LastWriteTimeUtc ? fi.CreationTimeUtc : fi.LastWriteTimeUtc;
            map[fi.Name] = new MergedBackupItem
            {
                FileName = fi.Name,
                SizeBytes = fi.Length,
                CreatedAtUtc = ts,
                LocalPath = fi.FullName
            };
        }

        foreach (var kv in cloudRefs)
        {
            if (map.TryGetValue(kv.Key, out var existing))
            {
                existing.CloudRef = kv.Value;
                if (kv.Value.CreatedAtUtc > existing.CreatedAtUtc)
                    existing.CreatedAtUtc = kv.Value.CreatedAtUtc;
            }
            else
            {
                map[kv.Key] = new MergedBackupItem
                {
                    FileName = kv.Value.FileName,
                    SizeBytes = kv.Value.SizeBytes,
                    CreatedAtUtc = kv.Value.CreatedAtUtc,
                    CloudRef = kv.Value
                };
            }
        }

        return map.Values
            .OrderByDescending(x => x.CreatedAtUtc)
            .ThenByDescending(x => x.FileName, StringComparer.OrdinalIgnoreCase)
            .ToList();
    }

    private static async Task<Dictionary<string, CloudBackupRefRecord>> LoadCloudRefsAsync(AppDbContext db, CancellationToken ct)
    {
        var result = new Dictionary<string, CloudBackupRefRecord>(StringComparer.OrdinalIgnoreCase);
        try
        {
            var conn = (NpgsqlConnection)db.Database.GetDbConnection();
            if (conn.State != System.Data.ConnectionState.Open) await conn.OpenAsync(ct);

            await using var cmd = new NpgsqlCommand(
                "SELECT value::text FROM admin_platform_config WHERE key = @k;", conn);
            cmd.Parameters.AddWithValue("k", CloudRefsConfigKey);
            var raw = await cmd.ExecuteScalarAsync(ct) as string;
            if (string.IsNullOrWhiteSpace(raw)) return result;

            var list = JsonSerializer.Deserialize<List<CloudBackupRefRecord>>(raw, JsonOpts);
            if (list != null)
            {
                foreach (var item in list)
                {
                    if (!string.IsNullOrWhiteSpace(item.FileName) && !string.IsNullOrWhiteSpace(item.EncryptedRef))
                        result[item.FileName] = item;
                }
            }
        }
        catch
        {
            // Table may not exist yet in isolated unit test DB; safely return empty map
        }
        return result;
    }

    private static async Task SaveCloudRefsAsync(
        AppDbContext db,
        Dictionary<string, CloudBackupRefRecord> cloudRefs,
        string updatedBy,
        CancellationToken ct)
    {
        var conn = (NpgsqlConnection)db.Database.GetDbConnection();
        if (conn.State != System.Data.ConnectionState.Open) await conn.OpenAsync(ct);

        var ordered = cloudRefs.Values
            .OrderByDescending(x => x.CreatedAtUtc)
            .ThenByDescending(x => x.FileName, StringComparer.OrdinalIgnoreCase)
            .ToList();
        var json = JsonSerializer.Serialize(ordered, JsonOpts);

        await using var cmd = new NpgsqlCommand(@"
            INSERT INTO admin_platform_config (key, value, updated_at, updated_by)
            VALUES (@k, @val::jsonb, @ts, @by)
            ON CONFLICT (key) DO UPDATE SET
                value = EXCLUDED.value,
                updated_at = EXCLUDED.updated_at,
                updated_by = EXCLUDED.updated_by;", conn);
        cmd.Parameters.AddWithValue("k", CloudRefsConfigKey);
        cmd.Parameters.AddWithValue("val", json);
        cmd.Parameters.AddWithValue("ts", DateTime.UtcNow);
        cmd.Parameters.AddWithValue("by", string.IsNullOrWhiteSpace(updatedBy) ? "system" : updatedBy);
        await cmd.ExecuteNonQueryAsync(ct);
    }

    private static void TryDeleteLocalFile(string path)
    {
        try { if (File.Exists(path)) File.Delete(path); } catch { }
    }

    // ==================== POSTGRESQL PROCESS HELPERS ====================

    private static async Task<(bool Ok, byte[] Data, string Error)> RunPgDumpAsync(
        (string Host, int Port, string Database, string Username, string Password) pg, CancellationToken ct)
    {
        var dockerPsi = new ProcessStartInfo
        {
            FileName = "docker",
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            UseShellExecute = false,
            CreateNoWindow = true
        };
        dockerPsi.ArgumentList.Add("exec");
        dockerPsi.ArgumentList.Add("-e");
        dockerPsi.ArgumentList.Add($"PGPASSWORD={pg.Password}");
        dockerPsi.ArgumentList.Add("xnk_postgres");
        dockerPsi.ArgumentList.Add("pg_dump");
        dockerPsi.ArgumentList.Add("-U");
        dockerPsi.ArgumentList.Add(pg.Username);
        dockerPsi.ArgumentList.Add("-d");
        dockerPsi.ArgumentList.Add(pg.Database);
        dockerPsi.ArgumentList.Add("--clean");
        dockerPsi.ArgumentList.Add("--if-exists");
        dockerPsi.ArgumentList.Add("--no-owner");

        try
        {
            using var proc = Process.Start(dockerPsi);
            if (proc != null)
            {
                using var ms = new MemoryStream();
                var copyTask = proc.StandardOutput.BaseStream.CopyToAsync(ms, ct);
                var errTask = proc.StandardError.ReadToEndAsync(ct);
                await Task.WhenAll(copyTask, errTask);
                await proc.WaitForExitAsync(ct);
                if (proc.ExitCode == 0) return (true, ms.ToArray(), string.Empty);
                var errStr = await errTask;
                var nativeRes = await RunNativePgDumpAsync(pg, ct);
                return nativeRes.Ok ? nativeRes : (false, Array.Empty<byte>(), errStr);
            }
        }
        catch { /* fallback to native */ }

        return await RunNativePgDumpAsync(pg, ct);
    }

    private static async Task<(bool Ok, byte[] Data, string Error)> RunNativePgDumpAsync(
        (string Host, int Port, string Database, string Username, string Password) pg, CancellationToken ct)
    {
        var psi = new ProcessStartInfo
        {
            FileName = "pg_dump",
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            UseShellExecute = false,
            CreateNoWindow = true
        };
        psi.ArgumentList.Add("-h");
        psi.ArgumentList.Add(pg.Host);
        psi.ArgumentList.Add("-p");
        psi.ArgumentList.Add(pg.Port.ToString());
        psi.ArgumentList.Add("-U");
        psi.ArgumentList.Add(pg.Username);
        psi.ArgumentList.Add("-d");
        psi.ArgumentList.Add(pg.Database);
        psi.ArgumentList.Add("--clean");
        psi.ArgumentList.Add("--if-exists");
        psi.ArgumentList.Add("--no-owner");
        psi.Environment["PGPASSWORD"] = pg.Password;

        try
        {
            using var proc = Process.Start(psi);
            if (proc == null) return (false, Array.Empty<byte>(), "Cannot start pg_dump.");
            using var ms = new MemoryStream();
            var copyTask = proc.StandardOutput.BaseStream.CopyToAsync(ms, ct);
            var errTask = proc.StandardError.ReadToEndAsync(ct);
            await Task.WhenAll(copyTask, errTask);
            await proc.WaitForExitAsync(ct);
            return proc.ExitCode == 0
                ? (true, ms.ToArray(), string.Empty)
                : (false, Array.Empty<byte>(), await errTask);
        }
        catch (Exception ex)
        {
            return (false, Array.Empty<byte>(), ex.Message);
        }
    }

    private static async Task<(bool Ok, string Error)> RunPsqlRestoreAsync(
        (string Host, int Port, string Database, string Username, string Password) pg, byte[] sqlBytes, CancellationToken ct)
    {
        var dockerPsi = new ProcessStartInfo
        {
            FileName = "docker",
            RedirectStandardInput = true,
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            UseShellExecute = false,
            CreateNoWindow = true
        };
        dockerPsi.ArgumentList.Add("exec");
        dockerPsi.ArgumentList.Add("-i");
        dockerPsi.ArgumentList.Add("-e");
        dockerPsi.ArgumentList.Add($"PGPASSWORD={pg.Password}");
        dockerPsi.ArgumentList.Add("xnk_postgres");
        dockerPsi.ArgumentList.Add("psql");
        dockerPsi.ArgumentList.Add("-v");
        dockerPsi.ArgumentList.Add("ON_ERROR_STOP=0");
        dockerPsi.ArgumentList.Add("-U");
        dockerPsi.ArgumentList.Add(pg.Username);
        dockerPsi.ArgumentList.Add("-d");
        dockerPsi.ArgumentList.Add(pg.Database);

        try
        {
            using var proc = Process.Start(dockerPsi);
            if (proc != null)
            {
                await proc.StandardInput.BaseStream.WriteAsync(sqlBytes, ct);
                await proc.StandardInput.BaseStream.FlushAsync(ct);
                proc.StandardInput.Close();
                var outTask = proc.StandardOutput.ReadToEndAsync(ct);
                var errTask = proc.StandardError.ReadToEndAsync(ct);
                await Task.WhenAll(outTask, errTask);
                await proc.WaitForExitAsync(ct);
                if (proc.ExitCode == 0) return (true, string.Empty);
                var dockerErr = await errTask;
                var nativeRes = await RunNativePsqlRestoreAsync(pg, sqlBytes, ct);
                return nativeRes.Ok ? nativeRes : (false, dockerErr);
            }
        }
        catch { /* fallback to native */ }

        return await RunNativePsqlRestoreAsync(pg, sqlBytes, ct);
    }

    private static async Task<(bool Ok, string Error)> RunNativePsqlRestoreAsync(
        (string Host, int Port, string Database, string Username, string Password) pg, byte[] sqlBytes, CancellationToken ct)
    {
        var psi = new ProcessStartInfo
        {
            FileName = "psql",
            RedirectStandardInput = true,
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            UseShellExecute = false,
            CreateNoWindow = true
        };
        psi.ArgumentList.Add("-h");
        psi.ArgumentList.Add(pg.Host);
        psi.ArgumentList.Add("-p");
        psi.ArgumentList.Add(pg.Port.ToString());
        psi.ArgumentList.Add("-U");
        psi.ArgumentList.Add(pg.Username);
        psi.ArgumentList.Add("-d");
        psi.ArgumentList.Add(pg.Database);
        psi.ArgumentList.Add("-v");
        psi.ArgumentList.Add("ON_ERROR_STOP=0");
        psi.Environment["PGPASSWORD"] = pg.Password;

        try
        {
            using var proc = Process.Start(psi);
            if (proc == null) return (false, "Cannot start native psql.");
            await proc.StandardInput.BaseStream.WriteAsync(sqlBytes, ct);
            await proc.StandardInput.BaseStream.FlushAsync(ct);
            proc.StandardInput.Close();
            var outTask = proc.StandardOutput.ReadToEndAsync(ct);
            var errTask = proc.StandardError.ReadToEndAsync(ct);
            await Task.WhenAll(outTask, errTask);
            await proc.WaitForExitAsync(ct);
            return proc.ExitCode == 0 ? (true, string.Empty) : (false, await errTask);
        }
        catch (Exception ex)
        {
            return (false, ex.Message);
        }
    }

    private static async Task<(bool Ok, string Error)> RunPgRestoreAsync(
        (string Host, int Port, string Database, string Username, string Password) pg, byte[] dumpBytes, CancellationToken ct)
    {
        var psi = new ProcessStartInfo
        {
            FileName = "pg_restore",
            RedirectStandardInput = true,
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            UseShellExecute = false,
            CreateNoWindow = true
        };
        psi.ArgumentList.Add("-h");
        psi.ArgumentList.Add(pg.Host);
        psi.ArgumentList.Add("-p");
        psi.ArgumentList.Add(pg.Port.ToString());
        psi.ArgumentList.Add("-U");
        psi.ArgumentList.Add(pg.Username);
        psi.ArgumentList.Add("-d");
        psi.ArgumentList.Add(pg.Database);
        psi.ArgumentList.Add("--clean");
        psi.ArgumentList.Add("--if-exists");
        psi.ArgumentList.Add("--no-owner");
        psi.Environment["PGPASSWORD"] = pg.Password;

        try
        {
            using var proc = Process.Start(psi);
            if (proc == null) return (false, "Cannot start pg_restore.");
            await proc.StandardInput.BaseStream.WriteAsync(dumpBytes, ct);
            await proc.StandardInput.BaseStream.FlushAsync(ct);
            proc.StandardInput.Close();
            var outTask = proc.StandardOutput.ReadToEndAsync(ct);
            var errTask = proc.StandardError.ReadToEndAsync(ct);
            await Task.WhenAll(outTask, errTask);
            await proc.WaitForExitAsync(ct);
            return proc.ExitCode == 0 ? (true, string.Empty) : (false, await errTask);
        }
        catch (Exception ex)
        {
            return (false, ex.Message);
        }
    }
}
