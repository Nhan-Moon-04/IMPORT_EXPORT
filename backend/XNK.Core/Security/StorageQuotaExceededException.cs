namespace XNK.Core.Security;

/// <summary>
/// Raised when an upload would exceed the configured Cloudflare R2 safe storage cap (9 GB).
/// Caught globally and converted into HTTP 413 Payload Too Large with a clear Vietnamese message.
/// </summary>
public sealed class StorageQuotaExceededException : Exception
{
    public long UsedBytes { get; }
    public long QuotaBytes { get; }
    public long IncomingBytes { get; }

    public StorageQuotaExceededException(long usedBytes, long quotaBytes, long incomingBytes, string message)
        : base(message)
    {
        UsedBytes = usedBytes;
        QuotaBytes = quotaBytes;
        IncomingBytes = incomingBytes;
    }
}
