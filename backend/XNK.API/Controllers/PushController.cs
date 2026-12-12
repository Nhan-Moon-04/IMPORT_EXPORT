using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using XNK.Core.DTOs;
using XNK.Infrastructure.Data;

namespace XNK.API.Controllers;

[ApiController]
[Route("api/push")]
[Authorize]
public class PushController : ControllerBase
{
    private readonly AppDbContext _db;

    public PushController(AppDbContext db)
    {
        _db = db;
    }

    [HttpPost("register")]
    public async Task<IActionResult> RegisterDevice([FromBody] RegisterPushTokenDto dto, CancellationToken ct)
    {
        var token = (dto?.Token ?? string.Empty).Trim();
        if (token.Length < 20 || token.Length > 512)
            return BadRequest(ApiResponse<object>.Error("FCM token không hợp lệ."));

        var userIdStr = User.FindFirstValue(ClaimTypes.NameIdentifier);
        if (!Guid.TryParse(userIdStr, out var userId))
            return Unauthorized(ApiResponse<object>.Error("Không xác định được tài khoản."));

        var roleName = User.FindFirstValue(ClaimTypes.Role) ?? "Staff";
        var platform = string.IsNullOrWhiteSpace(dto?.Platform) ? "android" : dto!.Platform.Trim().ToLowerInvariant();
        if (platform.Length > 20) platform = platform[..20];
        var deviceName = string.IsNullOrWhiteSpace(dto?.DeviceName) ? null : dto!.DeviceName.Trim();
        if (deviceName != null && deviceName.Length > 120) deviceName = deviceName[..120];
        var appVersion = string.IsNullOrWhiteSpace(dto?.AppVersion) ? null : dto!.AppVersion.Trim();
        if (appVersion != null && appVersion.Length > 30) appVersion = appVersion[..30];

        var conn = (NpgsqlConnection)_db.Database.GetDbConnection();
        if (conn.State != System.Data.ConnectionState.Open) await conn.OpenAsync(ct);

        await using var cmd = conn.CreateCommand();
        cmd.CommandText = @"
            INSERT INTO fcm_device_tokens
                (id, user_id, role_name, fcm_token, platform, device_name, app_version, is_active, created_at, updated_at, last_seen_at)
            VALUES
                (@id, @uid, @role, @tok, @plat, @dev, @ver, true, NOW(), NOW(), NOW())
            ON CONFLICT (fcm_token) DO UPDATE SET
                user_id = EXCLUDED.user_id,
                role_name = EXCLUDED.role_name,
                platform = EXCLUDED.platform,
                device_name = COALESCE(EXCLUDED.device_name, fcm_device_tokens.device_name),
                app_version = COALESCE(EXCLUDED.app_version, fcm_device_tokens.app_version),
                is_active = true,
                updated_at = NOW(),
                last_seen_at = NOW();";
        cmd.Parameters.AddWithValue("id", Guid.NewGuid());
        cmd.Parameters.AddWithValue("uid", userId);
        cmd.Parameters.AddWithValue("role", roleName);
        cmd.Parameters.AddWithValue("tok", token);
        cmd.Parameters.AddWithValue("plat", platform);
        cmd.Parameters.AddWithValue("dev", (object?)deviceName ?? DBNull.Value);
        cmd.Parameters.AddWithValue("ver", (object?)appVersion ?? DBNull.Value);
        await cmd.ExecuteNonQueryAsync(ct);

        return Ok(ApiResponse<object>.Ok(new { registered = true }, "Đã đăng ký thiết bị nhận thông báo FCM."));
    }

    [HttpPost("unregister")]
    public async Task<IActionResult> UnregisterDevice([FromBody] UnregisterPushTokenDto dto, CancellationToken ct)
    {
        var token = (dto?.Token ?? string.Empty).Trim();
        if (string.IsNullOrWhiteSpace(token))
            return Ok(ApiResponse<object>.Ok(new { unregistered = true }));

        var conn = (NpgsqlConnection)_db.Database.GetDbConnection();
        if (conn.State != System.Data.ConnectionState.Open) await conn.OpenAsync(ct);

        await using var cmd = conn.CreateCommand();
        cmd.CommandText = @"
            UPDATE fcm_device_tokens
            SET is_active = false, updated_at = NOW()
            WHERE fcm_token = @tok;";
        cmd.Parameters.AddWithValue("tok", token);
        await cmd.ExecuteNonQueryAsync(ct);

        return Ok(ApiResponse<object>.Ok(new { unregistered = true }));
    }
}

public class RegisterPushTokenDto
{
    public string Token { get; set; } = string.Empty;
    public string? Platform { get; set; } = "android";
    public string? DeviceName { get; set; }
    public string? AppVersion { get; set; }
}

public class UnregisterPushTokenDto
{
    public string Token { get; set; } = string.Empty;
}
