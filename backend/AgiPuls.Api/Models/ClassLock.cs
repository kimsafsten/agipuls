namespace AgiPuls.Api.Models;

// One secretary device at a time in a class. A lock past ExpiresAt is free to take.
public class ClassLock
{
    public Guid ClassId { get; set; }
    public Guid SecretaryId { get; set; }
    public Guid DeviceId { get; set; }
    public DateTimeOffset ExpiresAt { get; set; }

    public bool IsHeldByAnother(Guid deviceId, DateTimeOffset now) => DeviceId != deviceId && ExpiresAt > now;
}
