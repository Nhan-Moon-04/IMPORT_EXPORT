using System.Collections.Concurrent;
using System.Security.Cryptography;
using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using XNK.Core.DTOs;

namespace XNK.API.Controllers;

/// <summary>
/// Quản lý phân phối bản cập nhật APK Android (OTA) từ thư mục /opt/imex-n/apk trên VPS.
/// Tự động giới hạn tối đa 3 file .apk mới nhất để bảo vệ dung lượng ổ đĩa VPS.
/// </summary>
[ApiController]
[Route("api/app/android")]
public class AppUpdateController : ControllerBase
{
    public const int MaxStoredApks = 3;

    private static readonly object PruneLock = new();
    private static readonly ConcurrentDictionary<string, string> Sha256Cache = new(StringComparer.OrdinalIgnoreCase);

    // Khớp các định dạng đặt tên phổ biến: imexn-v1.0.2-b3.apk, imexn_1.0.2+3.apk, app-v1.2.0.apk
    private static readonly Regex FileNameVersionRegex = new(
        @"(?:^|[-_])v?(?<ver>\d+\.\d+\.\d+)(?:(?:[-_+]?b(?:uild)?|[-_+])(?<build>\d+))?",
        RegexOptions.Compiled | RegexOptions.IgnoreCase);

