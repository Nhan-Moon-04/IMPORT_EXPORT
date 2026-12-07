using Microsoft.AspNetCore.StaticFiles;
using XNK.Core.Interfaces;
using XNK.Core.Security;

namespace XNK.Infrastructure.Services;

/// <summary>
/// Unified file storage service:
/// - Uploads new files to Cloudflare R2 (enforcing the 9 GB safe quota) and returns an AES-256-GCM
///   encrypted storage reference (`r2enc:...`) to persist in PostgreSQL.
/// - Seamlessly reads/deletes both Cloudflare R2 (`r2enc:...`) and legacy local disk paths.
/// </summary>
public class FileService : IFileService
{
    private readonly string _uploadRoot;
    private readonly string _uploadRootFull;
    private readonly ICloudStorageService? _cloud;

    public FileService(string uploadRoot, ICloudStorageService? cloud = null)
    {
        _uploadRoot = uploadRoot;
        _cloud = cloud;
        if (!Directory.Exists(_uploadRoot))
            Directory.CreateDirectory(_uploadRoot);
        _uploadRootFull = Path.GetFullPath(_uploadRoot)
            .TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar)
            + Path.DirectorySeparatorChar;
    }

    private string ResolveSafePath(string relativePath)
    {
        if (string.IsNullOrWhiteSpace(relativePath))
            throw new UnauthorizedAccessException("Đường dẫn tệp không hợp lệ.");

        var normalized = relativePath.Replace("/", Path.DirectorySeparatorChar.ToString())
            .TrimStart(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar);
        var fullPath = Path.GetFullPath(Path.Combine(_uploadRootFull, normalized));

        if (!fullPath.StartsWith(_uploadRootFull, StringComparison.OrdinalIgnoreCase))
            throw new UnauthorizedAccessException("Đường dẫn tệp vượt ngoài thư mục lưu trữ được phép.");

        return fullPath;
    }

    public async Task<string> SaveFileAsync(Stream fileStream, string fileName, string category)
    {
        var rawSegments = (category ?? "Other").Split(new[] { '/', '\\' }, StringSplitOptions.RemoveEmptyEntries);
        var safeSegments = rawSegments
            .Select(seg => FileUploadValidator.SanitizeFileName(seg, string.Empty))
            .Where(seg => !string.IsNullOrWhiteSpace(seg) && seg != "." && seg != "..")
            .ToArray();
        if (safeSegments.Length == 0) safeSegments = new[] { "Other" };

        var safeFileName = FileUploadValidator.SanitizeFileName(fileName);
        // Keep objectKey ASCII-compact so AES-256-GCM encrypted ref (`r2enc:...`) always fits varchar(500)
        var ext = Path.GetExtension(safeFileName);
        var stem = Path.GetFileNameWithoutExtension(safeFileName);
        var asciiStem = new string(stem.Select(c => (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c is '-' or '_' ? c : '_').ToArray()).Trim('_');
        if (string.IsNullOrWhiteSpace(asciiStem)) asciiStem = "file";
        if (asciiStem.Length > 60) asciiStem = asciiStem[..60];
        var compactExt = ext.Length > 15 ? ext[..15] : ext;
        var uniqueName = $"{Guid.NewGuid():N}_{asciiStem}{compactExt}";

        // Primary: Cloudflare R2 with AES-256-GCM encrypted reference returned for DB storage
        if (_cloud != null && _cloud.IsConfigured)
        {
            var catPrefix = string.Join("/", safeSegments);
            var monthBucket = DateTime.UtcNow.ToString("yyyyMM");
            var objectKey = $"documents/{catPrefix}/{monthBucket}/{uniqueName}";
            var contentType = GetContentType(safeFileName);
            return await _cloud.UploadAsync(fileStream, objectKey, contentType);
        }

        // Local fallback when R2 is not configured
        var safeCategoryRel = Path.Combine(safeSegments);
        var categoryDir = ResolveSafePath(safeCategoryRel);
        if (!Directory.Exists(categoryDir))
            Directory.CreateDirectory(categoryDir);

        var relativePath = Path.Combine(safeCategoryRel, uniqueName);
        var filePath = ResolveSafePath(relativePath);

        await using var fs = new FileStream(filePath, FileMode.CreateNew, FileAccess.Write, FileShare.None);
        await fileStream.CopyToAsync(fs);

        return Path.Combine(safeCategoryRel, uniqueName).Replace("\\", "/");
    }

    public async Task<(Stream Stream, string ContentType, string FileName)> GetFileAsync(string filePath)
    {
        if (_cloud != null && _cloud.IsEncryptedRef(filePath))
        {
            var decryptedKey = _cloud.DecryptKey(filePath);
            var (stream, contentType, _) = await _cloud.DownloadAsync(filePath);
            var name = Path.GetFileName(decryptedKey);
            if (string.IsNullOrWhiteSpace(contentType) || contentType == "application/octet-stream")
                contentType = GetContentType(name);
            return (stream, contentType, name);
        }

        var fullPath = ResolveSafePath(filePath);
        if (!File.Exists(fullPath))
            throw new FileNotFoundException("File không tồn tại.");

        var localStream = new FileStream(fullPath, FileMode.Open, FileAccess.Read, FileShare.Read);
        var localContentType = GetContentType(fullPath);
        var localFileName = Path.GetFileName(fullPath);

        return (localStream, localContentType, localFileName);
    }

    public async Task DeleteFileAsync(string filePath)
    {
        if (string.IsNullOrWhiteSpace(filePath)) return;

        if (_cloud != null && _cloud.IsEncryptedRef(filePath))
        {
            await _cloud.DeleteAsync(filePath);
            return;
        }

        var fullPath = ResolveSafePath(filePath);
        if (File.Exists(fullPath))
            File.Delete(fullPath);
    }

    public string GetContentType(string fileName)
    {
        var provider = new FileExtensionContentTypeProvider();
        if (!provider.TryGetContentType(fileName, out var contentType))
            contentType = "application/octet-stream";
        return contentType;
    }
}
