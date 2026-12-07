namespace XNK.Core.Security;

/// <summary>
/// Strict server-side file upload validator (size <= 15 MB, extension allowlist,
/// magic-byte signature verification, anti-path-traversal filename sanitization).
/// </summary>
public static class FileUploadValidator
{
    public const long MaxFileSizeBytes = 15L * 1024 * 1024; // 15 MB strict limit
    public const int MaxFileSizeMB = 15;

    private static readonly HashSet<string> AllowedDocumentExtensions = new(StringComparer.OrdinalIgnoreCase)
    {
        ".pdf", ".xlsx", ".xlsm", ".xls", ".docx", ".doc",
        ".csv", ".txt", ".xml", ".png", ".jpg", ".jpeg", ".webp"
    };

    private static readonly HashSet<string> AllowedExcelExtensions = new(StringComparer.OrdinalIgnoreCase)
    {
        ".xlsx", ".xlsm"
    };

    private static readonly HashSet<string> DangerousExtensions = new(StringComparer.OrdinalIgnoreCase)
    {
        ".exe", ".dll", ".bat", ".cmd", ".ps1", ".sh", ".msi", ".vbs", ".js", ".mjs",
        ".cjs", ".html", ".htm", ".svg", ".php", ".phtml", ".asp", ".aspx", ".jsp",
        ".jar", ".war", ".py", ".rb", ".pl", ".com", ".scr", ".hta", ".reg"
    };

    public static (bool IsValid, string ErrorMessage, string SafeFileName, string Extension) ValidateDocument(
        Stream? stream, string? originalFileName, long fileLength, bool excelOnly = false)
    {
        if (stream == null || fileLength <= 0)
            return (false, "Vui lòng chọn tệp hợp lệ (tệp không được rỗng).", string.Empty, string.Empty);

        if (fileLength > MaxFileSizeBytes)
            return (false, $"Dung lượng tệp vượt quá giới hạn tối đa {MaxFileSizeMB}MB.", string.Empty, string.Empty);

        var rawName = Path.GetFileName((originalFileName ?? string.Empty).Trim());
        if (string.IsNullOrWhiteSpace(rawName) || rawName.Contains("..") || rawName.IndexOfAny(new[] { '/', '\\', '\0' }) >= 0)
            return (false, "Tên tệp không hợp lệ.", string.Empty, string.Empty);

        var ext = Path.GetExtension(rawName).ToLowerInvariant();
        if (string.IsNullOrWhiteSpace(ext) || DangerousExtensions.Contains(ext))
            return (false, $"Định dạng tệp '{ext}' không được phép tải lên vì lý do bảo mật.", string.Empty, string.Empty);

        var allowlist = excelOnly ? AllowedExcelExtensions : AllowedDocumentExtensions;
        if (!allowlist.Contains(ext))
        {
            var allowedText = string.Join(", ", allowlist.OrderBy(x => x));
            return (false, $"Chỉ chấp nhận các định dạng tệp hợp lệ: {allowedText}.", string.Empty, string.Empty);
        }

        // Verify magic bytes from actual file content (defense against renamed executables/scripts)
        if (!VerifyMagicBytes(stream, ext))
            return (false, $"Nội dung tệp không khớp với định dạng '{ext}' hoặc chứa dữ liệu không an toàn.", string.Empty, string.Empty);

        var safeName = SanitizeFileName(rawName, ext);
        return (true, string.Empty, safeName, ext);
    }

    public static string SanitizeFileName(string fileName, string? expectedExt = null)
    {
        var baseName = Path.GetFileNameWithoutExtension(Path.GetFileName(fileName ?? "file"));
        var ext = (expectedExt ?? Path.GetExtension(fileName ?? string.Empty)).ToLowerInvariant();

        var cleanedChars = new List<char>(baseName.Length);
        foreach (var ch in baseName)
        {
            if (char.IsLetterOrDigit(ch) || ch == '-' || ch == '_' || ch == '.' || ch == ' ')
                cleanedChars.Add(ch);
            else
                cleanedChars.Add('_');
        }

        var cleaned = new string(cleanedChars.ToArray()).Trim(' ', '.', '_');
        while (cleaned.Contains(".."))
            cleaned = cleaned.Replace("..", "_");

        if (string.IsNullOrWhiteSpace(cleaned))
            cleaned = "document";

        if (cleaned.Length > 100)
            cleaned = cleaned[..100].TrimEnd(' ', '.', '_');

        return $"{cleaned}{ext}";
    }

