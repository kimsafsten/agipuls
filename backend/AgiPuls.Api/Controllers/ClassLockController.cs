using System.Security.Claims;
using AgiPuls.Api.Data;
using AgiPuls.Api.Models;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace AgiPuls.Api.Controllers
{
    [Route("api/classes/{classId}/lock")]
    public class ClassLockController(AgiPulsDbContext db, TimeProvider timeProvider) : SecretaryControllerBase(db)
    {
        private const string DeviceIdHeader = "X-Device-Id";

        // Long enough to survive a couple of missed heartbeats (sent every 20 seconds).
        private static readonly TimeSpan LockLifetime = TimeSpan.FromSeconds(60);

        public record AcquireLockRequest(bool TakeOver);

        public record LockHolderDto(string HolderName);

        // Takes the lock, or renews it: the client's heartbeat is this same call.
        [HttpPut]
        public async Task<IActionResult> Acquire(
            Guid classId, AcquireLockRequest request, [FromHeader(Name = DeviceIdHeader)] Guid deviceId)
        {
            if (deviceId == Guid.Empty)
            {
                return BadRequest($"The {DeviceIdHeader} header is required.");
            }

            if (await GetOwnedClassAsync(classId) is null)
            {
                return NotFound();
            }

            var now = timeProvider.GetUtcNow();
            var classLock = await Db.ClassLocks.SingleOrDefaultAsync(l => l.ClassId == classId);

            if (classLock is null)
            {
                classLock = new ClassLock { ClassId = classId };
                Db.ClassLocks.Add(classLock);
            }
            else if (classLock.DeviceId != deviceId && classLock.ExpiresAt > now && !request.TakeOver)
            {
                var holderName = await Db.Secretaries
                    .Where(s => s.Id == classLock.SecretaryId)
                    .Select(s => s.Username)
                    .SingleAsync();
                return StatusCode(StatusCodes.Status423Locked, new LockHolderDto(holderName));
            }

            classLock.DeviceId = deviceId;
            classLock.SecretaryId = GetSecretaryId();
            classLock.ExpiresAt = now + LockLifetime;

            try
            {
                await Db.SaveChangesAsync();
            }
            catch (DbUpdateException)
            {
                // Another request created or took over the lock between our read and this save.
                // The client just asks again.
                return Conflict("The lock changed. Try again.");
            }

            return NoContent();
        }

        // Releasing a lock that is someone else's, or already gone, does nothing.
        [HttpDelete]
        public async Task<IActionResult> Release(Guid classId, [FromHeader(Name = DeviceIdHeader)] Guid deviceId)
        {
            if (await GetOwnedClassAsync(classId) is null)
            {
                return NotFound();
            }

            var classLock = await Db.ClassLocks
                .SingleOrDefaultAsync(l => l.ClassId == classId && l.DeviceId == deviceId);
            if (classLock is null)
            {
                return NoContent();
            }

            Db.ClassLocks.Remove(classLock);
            try
            {
                await Db.SaveChangesAsync();
            }
            catch (DbUpdateConcurrencyException)
            {
                // Taken over in the meantime, so it is no longer ours to release.
            }

            return NoContent();
        }

        // JwtBearer exposes the token's "sub" claim as NameIdentifier.
        private Guid GetSecretaryId() => Guid.Parse(User.FindFirst(ClaimTypes.NameIdentifier)!.Value);
    }
}
