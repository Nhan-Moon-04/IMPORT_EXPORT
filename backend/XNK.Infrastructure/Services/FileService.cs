using Microsoft.AspNetCore.StaticFiles;
using XNK.Core.Interfaces;
using XNK.Core.Security;

namespace XNK.Infrastructure.Services;

public class FileService : IFileService
{
    private readonly string _uploadRoot;
    private readonly string _uploadRootFull;

    public FileService(string uploadRoot)
    {
        _uploadRoot = uploadRoot;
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

        var safeCategoryRel = Path.Combine(safeSegments);
        var categoryDir = ResolveSafePath(safeCategoryRel);
        if (!Directory.Exists(categoryDir))
            Directory.CreateDirectory(categoryDir);

        var safeFileName = FileUploadValidator.SanitizeFileName(fileName);
        var uniqueName = $"{Guid.NewGuid():N}_{safeFileName}";
        var relativePath = Path.Combine(safeCategoryRel, uniqueName);
        var filePath = ResolveSafePath(relativePath);

        await using var fs = new FileStream(filePath, FileMode.CreateNew, FileAccess.Write, FileShare.None);
        await fileStream.CopyToAsync(fs);

        return Path.Combine(safeCategoryRel, uniqueName).Replace("\\", "/");
    }

    public Task<(Stream Stream, string ContentType, string FileName)> GetFileAsync(string filePath)
    {
        var fullPath = ResolveSafePath(filePath);
        if (!File.Exists(fullPath))
            throw new FileNotFoundException("File không tồn tại.");

        var stream = new FileStream(fullPath, FileMode.Open, FileAccess.Read, FileShare.Read);
        var contentType = GetContentType(fullPath);
        var fileName = Path.GetFileName(fullPath);

        return Task.FromResult<(Stream, string, string)>((stream, contentType, fileName));
    }

    public Task DeleteFileAsync(string filePath)
    {
        var fullPath = ResolveSafePath(filePath);
        if (File.Exists(fullPath))
            File.Delete(fullPath);
        return Task.CompletedTask;
    }

    public string GetContentType(string fileName)
    {
        var provider = new FileExtensionContentTypeProvider();
        if (!provider.TryGetContentType(fileName, out var contentType))
            contentType = "application/octet-stream";
        return contentType;
    }
}
