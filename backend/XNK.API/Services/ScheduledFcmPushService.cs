using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using XNK.Core.Enums;
using XNK.Infrastructure.Data;

namespace XNK.API.Services;

public class FcmPushConfig
{
    public bool Enabled { get; set; } = true;
    public List<string> ScheduleTimes { get; set; } = new() { "08:00", "13:00" }; // HH:mm (Asia/Ho_Chi_Minh)
    public List<string> TargetRoles { get; set; } = new() { "ALL" }; // ALL | Admin | ImportExport | Accountant | Staff | Worker
    public List<int> EtaDaysBefore { get; set; } = new() { 3, 2, 1 }; // Remind when ETA is N days away
    public bool NotifyOnArrivalDay { get; set; } = true; // ETA == today or Status == Arrived
    public bool NotifyOverdueEta { get; set; } = true; // ETA < today and not completed
    public bool NotifyMissingDocs { get; set; } = true; // Missing items/ETA/Invoice/B/L/Customs/CO
    public bool NotifyIncompleteShipment { get; set; } = true; // Open shipments not yet completed
    public bool GroupDigestMode { get; set; } = false; // Group by rule type instead of per-shipment alerts
    public bool QuietWeekends { get; set; } = false; // Skip Saturday & Sunday if enabled
    public DateTime? LastRunAt { get; set; }
    public string? LastRunSlot { get; set; }
    public string? LastRunSummary { get; set; }
}

public class FcmAlertCandidate
{
    public string RuleType { get; set; } = string.Empty;
    public string Title { get; set; } = string.Empty;
    public string Body { get; set; } = string.Empty;
    public Guid? ShipmentId { get; set; }
    public string? ShipmentCode { get; set; }
}

public class FcmRunSummary
{
    public bool DryRun { get; set; }
    public bool FirebaseConfigured { get; set; }
    public int ActiveDevices { get; set; }
    public int AlertsGenerated { get; set; }
    public int MessagesSent { get; set; }
    public int MessagesFailed { get; set; }
    public List<FcmAlertCandidate> Alerts { get; set; } = new();
    public string? Note { get; set; }
}

/// <summary>
/// Background scheduler that scans open shipments at Admin-configured Vietnam time slots
/// (default 08:00 & 13:00) and dispatches FCM push notifications to Android devices.
/// </summary>
public class ScheduledFcmPushService : BackgroundService
{
    private readonly IServiceProvider _services;
    private readonly FcmPushService _fcm;
    private readonly ILogger<ScheduledFcmPushService> _logger;

