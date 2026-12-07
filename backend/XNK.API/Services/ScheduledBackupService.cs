using System.Diagnostics;
using System.IO.Compression;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using XNK.Core.Entities;
using XNK.Core.Enums;
using XNK.Infrastructure.Data;

namespace XNK.API.Services;

public class BackupScheduleConfig
{
    public bool Enabled { get; set; } = false;
    public string Frequency { get; set; } = "daily"; // daily | every_6h | every_12h | weekly
    public string TimeOfDay { get; set; } = "02:00"; // HH:mm (Asia/Ho_Chi_Minh)
    public int DayOfWeek { get; set; } = 0; // 0 = Sunday .. 6 = Saturday (for weekly)
    public int RetentionDays { get; set; } = 30;
    public int MaxFiles { get; set; } = 20;
    public DateTime? LastAutoRunAt { get; set; }
    public string? LastAutoStatus { get; set; }
    public string? LastAutoFile { get; set; }
}

/// <summary>
/// Real server-side background scheduler for automatic PostgreSQL .sql.gz backups + retention pruning.
/// </summary>
public class ScheduledBackupService : BackgroundService
{
    private readonly IServiceProvider _services;
    private readonly IConfiguration _config;
    private readonly IWebHostEnvironment _env;
    private readonly ILogger<ScheduledBackupService> _logger;

