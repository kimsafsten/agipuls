using AgiPuls.Api.Data;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace AgiPuls.Api.Controllers
{
    [Authorize(Roles = "Secretary")]
    public abstract class SecretaryControllerBase(AgiPulsDbContext db) : OrganizerScopedControllerBase(db)
    {
        protected const string DeviceIdHeader = "X-Device-Id";

        public record LockHolderDto(string HolderName);

        // The response to send if another device holds the class, otherwise null. A free class is let
        // through: only two devices in the same class is a problem. A takeover between this check and
        // the caller's save is not caught; the window is milliseconds, and the concurrency tokens on
        // Class and Result still stop one change from silently overwriting another.
        protected async Task<ObjectResult?> RefuseIfLockedByOtherAsync(Guid classId, DateTimeOffset now)
        {
            // A missing or malformed header gives Guid.Empty, which never matches a holder.
            Guid.TryParse(Request.Headers[DeviceIdHeader].ToString(), out var deviceId);

            var classLock = await Db.ClassLocks.AsNoTracking().SingleOrDefaultAsync(l => l.ClassId == classId);
            return classLock is not null && classLock.IsHeldByAnother(deviceId, now)
                ? await LockedByAsync(classLock.SecretaryId)
                : null;
        }

        protected async Task<ObjectResult> LockedByAsync(Guid secretaryId)
        {
            var holderName = await Db.Secretaries
                .Where(s => s.Id == secretaryId)
                .Select(s => s.Username)
                .SingleAsync();
            return StatusCode(StatusCodes.Status423Locked, new LockHolderDto(holderName));
        }
    }
}
