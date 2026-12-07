using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using XNK.Core.Entities;
using XNK.Core.Enums;
using XNK.Core.Security;
using XNK.Infrastructure.Data;

namespace XNK.API.Services;

public class BackupScheduleConfig
{
    public bool Enabled { get; set; } = false;
    public string Frequency { get; set; } = "daily"; // daily | every_6h | every_12h | weekly
    public string TimeOfDay { get; set; } = "02:00"; // HH:mm (Asia/Ho_Chi_Minh)
    public int DayOfWeek { get; set; } = 0; // 0 = Sunday .. 6 = Saturday (for weekly)
    public int RetentionDays { get; set; } = 30;
    public int MaxFiles { get; set; } = BackupManagerService.MaxTotalBackups;
    public DateTime? LastAutoRunAt { get; set; }
    public string? LastAutoStatus { get; set; }
    public string? LastAutoFile { get; set; }
}

/// <summary>
/// Server-side background scheduler for automatic PostgreSQL .sql.gz backups.
/// Delegates execution & 5-Cloud / 15-VPS tiered retention to BackupManagerService.
/// </summary>
public class ScheduledBackupService : BackgroundService
{
    private readonly IServiceProvider _services;
    private readonly BackupManagerService _backupManager;
    private readonly ILogger<ScheduledBackupService> _logger;

    private static readonly JsonSerializerOptions JsonOpts = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        PropertyNameCaseInsensitive = true
    };

    public ScheduledBackupService(
        IServiceProvider services,
        BackupManagerService backupManager,
        ILogger<ScheduledBackupService> logger)
    {
        _services = services;
        _backupManager = backupManager;
        _logger = logger;
    }

    public string BackupDirectory => _backupManager.BackupDirectory;

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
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

        try
        {
            var (ok, fileName, _, error) = await RunBackupNowAsync(db, isAuto: true, triggeredBy: "AutoScheduler", ct);
            cfg.LastAutoRunAt = DateTime.UtcNow;
            cfg.LastAutoStatus = ok
                ? $"Thành công ({fileName})"
                : $"Lỗi: {(string.IsNullOrWhiteSpace(error) ? "pg_dump thất bại" : "Kiểm tra log máy chủ")}";
            if (ok) cfg.LastAutoFile = fileName;
        }
        catch (StorageQuotaExceededException qex)
        {
            cfg.LastAutoRunAt = DateTime.UtcNow;
            cfg.LastAutoStatus = $"Hết dung lượng R2 (9 GB): {qex.Message}";
            _logger.LogWarning("Auto backup skipped due to 9 GB R2 quota: {Message}", qex.Message);
        }

        await SaveScheduleAsync(db, cfg, "AutoScheduler");
    }

    public async Task<(bool Ok, string FileName, long SizeBytes, string Error)> RunBackupNowAsync(
        AppDbContext db, bool isAuto, string triggeredBy, CancellationToken ct = default)
    {
        var prefix = isAuto ? "xnk_auto" : "xnk_admin";
        var (ok, dto, err) = await _backupManager.CreateBackupAsync(db, prefix, triggeredBy, ct);
        if (!ok || dto == null)
        {
            return (false, string.Empty, 0, err);
        }

        db.AuditLogs.Add(new AuditLog
        {
            UserId = null,
            UserName = triggeredBy,
            Timestamp = DateTime.UtcNow,
            Action = AuditAction.Create,
            Module = "Backup",
            EntityType = "DatabaseBackup",
            Description = isAuto
                ? $"Sao lưu tự động PostgreSQL thành công ({dto.StorageLabel}): {dto.FileName} ({dto.SizeFormatted})"
                : $"Admin sao lưu PostgreSQL thành công ({dto.StorageLabel}): {dto.FileName} ({dto.SizeFormatted})"
        });
        await db.SaveChangesAsync(ct);

        return (true, dto.FileName, dto.SizeBytes, string.Empty);
    }

    public static async Task<BackupScheduleConfig> LoadScheduleAsync(AppDbContext db)
    {
        var conn = (NpgsqlConnection)db.Database.GetDbConnection();
        if (conn.State != System.Data.ConnectionState.Open) await conn.OpenAsync();
        await using var cmd = new NpgsqlCommand(
            "SELECT value::text FROM admin_platform_config WHERE key = 'backup_schedule';", conn);
        var raw = await cmd.ExecuteScalarAsync() as string;
        if (string.IsNullOrWhiteSpace(raw)) return new BackupScheduleConfig();
        try
        {
            var cfg = JsonSerializer.Deserialize<BackupScheduleConfig>(raw, JsonOpts) ?? new BackupScheduleConfig();
            cfg.MaxFiles = BackupManagerService.MaxTotalBackups;
            return cfg;
        }
        catch
        {
            return new BackupScheduleConfig();
        }
    }

    public static async Task SaveScheduleAsync(AppDbContext db, BackupScheduleConfig cfg, string updatedBy)
    {
        cfg.MaxFiles = BackupManagerService.MaxTotalBackups;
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