    private static readonly JsonSerializerOptions JsonOpts = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        PropertyNameCaseInsensitive = true,
        WriteIndented = true
    };

    private readonly IWebHostEnvironment _env;
    private readonly ILogger<AppUpdateController> _logger;

    public AppUpdateController(IWebHostEnvironment env, ILogger<AppUpdateController> logger)
    {
        _env = env;
        _logger = logger;
    }

    private string ApkDir
    {
        get
        {
            var dir = Path.Combine(_env.ContentRootPath, "apk");
            if (!Directory.Exists(dir)) Directory.CreateDirectory(dir);
            return dir;
        }
    }

    private string ManifestPath => Path.Combine(ApkDir, "releases.json");

    /// <summary>
    /// Kiểm tra phiên bản APK mới nhất và danh sách tối đa 3 bản lưu trên VPS.
    /// Tự động dọn các file .apk cũ vượt quá giới hạn 3 bản.
    /// </summary>
    [AllowAnonymous]
    [HttpGet("latest")]
    public IActionResult GetLatestRelease()
    {
        var releases = SyncAndPruneReleases();
        var latest = releases.FirstOrDefault();

        return Ok(ApiResponse<object>.Ok(new
        {
            hasRelease = latest != null,
            maxStored = MaxStoredApks,
            storedCount = releases.Count,
            latest,
            releases
        }));
    }

    /// <summary>
    /// Tải trực tiếp file APK phiên bản mới nhất (hỗ trợ HTTP Range cho tải ổn định trên di động).
    /// </summary>
    [AllowAnonymous]
    [HttpGet("download/latest")]
    public IActionResult DownloadLatestApk()
    {
        var latest = SyncAndPruneReleases().FirstOrDefault();
        if (latest == null)
            return NotFound(ApiResponse<object>.Error("Chưa có file APK nào được phát hành trên máy chủ."));

        return StreamApkFile(latest.FileName);
    }

    /// <summary>
    /// Tải một file APK cụ thể theo tên (chặn path traversal tuyệt đối).
    /// </summary>
    [AllowAnonymous]
    [HttpGet("download/{fileName}")]
    public IActionResult DownloadApk(string fileName)
    {
        return StreamApkFile(fileName);
    }

    private IActionResult StreamApkFile(string rawFileName)
    {
        var safeName = Path.GetFileName((rawFileName ?? string.Empty).Trim());
        if (string.IsNullOrWhiteSpace(safeName) ||
            !safeName.EndsWith(".apk", StringComparison.OrdinalIgnoreCase) ||
            safeName.Contains("..") ||
            safeName.IndexOfAny(new[] { '/', '\\' }) >= 0)
        {
            return BadRequest(ApiResponse<object>.Error("Tên tệp APK không hợp lệ."));
        }

        var rootFull = Path.GetFullPath(ApkDir).TrimEnd(Path.DirectorySeparatorChar) + Path.DirectorySeparatorChar;
        var targetFull = Path.GetFullPath(Path.Combine(ApkDir, safeName));
        if (!targetFull.StartsWith(rootFull, StringComparison.OrdinalIgnoreCase) || !System.IO.File.Exists(targetFull))
            return NotFound(ApiResponse<object>.Error("Không tìm thấy tệp APK trên máy chủ."));

        Response.Headers["Cache-Control"] = "no-store";
        return PhysicalFile(targetFull, "application/vnd.android.package-archive", safeName, enableRangeProcessing: true);
    }

    private List<ApkReleaseDto> SyncAndPruneReleases()
    {
        lock (PruneLock)
        {
            var dir = ApkDir;
            var manifestMap = LoadManifestMap();

            var apkFiles = Directory.GetFiles(dir, "*.apk", SearchOption.TopDirectoryOnly)
                .Select(p => new FileInfo(p))
                .Where(fi => fi.Exists && fi.Length > 0)
                .ToList();

            var items = new List<(ApkReleaseDto Dto, FileInfo File)>();
            foreach (var fi in apkFiles)
            {
                manifestMap.TryGetValue(fi.Name, out var meta);
                var (parsedVer, parsedBuild) = ParseVersionFromFileName(fi.Name);

                var versionName = !string.IsNullOrWhiteSpace(meta?.VersionName) ? meta!.VersionName!.Trim() : parsedVer;
                var versionCode = meta?.VersionCode > 0 ? meta.VersionCode : parsedBuild;
                var publishedAt = meta?.PublishedAtUtc ?? fi.LastWriteTimeUtc;
                var sha256 = !string.IsNullOrWhiteSpace(meta?.Sha256) && meta.FileSizeBytes == fi.Length
                    ? meta.Sha256!
                    : ComputeCachedSha256(fi);

                items.Add((new ApkReleaseDto
                {
                    VersionName = versionName,
                    VersionCode = versionCode,
                    FileName = fi.Name,
                    FileSizeBytes = fi.Length,
                    Sha256 = sha256,
                    ReleaseNotes = meta?.ReleaseNotes ?? string.Empty,
                    PublishedAtUtc = DateTime.SpecifyKind(publishedAt, DateTimeKind.Utc),
                    DownloadUrl = $"/api/app/android/download/{Uri.EscapeDataString(fi.Name)}"
                }, fi));
            }

            // Sắp xếp mới nhất lên đầu: versionCode desc -> semver desc -> thời gian ghi file desc
            var ordered = items
                .OrderByDescending(x => x.Dto.VersionCode)
                .ThenByDescending(x => ParseSemVerKey(x.Dto.VersionName))
                .ThenByDescending(x => x.File.LastWriteTimeUtc)
                .ToList();

            // Giới hạn nghiêm ngặt tối đa 3 file .apk trên VPS
            var pruned = false;
            if (ordered.Count > MaxStoredApks)
            {
                foreach (var old in ordered.Skip(MaxStoredApks))
                {
                    try
                    {
                        old.File.Delete();
                        pruned = true;
                        _logger.LogInformation("Pruned old APK release {FileName} to enforce max {Max} releases", old.File.Name, MaxStoredApks);
                    }
                    catch (Exception ex)
                    {
                        _logger.LogWarning(ex, "Could not prune old APK {FileName}", old.File.Name);
                    }
                }
                ordered = ordered.Take(MaxStoredApks).ToList();
            }

            var keptDtos = ordered.Select(x => x.Dto).ToList();

            // Đồng bộ lại releases.json nếu có file bị dọn hoặc file thả tay chưa có trong manifest
            var manifestChanged = pruned ||
                                  manifestMap.Count != keptDtos.Count ||
                                  keptDtos.Any(d => !manifestMap.ContainsKey(d.FileName));
            if (manifestChanged)
            {
                SaveManifestSafe(keptDtos);
            }

            return keptDtos;
        }
    }

    private Dictionary<string, ApkReleaseRecord> LoadManifestMap()
    {
        var map = new Dictionary<string, ApkReleaseRecord>(StringComparer.OrdinalIgnoreCase);
        if (!System.IO.File.Exists(ManifestPath)) return map;
        try
        {
            var json = System.IO.File.ReadAllText(ManifestPath);
            var list = JsonSerializer.Deserialize<List<ApkReleaseRecord>>(json, JsonOpts);
            if (list == null) return map;
            foreach (var r in list)
            {
                var name = Path.GetFileName((r.FileName ?? string.Empty).Trim());
                if (!string.IsNullOrWhiteSpace(name))
                    map[name] = r;
            }
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Failed reading APK releases.json; rebuilding from disk.");
        }
        return map;
    }

    private void SaveManifestSafe(List<ApkReleaseDto> kept)
    {
        try
        {
            var records = kept.Select(d => new ApkReleaseRecord
            {
                VersionName = d.VersionName,
                VersionCode = d.VersionCode,
                FileName = d.FileName,
                FileSizeBytes = d.FileSizeBytes,
                Sha256 = d.Sha256,
                ReleaseNotes = d.ReleaseNotes,
                PublishedAtUtc = d.PublishedAtUtc
            }).ToList();

            var tmp = ManifestPath + ".tmp";
            System.IO.File.WriteAllText(tmp, JsonSerializer.Serialize(records, JsonOpts));
            System.IO.File.Move(tmp, ManifestPath, overwrite: true);
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Could not update APK releases.json");
        }
    }

    private static string ComputeCachedSha256(FileInfo fi)
    {
        var key = $"{fi.Name}:{fi.Length}:{fi.LastWriteTimeUtc.Ticks}";
        return Sha256Cache.GetOrAdd(key, _ =>
        {
            using var stream = System.IO.File.OpenRead(fi.FullName);
            var hash = SHA256.HashData(stream);
            return Convert.ToHexString(hash).ToLowerInvariant();
        });
    }

    private static (string VersionName, int VersionCode) ParseVersionFromFileName(string fileName)
    {
        var stem = Path.GetFileNameWithoutExtension(fileName);
        var match = FileNameVersionRegex.Match(stem);
        if (match.Success)
        {
            var ver = match.Groups["ver"].Value;
            var build = match.Groups["build"].Success && int.TryParse(match.Groups["build"].Value, out var b)
                ? b
                : 0;
            return (ver, build);
        }
        return ("1.0.0", 0);
    }

    private static (int Major, int Minor, int Patch) ParseSemVerKey(string? versionName)
    {
        if (string.IsNullOrWhiteSpace(versionName)) return (0, 0, 0);
        var parts = versionName.Trim().TrimStart('v', 'V').Split('.');
        int P(int idx) => idx < parts.Length && int.TryParse(parts[idx], out var v) ? v : 0;
        return (P(0), P(1), P(2));
    }

    private sealed class ApkReleaseRecord
    {
        public string? VersionName { get; set; }
        public int VersionCode { get; set; }
        public string? FileName { get; set; }
        public long FileSizeBytes { get; set; }
        public string? Sha256 { get; set; }
        public string? ReleaseNotes { get; set; }
        public DateTime? PublishedAtUtc { get; set; }
    }

    public sealed class ApkReleaseDto
    {
        public string VersionName { get; set; } = "1.0.0";
        public int VersionCode { get; set; }
        public string FileName { get; set; } = string.Empty;
        public long FileSizeBytes { get; set; }
        public string Sha256 { get; set; } = string.Empty;
        public string ReleaseNotes { get; set; } = string.Empty;
        public DateTime PublishedAtUtc { get; set; }
        public string DownloadUrl { get; set; } = string.Empty;
    }
}