    private static readonly JsonSerializerOptions JsonOpts = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        PropertyNameCaseInsensitive = true
    };

    public ScheduledBackupService(
        IServiceProvider services,
        IConfiguration config,
        IWebHostEnvironment env,
        ILogger<ScheduledBackupService> logger)
    {
        _services = services;
        _config = config;
        _env = env;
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

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        // Wait 20s after startup before first check
        try { await Task.Delay(TimeSpan.FromSeconds(20), stoppingToken); }
        catch (OperationCanceledException) { return; }

        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                await CheckAndRunScheduledBackupAsync(stoppingToken);
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                _logger.LogError(ex, "Error in ScheduledBackupService loop.");
            }

            try { await Task.Delay(TimeSpan.FromSeconds(60), stoppingToken); }
            catch (OperationCanceledException) { break; }
        }
    }

    private async Task CheckAndRunScheduledBackupAsync(CancellationToken ct)
    {
        using var scope = _services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var cfg = await LoadScheduleAsync(db);
        if (!cfg.Enabled) return;

        var nowUtc = DateTime.UtcNow;
        var tz = GetVietnamTimeZone();
        var nowVn = TimeZoneInfo.ConvertTimeFromUtc(nowUtc, tz);

        var isDue = false;
        switch ((cfg.Frequency ?? "daily").ToLowerInvariant())
        {
            case "every_6h":
                isDue = !cfg.LastAutoRunAt.HasValue || (nowUtc - cfg.LastAutoRunAt.Value) >= TimeSpan.FromHours(6);
                break;
            case "every_12h":
                isDue = !cfg.LastAutoRunAt.HasValue || (nowUtc - cfg.LastAutoRunAt.Value) >= TimeSpan.FromHours(12);
                break;
            case "weekly":
                if ((int)nowVn.DayOfWeek == Math.Clamp(cfg.DayOfWeek, 0, 6) && IsTimeReached(nowVn, cfg.TimeOfDay))
                {
                    var lastVn = cfg.LastAutoRunAt.HasValue ? TimeZoneInfo.ConvertTimeFromUtc(cfg.LastAutoRunAt.Value, tz) : (DateTime?)null;
                    isDue = !lastVn.HasValue || lastVn.Value.Date < nowVn.Date;
                }
                break;
            default: // daily
                if (IsTimeReached(nowVn, cfg.TimeOfDay))
                {
                    var lastVn = cfg.LastAutoRunAt.HasValue ? TimeZoneInfo.ConvertTimeFromUtc(cfg.LastAutoRunAt.Value, tz) : (DateTime?)null;
                    isDue = !lastVn.HasValue || lastVn.Value.Date < nowVn.Date;
                }
                break;
        }

        if (!isDue) return;

        var (ok, fileName, _, error) = await RunBackupNowAsync(db, isAuto: true, triggeredBy: "AutoScheduler", ct);
        cfg.LastAutoRunAt = DateTime.UtcNow;
        cfg.LastAutoStatus = ok ? $"Thành công ({fileName})" : $"Lỗi: {(string.IsNullOrWhiteSpace(error) ? "pg_dump thất bại" : "Kiểm tra log máy chủ")}";
        if (ok) cfg.LastAutoFile = fileName;
        await SaveScheduleAsync(db, cfg, "AutoScheduler");
    }

    public async Task<(bool Ok, string FileName, long SizeBytes, string Error)> RunBackupNowAsync(
        AppDbContext db, bool isAuto, string triggeredBy, CancellationToken ct = default)
    {
        var cs = _config.GetConnectionString("DefaultConnection") ?? string.Empty;
        var builder = new NpgsqlConnectionStringBuilder(cs);
        var host = string.IsNullOrWhiteSpace(builder.Host) ? "localhost" : builder.Host;
        var port = builder.Port > 0 ? builder.Port : 5432;
        var database = string.IsNullOrWhiteSpace(builder.Database) ? "xnk_db" : builder.Database;
        var username = string.IsNullOrWhiteSpace(builder.Username) ? "xnk_admin" : builder.Username;
        var password = builder.Password ?? string.Empty;

        var (ok, sqlBytes, err) = await ExecutePgDumpAsync(host, port, database, username, password, ct);
        if (!ok || sqlBytes.Length == 0)
        {
            _logger.LogError("ScheduledBackupService pg_dump failed: {Error}", err);
            return (false, string.Empty, 0, err);
        }

        var prefix = isAuto ? "xnk_auto" : "xnk_admin";
        var fileName = $"{prefix}_{DateTime.UtcNow:yyyyMMdd_HHmmss}.sql.gz";
        var destPath = Path.Combine(BackupDirectory, fileName);

        await using (var fs = new FileStream(destPath, FileMode.Create, FileAccess.Write, FileShare.None))
        await using (var gz = new GZipStream(fs, CompressionLevel.Optimal))
        {
            await gz.WriteAsync(sqlBytes, ct);
        }

        var fi = new FileInfo(destPath);
        var schedule = await LoadScheduleAsync(db);
        PruneOldBackups(schedule.RetentionDays, schedule.MaxFiles);

        db.AuditLogs.Add(new AuditLog
        {
            UserId = null,
            UserName = triggeredBy,
            Timestamp = DateTime.UtcNow,
            Action = AuditAction.Create,
            Module = "Backup",
            EntityType = "DatabaseBackup",
            Description = isAuto
                ? $"Sao lưu tự động PostgreSQL thành công: {fileName} ({fi.Length / 1024.0:F1} KB)"
                : $"Admin sao lưu PostgreSQL thành công: {fileName} ({fi.Length / 1024.0:F1} KB)"
        });
        await db.SaveChangesAsync(ct);

        return (true, fileName, fi.Length, string.Empty);
    }

    private void PruneOldBackups(int retentionDays, int maxFiles)
    {
        try
        {
            var safeDays = Math.Clamp(retentionDays, 1, 365);
            var safeMax = Math.Clamp(maxFiles, 3, 200);
            var cutoff = DateTime.UtcNow.AddDays(-safeDays);

            var files = new DirectoryInfo(BackupDirectory)
                .GetFiles("*.sql.gz")
                .OrderByDescending(f => f.CreationTimeUtc)
                .ToList();

            for (int i = 0; i < files.Count; i++)
            {
                if (i >= safeMax || (i >= 3 && files[i].CreationTimeUtc < cutoff))
                {
                    try { files[i].Delete(); } catch { }
                }
            }
        }
        catch { }
    }

    public static async Task<BackupScheduleConfig> LoadScheduleAsync(AppDbContext db)
    {
        var conn = (NpgsqlConnection)db.Database.GetDbConnection();
        if (conn.State != System.Data.ConnectionState.Open) await conn.OpenAsync();
        await using var cmd = new NpgsqlCommand(
            "SELECT value::text FROM admin_platform_config WHERE key = 'backup_schedule';", conn);
        var raw = await cmd.ExecuteScalarAsync() as string;
        if (string.IsNullOrWhiteSpace(raw)) return new BackupScheduleConfig();
        try { return JsonSerializer.Deserialize<BackupScheduleConfig>(raw, JsonOpts) ?? new BackupScheduleConfig(); }
        catch { return new BackupScheduleConfig(); }
    }

    public static async Task SaveScheduleAsync(AppDbContext db, BackupScheduleConfig cfg, string updatedBy)
    {
        var conn = (NpgsqlConnection)db.Database.GetDbConnection();
        if (conn.State != System.Data.ConnectionState.Open) await conn.OpenAsync();
        var json = JsonSerializer.Serialize(cfg, JsonOpts);
        await using var cmd = new NpgsqlCommand(@"
            INSERT INTO admin_platform_config (key, value, updated_at, updated_by)
            VALUES ('backup_schedule', @val::jsonb, @ts, @by)
            ON CONFLICT (key) DO UPDATE SET
                value = EXCLUDED.value,
                updated_at = EXCLUDED.updated_at,
                updated_by = EXCLUDED.updated_by;", conn);
        cmd.Parameters.AddWithValue("val", json);
        cmd.Parameters.AddWithValue("ts", DateTime.UtcNow);
        cmd.Parameters.AddWithValue("by", updatedBy);
        await cmd.ExecuteNonQueryAsync();
    }

    private static async Task<(bool Ok, byte[] Data, string Error)> ExecutePgDumpAsync(
        string host, int port, string database, string username, string password, CancellationToken ct)
    {
        // Primary: docker container xnk_postgres with ArgumentList (zero shell interpolation)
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
        dockerPsi.ArgumentList.Add($"PGPASSWORD={password}");
        dockerPsi.ArgumentList.Add("xnk_postgres");
        dockerPsi.ArgumentList.Add("pg_dump");
        dockerPsi.ArgumentList.Add("-U");
        dockerPsi.ArgumentList.Add(username);
        dockerPsi.ArgumentList.Add("-d");
        dockerPsi.ArgumentList.Add(database);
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
            }
        }
        catch { /* fallback to native pg_dump */ }

        // Fallback: native pg_dump
        var psi = new ProcessStartInfo
        {
            FileName = "pg_dump",
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            UseShellExecute = false,
            CreateNoWindow = true
        };
        psi.ArgumentList.Add("-h");
        psi.ArgumentList.Add(host);
        psi.ArgumentList.Add("-p");
        psi.ArgumentList.Add(port.ToString());
        psi.ArgumentList.Add("-U");
        psi.ArgumentList.Add(username);
        psi.ArgumentList.Add("-d");
        psi.ArgumentList.Add(database);
        psi.ArgumentList.Add("--clean");
        psi.ArgumentList.Add("--if-exists");
        psi.ArgumentList.Add("--no-owner");
        psi.Environment["PGPASSWORD"] = password;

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

    private static bool IsTimeReached(DateTime nowVn, string? timeOfDay)
    {
        if (string.IsNullOrWhiteSpace(timeOfDay)) return nowVn.Hour >= 2;
        var parts = timeOfDay.Trim().Split(':');
        if (parts.Length < 2 || !int.TryParse(parts[0], out var hh) || !int.TryParse(parts[1], out var mm))
            return nowVn.Hour >= 2;
        return (nowVn.Hour * 60 + nowVn.Minute) >= (Math.Clamp(hh, 0, 23) * 60 + Math.Clamp(mm, 0, 59));
    }

    private static TimeZoneInfo GetVietnamTimeZone()
    {
        try { return TimeZoneInfo.FindSystemTimeZoneById("SE Asia Standard Time"); }
        catch
        {
            try { return TimeZoneInfo.FindSystemTimeZoneById("Asia/Ho_Chi_Minh"); }
            catch { return TimeZoneInfo.CreateCustomTimeZone("ICT", TimeSpan.FromHours(7), "ICT", "ICT"); }
        }
    }
}