    private static bool VerifyMagicBytes(Stream stream, string ext)
    {
        if (!stream.CanRead) return false;
        var originalPos = stream.CanSeek ? stream.Position : 0L;
        try
        {
            if (stream.CanSeek) stream.Position = 0;
            var header = new byte[Math.Min(512, (int)Math.Min(stream.Length, 512))];
            var read = stream.Read(header, 0, header.Length);
            if (read == 0) return false;

            // Block PE/ELF/Mach-O/Shebang executables regardless of extension
            if (read >= 2 && header[0] == 0x4D && header[1] == 0x5A) return false; // MZ (Windows EXE/DLL)
            if (read >= 4 && header[0] == 0x7F && header[1] == 0x45 && header[2] == 0x4C && header[3] == 0x46) return false; // ELF
            if (read >= 2 && header[0] == 0x23 && header[1] == 0x21) return false; // #! script

            return ext switch
            {
                ".pdf" => read >= 5
                    && header[0] == 0x25 && header[1] == 0x50 && header[2] == 0x44 && header[3] == 0x46 && header[4] == 0x2D, // %PDF-

                ".xlsx" or ".xlsm" or ".docx" => read >= 4
                    && header[0] == 0x50 && header[1] == 0x4B && (header[2] == 0x03 || header[2] == 0x05) && (header[3] == 0x04 || header[3] == 0x06), // PK ZIP

                ".xls" or ".doc" =>
                    // OLE2 Compound Document: D0 CF 11 E0 A1 B1 1A E1
                    (read >= 8 && header[0] == 0xD0 && header[1] == 0xCF && header[2] == 0x11 && header[3] == 0xE0
                        && header[4] == 0xA1 && header[5] == 0xB1 && header[6] == 0x1A && header[7] == 0xE1)
                    // Some legacy Excel exports are OOXML ZIP or SpreadsheetML XML (must not be HTML/script)
                    || (read >= 4 && header[0] == 0x50 && header[1] == 0x4B && header[2] == 0x03 && header[3] == 0x04)
                    || IsSafeXmlPrefix(header, read),

                ".png" => read >= 8
                    && header[0] == 0x89 && header[1] == 0x50 && header[2] == 0x4E && header[3] == 0x47
                    && header[4] == 0x0D && header[5] == 0x0A && header[6] == 0x1A && header[7] == 0x0A,

                ".jpg" or ".jpeg" => read >= 3
                    && header[0] == 0xFF && header[1] == 0xD8 && header[2] == 0xFF,

                ".webp" => read >= 12
                    && header[0] == 0x52 && header[1] == 0x49 && header[2] == 0x46 && header[3] == 0x46
                    && header[8] == 0x57 && header[9] == 0x45 && header[10] == 0x42 && header[11] == 0x50,

                ".xml" => IsSafeXmlPrefix(header, read),

                ".csv" or ".txt" => IsSafePlainTextPrefix(header, read),

                _ => false
            };
        }
        finally
        {
            if (stream.CanSeek) stream.Position = originalPos;
        }
    }

    private static bool IsSafeXmlPrefix(byte[] header, int read)
    {
        for (int i = 0; i < read; i++)
            if (header[i] == 0x00) return false;

        var text = System.Text.Encoding.UTF8.GetString(header, 0, read).TrimStart('\uFEFF', ' ', '\t', '\r', '\n');
        if (!text.StartsWith('<')) return false;
        var lower = text.ToLowerInvariant();
        if (lower.Contains("<script") || lower.Contains("<html") || lower.Contains("<svg") || lower.Contains("<!doctype html"))
            return false;
        return true;
    }

    private static bool IsSafePlainTextPrefix(byte[] header, int read)
    {
        for (int i = 0; i < read; i++)
            if (header[i] == 0x00) return false;

        var text = System.Text.Encoding.UTF8.GetString(header, 0, read).ToLowerInvariant();
        if (text.Contains("<script") || text.Contains("<html") || text.Contains("<!doctype html") || text.Contains("<svg"))
            return false;
        return true;
    }
}
