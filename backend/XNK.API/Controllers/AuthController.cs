using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using System.Security.Claims;
using XNK.Core.DTOs;
using XNK.Core.Interfaces;

namespace XNK.API.Controllers;

[ApiController]
[Route("api/[controller]")]
public class AuthController : ControllerBase
{
    private readonly IAuthService _authService;

    public AuthController(IAuthService authService)
    {
        _authService = authService;
    }

    private string GetClientIp()
    {
        if (HttpContext.Items.TryGetValue("XnkResolvedPublicIp", out var resolved) && resolved is string s && !string.IsNullOrWhiteSpace(s))
            return s;
        var ip = HttpContext.Connection.RemoteIpAddress?.ToString();
        return ip == "::1" ? "127.0.0.1" : (ip ?? "127.0.0.1");
    }

    [AllowAnonymous]
    [HttpGet("legal-info")]
    public async Task<IActionResult> GetLegalInfo()
    {
        var info = await _authService.GetLegalControllerInfoAsync();
        return Ok(ApiResponse<LegalControllerInfoDto>.Ok(info));
    }

    [AllowAnonymous]
    [EnableRateLimiting("LoginStrict")]
    [HttpPost("login")]
    public async Task<IActionResult> Login([FromBody] LoginDto dto)
    {
        Response.Headers.CacheControl = "no-store";
        try
        {
            var ua = Request.Headers.UserAgent.ToString();
            var result = await _authService.LoginAsync(dto, GetClientIp(), ua);
            return Ok(ApiResponse<AuthResponseDto>.Ok(result, "Đăng nhập thành công"));
        }
        catch (InvalidOperationException ex)
        {
            return BadRequest(ApiResponse<object>.Error(ex.Message));
        }
        catch (UnauthorizedAccessException ex)
        {
            return Unauthorized(ApiResponse<object>.Error(ex.Message));
        }
    }

    [AllowAnonymous]
    [EnableRateLimiting("LoginStrict")]
    [HttpPost("register")]
    public async Task<IActionResult> Register([FromBody] RegisterDto dto)
    {
        Response.Headers.CacheControl = "no-store";
        try
        {
            var result = await _authService.RegisterAsync(dto);
            return Ok(ApiResponse<AuthResponseDto>.Ok(result, "Đăng ký thành công"));
        }
        catch (InvalidOperationException ex)
        {
            return BadRequest(ApiResponse<object>.Error(ex.Message));
        }
    }

    [AllowAnonymous]
    [EnableRateLimiting("LoginStrict")]
    [HttpPost("refresh-token")]
    public async Task<IActionResult> RefreshToken([FromBody] RefreshTokenDto dto)
    {
        Response.Headers.CacheControl = "no-store";
        try
        {
            var result = await _authService.RefreshTokenAsync(dto.RefreshToken);
            return Ok(ApiResponse<AuthResponseDto>.Ok(result));
        }
        catch (UnauthorizedAccessException ex)
        {
            return Unauthorized(ApiResponse<object>.Error(ex.Message));
        }
    }

    [Authorize]
    [HttpPost("logout")]
    public async Task<IActionResult> Logout()
    {
        var userId = User.FindFirstValue(ClaimTypes.NameIdentifier);
        if (userId != null)
            await _authService.RevokeTokenAsync(userId);
        return Ok(ApiResponse<object>.Ok(null!, "Đăng xuất thành công"));
    }

    [Authorize]
    [HttpGet("me")]
    public async Task<IActionResult> GetCurrentUser()
    {
        var idStr = User.FindFirstValue(ClaimTypes.NameIdentifier);
        if (!Guid.TryParse(idStr, out var userId))
            return Unauthorized(ApiResponse<object>.Error("Token không hợp lệ."));
        try
        {
            var user = await _authService.GetProfileAsync(userId);
            return Ok(ApiResponse<UserDto>.Ok(user));
        }
        catch (KeyNotFoundException ex)
        {
            return NotFound(ApiResponse<object>.Error(ex.Message));
        }
    }

    [Authorize]
    [HttpPut("profile")]
    public async Task<IActionResult> UpdateProfile([FromBody] UpdateProfileDto dto)
    {
        var idStr = User.FindFirstValue(ClaimTypes.NameIdentifier);
        if (!Guid.TryParse(idStr, out var userId))
            return Unauthorized(ApiResponse<object>.Error("Token không hợp lệ."));
        try
        {
            var updated = await _authService.UpdateProfileAsync(userId, dto);
            return Ok(ApiResponse<UserDto>.Ok(updated, "Cập nhật hồ sơ cá nhân thành công"));
        }
        catch (InvalidOperationException ex)
        {
            return BadRequest(ApiResponse<object>.Error(ex.Message));
        }
    }

    [Authorize]
    [HttpPost("change-password")]
    public async Task<IActionResult> ChangePassword([FromBody] ChangePasswordDto dto)
    {
        var idStr = User.FindFirstValue(ClaimTypes.NameIdentifier);
        if (!Guid.TryParse(idStr, out var userId))
            return Unauthorized(ApiResponse<object>.Error("Token không hợp lệ."));
        try
        {
            await _authService.ChangePasswordAsync(userId, dto);
            return Ok(ApiResponse<object>.Ok(null!, "Đổi mật khẩu thành công"));
        }
        catch (InvalidOperationException ex)
        {
            return BadRequest(ApiResponse<object>.Error(ex.Message));
        }
    }

    [Authorize]
    [HttpGet("my-privacy-data")]
    public async Task<IActionResult> GetMyPrivacyData()
    {
        var idStr = User.FindFirstValue(ClaimTypes.NameIdentifier);
        if (!Guid.TryParse(idStr, out var userId))
            return Unauthorized(ApiResponse<object>.Error("Token không hợp lệ."));
        try
        {
            var data = await _authService.GetMyPrivacyDataAsync(userId);
            return Ok(ApiResponse<MyPrivacyDataDto>.Ok(data));
        }
        catch (KeyNotFoundException ex)
        {
            return NotFound(ApiResponse<object>.Error(ex.Message));
        }
    }

    [Authorize]
    [HttpPost("privacy-request")]
    public async Task<IActionResult> SubmitPrivacyRequest([FromBody] PrivacyRequestDto dto)
    {
        var idStr = User.FindFirstValue(ClaimTypes.NameIdentifier);
        if (!Guid.TryParse(idStr, out var userId))
            return Unauthorized(ApiResponse<object>.Error("Token không hợp lệ."));
        try
        {
            var receipt = await _authService.SubmitPrivacyRequestAsync(userId, dto, GetClientIp());
            return Ok(ApiResponse<PrivacyRequestReceiptDto>.Ok(receipt, receipt.Message));
        }
        catch (InvalidOperationException ex)
        {
            return BadRequest(ApiResponse<object>.Error(ex.Message));
        }
        catch (KeyNotFoundException ex)
        {
            return NotFound(ApiResponse<object>.Error(ex.Message));
        }
    }
}