    private static readonly JsonSerializerOptions JsonOpts = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        PropertyNameCaseInsensitive = true
    };

    public ScheduledFcmPushService(
        IServiceProvider services,
        FcmPushService fcm,
        ILogger<ScheduledFcmPushService> logger)
    {
        _services = services;
        _fcm = fcm;
        _logger = logger;
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        try { await Task.Delay(TimeSpan.FromSeconds(25), stoppingToken); }
        catch (OperationCanceledException) { return; }

        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                await CheckAndDispatchScheduledSlotsAsync(stoppingToken);
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                _logger.LogError(ex, "Error in ScheduledFcmPushService loop.");
            }

            try { await Task.Delay(TimeSpan.FromSeconds(60), stoppingToken); }
            catch (OperationCanceledException) { break; }
        }
    }

    private async Task CheckAndDispatchScheduledSlotsAsync(CancellationToken ct)
    {
        using var scope = _services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();

        var cfg = await LoadConfigAsync(db, ct);
        if (!cfg.Enabled) return;
        var cred = await _fcm.GetCredentialStatusAsync(db, ct);
        if (!cred.Configured) return;

        var tz = GetVietnamTimeZone();
        var nowVn = TimeZoneInfo.ConvertTimeFromUtc(DateTime.UtcNow, tz);

        if (cfg.QuietWeekends && (nowVn.DayOfWeek == DayOfWeek.Saturday || nowVn.DayOfWeek == DayOfWeek.Sunday))
            return;

        var validSlots = NormalizeScheduleTimes(cfg.ScheduleTimes);
        if (validSlots.Count == 0) return;

        var todayStr = nowVn.ToString("yyyy-MM-dd");
        foreach (var slot in validSlots)
        {
            if (!IsWithinDispatchWindow(nowVn, slot, windowMinutes: 20)) continue;

            var slotKeyPrefix = $"{todayStr}|{slot}";
            if (await HasSlotAlreadyRunAsync(db, slotKeyPrefix, ct)) continue;

            var summary = await RunRulesNowAsync(db, cfg, triggeredBy: $"AutoScheduler ({slot})", dryRun: false, slotPrefix: slotKeyPrefix, ct: ct);

            cfg.LastRunAt = DateTime.UtcNow;
            cfg.LastRunSlot = slotKeyPrefix;
            cfg.LastRunSummary = summary.AlertsGenerated == 0
                ? $"Khung {slot}: Không có cảnh báo cần gửi"
                : $"Khung {slot}: {summary.AlertsGenerated} cảnh báo · Gửi OK {summary.MessagesSent}, Lỗi {summary.MessagesFailed}";
            await SaveConfigAsync(db, cfg, "AutoScheduler", ct);
        }
    }

    public async Task<FcmRunSummary> RunRulesNowAsync(
        AppDbContext db,
        FcmPushConfig cfg,
        string triggeredBy,
        bool dryRun = false,
        string? slotPrefix = null,
        CancellationToken ct = default)
    {
        var cred = await _fcm.GetCredentialStatusAsync(db, ct);
        var tokens = await FcmPushService.GetActiveTokensAsync(db, cfg.TargetRoles, ct);
        var alerts = await BuildAlertCandidatesAsync(db, cfg, ct);

        var summary = new FcmRunSummary
        {
            DryRun = dryRun,
            FirebaseConfigured = cred.Configured,
            ActiveDevices = tokens.Count,
            AlertsGenerated = alerts.Count,
            Alerts = alerts
        };

        if (dryRun)
        {
            summary.Note = alerts.Count == 0
                ? "Hiện không có lô hàng nào khớp quy tắc cảnh báo đang bật."
                : $"Tìm thấy {alerts.Count} thông báo sẽ gửi đến {tokens.Count} thiết bị Android.";
            return summary;
        }

        if (!cred.Configured)
        {
            summary.Note = "Chưa cấu hình Firebase Service Account JSON.";
            return summary;
        }

        if (tokens.Count == 0)
        {
            summary.Note = "Chưa có thiết bị Android nào đăng ký nhận thông báo FCM.";
            return summary;
        }

        var prefix = slotPrefix ?? $"manual|{DateTime.UtcNow:yyyy-MM-ddTHH:mm:ss}";

        // Always record a slot marker if scheduled run had 0 alerts so it won't re-scan every minute in the window
        if (alerts.Count == 0)
        {
            if (slotPrefix != null)
            {
                await FcmPushService.LogPushAsync(
                    db,
                    $"{prefix}|noop",
                    "scheduled_noop",
                    "Kiểm tra định kỳ — không có cảnh báo",
                    "Không có lô hàng nào khớp điều kiện thông báo.",
                    null,
                    new FcmSendResult { TargetCount = tokens.Count },
                    triggeredBy,
                    ct);
            }
            summary.Note = "Không có lô hàng nào cần cảnh báo.";
            return summary;
        }

        var idx = 0;
        foreach (var alert in alerts)
        {
            idx++;
            var data = new Dictionary<string, string>
            {
                ["ruleType"] = alert.RuleType,
                ["route"] = alert.ShipmentId.HasValue ? "shipment_detail" : "alerts"
            };
            if (alert.ShipmentId.HasValue)
                data["shipmentId"] = alert.ShipmentId.Value.ToString();
            if (!string.IsNullOrEmpty(alert.ShipmentCode))
                data["shipmentCode"] = alert.ShipmentCode;

            var sendRes = await _fcm.SendToTokensAsync(db, tokens, alert.Title, alert.Body, data, ct);
            summary.MessagesSent += sendRes.SuccessCount;
            summary.MessagesFailed += sendRes.FailCount;

            var itemSlotKey = $"{prefix}|{alert.RuleType}|{alert.ShipmentId?.ToString("N")[..8] ?? idx.ToString()}";
            await FcmPushService.LogPushAsync(db, itemSlotKey, alert.RuleType, alert.Title, alert.Body, alert.ShipmentId, sendRes, triggeredBy, ct);
        }

        summary.Note = $"Đã gửi {alerts.Count} thông báo tới {tokens.Count} thiết bị (Thành công: {summary.MessagesSent}, Lỗi: {summary.MessagesFailed}).";
        return summary;
    }

    public async Task<List<FcmAlertCandidate>> BuildAlertCandidatesAsync(
        AppDbContext db,
        FcmPushConfig cfg,
        CancellationToken ct = default)
    {
        var tz = GetVietnamTimeZone();
        var todayVn = TimeZoneInfo.ConvertTimeFromUtc(DateTime.UtcNow, tz).Date;

        var openShipments = await db.Shipments
            .AsNoTracking()
            .Where(s => s.Status != ShipmentStatus.Completed && s.Status != ShipmentStatus.Cancelled)
            .Select(s => new
            {
                s.Id,
                s.ShipmentCode,
                s.Type,
                s.ExpectedDate,
                s.Status,
                s.RequireCO,
                SupplierName = s.Supplier != null ? s.Supplier.CompanyName : null,
                CustomerName = s.Customer != null ? s.Customer.CompanyName : null,
                ItemCount = s.Items.Count(i => !i.IsDeleted),
                InvoiceCount = s.Invoices.Count(i => !i.IsDeleted && (i.Type == InvoiceType.CommercialInvoice || i.Type == InvoiceType.ProformaInvoice)),
                HasBlInvoice = s.Invoices.Any(i => !i.IsDeleted && i.Type == InvoiceType.BillOfLading),
                HasBlBooking = s.Bookings.Any(b => !b.IsDeleted && !string.IsNullOrEmpty(b.BookingNumber)),
                HasBlDoc = s.Documents.Any(d => !d.IsDeleted && d.Category == DocumentCategory.BillOfLading),
                HasCustoms = s.CustomsDeclarations.Any(c => !c.IsDeleted),
                HasCoDoc = s.Documents.Any(d => !d.IsDeleted && d.Category == DocumentCategory.CertificateOfOrigin)
            })
            .OrderBy(s => s.ExpectedDate ?? DateTime.MaxValue)
            .ThenBy(s => s.ShipmentCode)
            .ToListAsync(ct);

        var alerts = new List<FcmAlertCandidate>();
        var etaDaysSet = new HashSet<int>((cfg.EtaDaysBefore ?? new List<int>()).Where(d => d >= 1 && d <= 30));

        var upcomingItems = new List<(Guid Id, string Code, int Days, DateTime EtaVn, string Partner)>();
        var arrivedItems = new List<(Guid Id, string Code, DateTime? EtaVn, string Partner)>();
        var overdueItems = new List<(Guid Id, string Code, int OverdueDays, DateTime EtaVn, string Partner)>();
        var missingDocItems = new List<(Guid Id, string Code, List<string> Missing)>();

        foreach (var s in openShipments)
        {
            var partner = s.Type == ShipmentType.Import
                ? (s.SupplierName ?? "NCC")
                : (s.CustomerName ?? "Khách hàng");

            if (s.ExpectedDate.HasValue)
            {
                var etaUtc = s.ExpectedDate.Value.Kind == DateTimeKind.Utc
                    ? s.ExpectedDate.Value
                    : DateTime.SpecifyKind(s.ExpectedDate.Value, DateTimeKind.Utc);
                var etaVn = TimeZoneInfo.ConvertTimeFromUtc(etaUtc, tz).Date;
                var diffDays = (int)(etaVn - todayVn).TotalDays;

                if (diffDays > 0 && etaDaysSet.Contains(diffDays))
                {
                    upcomingItems.Add((s.Id, s.ShipmentCode, diffDays, etaVn, partner));
                }
                else if ((diffDays == 0 || s.Status == ShipmentStatus.Arrived) && cfg.NotifyOnArrivalDay)
                {
                    arrivedItems.Add((s.Id, s.ShipmentCode, etaVn, partner));
                }
                else if (diffDays < 0 && cfg.NotifyOverdueEta)
                {
                    overdueItems.Add((s.Id, s.ShipmentCode, Math.Abs(diffDays), etaVn, partner));
                }
            }
            else if (s.Status == ShipmentStatus.Arrived && cfg.NotifyOnArrivalDay)
            {
                arrivedItems.Add((s.Id, s.ShipmentCode, null, partner));
            }

            if (cfg.NotifyMissingDocs)
            {
                var missing = new List<string>();
                if (s.ItemCount == 0) missing.Add("Hàng hóa");
                if (!s.ExpectedDate.HasValue) missing.Add("ETA");
                if (s.InvoiceCount == 0) missing.Add("Invoice");
                if (!s.HasBlInvoice && !s.HasBlBooking && !s.HasBlDoc) missing.Add("B/L");
                if (!s.HasCustoms) missing.Add("Tờ khai HQ");
                if (s.RequireCO && !s.HasCoDoc) missing.Add("C/O");

                if (missing.Count > 0)
                    missingDocItems.Add((s.Id, s.ShipmentCode, missing));
            }
        }

        // 1. Upcoming ETA alerts (3 days, 2 days, 1 day...)
        if (upcomingItems.Count > 0)
        {
            if (cfg.GroupDigestMode || upcomingItems.Count > 5)
            {
                var preview = string.Join(", ", upcomingItems.Take(4).Select(x => $"{x.Code} (còn {x.Days} ngày)"));
                var extra = upcomingItems.Count > 4 ? $" và {upcomingItems.Count - 4} lô khác" : "";
                alerts.Add(new FcmAlertCandidate
                {
                    RuleType = "eta_upcoming",
                    Title = $"🚢 {upcomingItems.Count} lô hàng sắp cập cảng",
                    Body = $"{preview}{extra}. Kiểm tra lịch tàu và chuẩn bị chứng từ nhận hàng.",
                    ShipmentId = upcomingItems.Count == 1 ? upcomingItems[0].Id : null,
                    ShipmentCode = upcomingItems.Count == 1 ? upcomingItems[0].Code : null
                });
            }
            else
            {
                foreach (var x in upcomingItems)
                {
                    alerts.Add(new FcmAlertCandidate
                    {
                        RuleType = $"eta_{x.Days}d",
                        Title = $"🚢 Lô {x.Code} còn {x.Days} ngày nữa cập cảng",
                        Body = $"ETA: {x.EtaVn:dd/MM/yyyy} · Đối tác: {x.Partner}. Vui lòng kiểm tra chứng từ và kế hoạch thông quan.",
                        ShipmentId = x.Id,
                        ShipmentCode = x.Code
                    });
                }
            }
        }

        // 2. Arrived today / Arrived status alerts
        if (arrivedItems.Count > 0)
        {
            if (cfg.GroupDigestMode || arrivedItems.Count > 5)
            {
                var codes = string.Join(", ", arrivedItems.Take(5).Select(x => x.Code));
                var extra = arrivedItems.Count > 5 ? $" (+{arrivedItems.Count - 5})" : "";
                alerts.Add(new FcmAlertCandidate
                {
                    RuleType = "eta_arrived",
                    Title = $"⚓ {arrivedItems.Count} lô hàng đã cập cảng",
                    Body = $"Các lô: {codes}{extra}. Tiến hành thủ tục hải quan và nhận hàng.",
                    ShipmentId = arrivedItems.Count == 1 ? arrivedItems[0].Id : null,
                    ShipmentCode = arrivedItems.Count == 1 ? arrivedItems[0].Code : null
                });
            }
            else
            {
                foreach (var x in arrivedItems)
                {
                    var etaTxt = x.EtaVn.HasValue ? $" ({x.EtaVn.Value:dd/MM/yyyy})" : "";
                    alerts.Add(new FcmAlertCandidate
                    {
                        RuleType = "eta_arrived",
                        Title = $"⚓ Lô {x.Code} đã cập cảng{etaTxt}",
                        Body = $"Đối tác: {x.Partner}. Kiểm tra lệnh giao hàng (D/O), tờ khai hải quan và lịch kéo container.",
                        ShipmentId = x.Id,
                        ShipmentCode = x.Code
                    });
                }
            }
        }

        // 3. Overdue ETA alerts
        if (overdueItems.Count > 0)
        {
            if (cfg.GroupDigestMode || overdueItems.Count > 4)
            {
                var preview = string.Join(", ", overdueItems.Take(4).Select(x => $"{x.Code} (quá {x.OverdueDays} ngày)"));
                var extra = overdueItems.Count > 4 ? $" và {overdueItems.Count - 4} lô khác" : "";
                alerts.Add(new FcmAlertCandidate
                {
                    RuleType = "eta_overdue",
                    Title = $"⚠️ {overdueItems.Count} lô hàng quá hạn ETA chưa hoàn thành",
                    Body = $"{preview}{extra}. Vui lòng cập nhật tiến độ hoặc chốt sổ.",
                    ShipmentId = overdueItems.Count == 1 ? overdueItems[0].Id : null,
                    ShipmentCode = overdueItems.Count == 1 ? overdueItems[0].Code : null
                });
            }
            else
            {
                foreach (var x in overdueItems)
                {
                    alerts.Add(new FcmAlertCandidate
                    {
                        RuleType = "eta_overdue",
                        Title = $"⚠️ Lô {x.Code} đã quá ETA {x.OverdueDays} ngày",
                        Body = $"ETA gốc: {x.EtaVn:dd/MM/yyyy} · Đối tác: {x.Partner}. Lô hàng vẫn chưa hoàn thành, vui lòng kiểm tra.",
                        ShipmentId = x.Id,
                        ShipmentCode = x.Code
                    });
                }
            }
        }

        // 4. Missing documents alerts (always concise digest if > 3 to avoid notification flood)
        if (missingDocItems.Count > 0)
        {
            if (cfg.GroupDigestMode || missingDocItems.Count > 3)
            {
                var preview = string.Join("; ", missingDocItems.Take(3).Select(x => $"{x.Code} (thiếu {string.Join(", ", x.Missing)})"));
                var extra = missingDocItems.Count > 3 ? $" và {missingDocItems.Count - 3} lô khác" : "";
                alerts.Add(new FcmAlertCandidate
                {
                    RuleType = "missing_docs",
                    Title = $"📄 {missingDocItems.Count} lô hàng còn thiếu chứng từ",
                    Body = $"{preview}{extra}.",
                    ShipmentId = missingDocItems.Count == 1 ? missingDocItems[0].Id : null,
                    ShipmentCode = missingDocItems.Count == 1 ? missingDocItems[0].Code : null
                });
            }
            else
            {
                foreach (var x in missingDocItems)
                {
                    alerts.Add(new FcmAlertCandidate
                    {
                        RuleType = "missing_docs",
                        Title = $"📄 Lô {x.Code} còn thiếu {x.Missing.Count} chứng từ",
                        Body = $"Chưa có: {string.Join(", ", x.Missing)}. Vui lòng bổ sung hồ sơ lô hàng.",
                        ShipmentId = x.Id,
                        ShipmentCode = x.Code
                    });
                }
            }
        }

        // 5. Incomplete shipments summary reminder (single concise summary)
        if (cfg.NotifyIncompleteShipment && openShipments.Count > 0)
        {
            var codes = string.Join(", ", openShipments.Take(5).Select(s => s.ShipmentCode));
            var extra = openShipments.Count > 5 ? $" và {openShipments.Count - 5} lô khác" : "";
            alerts.Add(new FcmAlertCandidate
            {
                RuleType = "incomplete_shipment",
                Title = $"📋 Bạn có {openShipments.Count} lô hàng chưa hoàn thành",
                Body = $"Các lô đang xử lý: {codes}{extra}. Mở IMEX N để theo dõi tiến độ và chốt sổ.",
                ShipmentId = openShipments.Count == 1 ? openShipments[0].Id : null,
                ShipmentCode = openShipments.Count == 1 ? openShipments[0].ShipmentCode : null
            });
        }

        // 6. Latest Timeline Note Milestone Date Reminders (dd/MM/yyyy or dd-MM-yyyy strictly > created date)
        if (openShipments.Count > 0)
        {
            var openById = openShipments.ToDictionary(s => s.Id);
            var conn = (NpgsqlConnection)db.Database.GetDbConnection();
            if (conn.State != System.Data.ConnectionState.Open) await conn.OpenAsync(ct);

            await using var msCmd = conn.CreateCommand();
            msCmd.CommandText = @"
                SELECT DISTINCT ON (shipment_id) shipment_id, text, milestone_date
                FROM shipment_timeline_notes
                ORDER BY shipment_id, created_at DESC;";
            await using var r = await msCmd.ExecuteReaderAsync(ct);
            while (await r.ReadAsync(ct))
            {
                if (r.IsDBNull(2)) continue;
                var sid = r.GetGuid(0);
                if (!openById.TryGetValue(sid, out var shp)) continue;

                var noteText = r.GetString(1);
                var milestoneVn = r.GetDateTime(2).Date;
                var diffDays = (int)(milestoneVn - todayVn).TotalDays;

                if (diffDays > 0 && (etaDaysSet.Contains(diffDays) || diffDays == 2 || diffDays == 3))
                {
                    alerts.Add(new FcmAlertCandidate
                    {
                        RuleType = $"milestone_{diffDays}d",
                        Title = $"📌 Lô {shp.ShipmentCode} còn {diffDays} ngày đến mốc tiến độ ({milestoneVn:dd/MM/yyyy})",
                        Body = $"{noteText}",
                        ShipmentId = shp.Id,
                        ShipmentCode = shp.ShipmentCode
                    });
                }
                else if (diffDays == 0)
                {
                    alerts.Add(new FcmAlertCandidate
                    {
                        RuleType = "milestone_today",
                        Title = $"📌 Lô {shp.ShipmentCode} đến hạn hôm nay ({milestoneVn:dd/MM/yyyy})",
                        Body = $"{noteText}",
                        ShipmentId = shp.Id,
                        ShipmentCode = shp.ShipmentCode
                    });
                }
                else if (diffDays < 0)
                {
                    alerts.Add(new FcmAlertCandidate
                    {
                        RuleType = "milestone_overdue",
                        Title = $"⚠️ Lô {shp.ShipmentCode} quá hạn mốc tiến độ {Math.Abs(diffDays)} ngày ({milestoneVn:dd/MM/yyyy})",
                        Body = $"{noteText} — Vui lòng cập nhật ghi chú tiến độ mới hoặc hoàn thành lô hàng.",
                        ShipmentId = shp.Id,
                        ShipmentCode = shp.ShipmentCode
                    });
                }
            }
        }

        return alerts;
    }

    public static async Task<FcmPushConfig> LoadConfigAsync(AppDbContext db, CancellationToken ct = default)
    {
        var conn = (NpgsqlConnection)db.Database.GetDbConnection();
        if (conn.State != System.Data.ConnectionState.Open) await conn.OpenAsync(ct);

        await using var cmd = conn.CreateCommand();
        cmd.CommandText = "SELECT value::text FROM admin_platform_config WHERE key = 'fcm_push_config';";
        var raw = await cmd.ExecuteScalarAsync(ct) as string;
        if (string.IsNullOrWhiteSpace(raw)) return new FcmPushConfig();

        try
        {
            var cfg = JsonSerializer.Deserialize<FcmPushConfig>(raw, JsonOpts) ?? new FcmPushConfig();
            cfg.ScheduleTimes = NormalizeScheduleTimes(cfg.ScheduleTimes);
            cfg.EtaDaysBefore = NormalizeEtaDays(cfg.EtaDaysBefore);
            cfg.TargetRoles = NormalizeRoles(cfg.TargetRoles);
            return cfg;
        }
        catch
        {
            return new FcmPushConfig();
        }
    }

    public static async Task SaveConfigAsync(AppDbContext db, FcmPushConfig cfg, string updatedBy, CancellationToken ct = default)
    {
        cfg.ScheduleTimes = NormalizeScheduleTimes(cfg.ScheduleTimes);
        cfg.EtaDaysBefore = NormalizeEtaDays(cfg.EtaDaysBefore);
        cfg.TargetRoles = NormalizeRoles(cfg.TargetRoles);

        var conn = (NpgsqlConnection)db.Database.GetDbConnection();
        if (conn.State != System.Data.ConnectionState.Open) await conn.OpenAsync(ct);

        var json = JsonSerializer.Serialize(cfg, JsonOpts);
        await using var cmd = conn.CreateCommand();
        cmd.CommandText = @"
            INSERT INTO admin_platform_config (key, value, updated_at, updated_by)
            VALUES ('fcm_push_config', @val::jsonb, NOW(), @by)
            ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW(), updated_by = EXCLUDED.updated_by;";
        cmd.Parameters.AddWithValue("val", json);
        cmd.Parameters.AddWithValue("by", updatedBy);
        await cmd.ExecuteNonQueryAsync(ct);
    }

    private static async Task<bool> HasSlotAlreadyRunAsync(AppDbContext db, string slotKeyPrefix, CancellationToken ct)
    {
        var conn = (NpgsqlConnection)db.Database.GetDbConnection();
        if (conn.State != System.Data.ConnectionState.Open) await conn.OpenAsync(ct);

        await using var cmd = conn.CreateCommand();
        cmd.CommandText = "SELECT 1 FROM fcm_push_logs WHERE slot_key LIKE @prefix LIMIT 1;";
        cmd.Parameters.AddWithValue("prefix", slotKeyPrefix + "|%");
        var exists = await cmd.ExecuteScalarAsync(ct);
        return exists != null && exists != DBNull.Value;
    }

    public static List<string> NormalizeScheduleTimes(IEnumerable<string>? rawTimes)
    {
        var result = new SortedSet<string>(StringComparer.Ordinal);
        if (rawTimes != null)
        {
            foreach (var raw in rawTimes)
            {
                if (string.IsNullOrWhiteSpace(raw)) continue;
                var parts = raw.Trim().Split(':');
                if (parts.Length == 2 &&
                    int.TryParse(parts[0], out var h) &&
                    int.TryParse(parts[1], out var m) &&
                    h >= 0 && h <= 23 && m >= 0 && m <= 59)
                {
                    result.Add($"{h:D2}:{m:D2}");
                }
            }
        }
        return result.Take(8).ToList();
    }

    public static List<int> NormalizeEtaDays(IEnumerable<int>? rawDays)
    {
        if (rawDays == null) return new List<int> { 3, 2, 1 };
        return rawDays.Where(d => d >= 1 && d <= 30).Distinct().OrderByDescending(d => d).ToList();
    }

    public static List<string> NormalizeRoles(IEnumerable<string>? rawRoles)
    {
        var allowed = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
            { "ALL", "Admin", "ImportExport", "Accountant", "Staff", "Worker" };
        var list = (rawRoles ?? Array.Empty<string>())
            .Select(r => (r ?? string.Empty).Trim())
            .Where(r => allowed.Contains(r))
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .ToList();
        if (list.Count == 0 || list.Any(r => string.Equals(r, "ALL", StringComparison.OrdinalIgnoreCase)))
            return new List<string> { "ALL" };
        return list;
    }

    private static bool IsWithinDispatchWindow(DateTime nowVn, string hhmm, int windowMinutes)
    {
        var parts = hhmm.Split(':');
        if (parts.Length != 2 || !int.TryParse(parts[0], out var h) || !int.TryParse(parts[1], out var m))
            return false;

        var slotTime = new DateTime(nowVn.Year, nowVn.Month, nowVn.Day, h, m, 0);
        var diffMin = (nowVn - slotTime).TotalMinutes;
        return diffMin >= 0 && diffMin < windowMinutes;
    }

    private static TimeZoneInfo GetVietnamTimeZone()
    {
        foreach (var id in new[] { "Asia/Ho_Chi_Minh", "SE Asia Standard Time" })
        {
            try { return TimeZoneInfo.FindSystemTimeZoneById(id); }
            catch { }
        }
        return TimeZoneInfo.CreateCustomTimeZone("VN", TimeSpan.FromHours(7), "VN", "VN");
    }
}
