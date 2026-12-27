using AgiPuls.Api.Data;
using AgiPuls.Api.Models;
using AgiPuls.Api.Ordering;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace AgiPuls.Api.Controllers
{
    [ApiController]
    public abstract class OrganizerScopedControllerBase(AgiPulsDbContext db) : ControllerBase
    {
        protected AgiPulsDbContext Db { get; } = db;

        protected bool IsAdmin => User.IsInRole("Admin");

        // The status a class must have for the caller to change its scoring: the secretary scores it
        // while it is started, and the admin corrects mistakes once it is finished.
        protected ClassStatus ScoringStatus => IsAdmin ? ClassStatus.Finished : ClassStatus.Started;

        protected const string DeviceIdHeader = "X-Device-Id";

        public record LockHolderDto(string HolderName);

        // The response to send if another device holds the class, otherwise null. A free class is let
        // through: only two devices in the same class is a problem. The admin is always let through, since
        // the admin only corrects finished classes, which no secretary is scoring. A takeover between this
        // check and the caller's save is not caught; the window is milliseconds, and the concurrency tokens
        // on Class and Result still stop one change from silently overwriting another.
        protected async Task<ObjectResult?> RefuseIfLockedByOtherAsync(Guid classId, DateTimeOffset now)
        {
            if (IsAdmin)
            {
                return null;
            }

            // A missing or malformed header gives Guid.Empty, which never matches a holder.
            if (!Guid.TryParse(Request.Headers[DeviceIdHeader].ToString(), out var deviceId))
            {
                deviceId = Guid.Empty;
            }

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

        protected async Task<bool> OwnsCompetition(Guid competitionId) =>
            await Db.Competitions.AnyAsync(c => c.Id == competitionId && c.OrganizerId == GetOrganizerId());

        protected async Task<Class?> GetOwnedClassAsync(Guid classId)
        {
            var classEntity = await Db.Classes.Include(c => c.Competition).SingleOrDefaultAsync(c => c.Id == classId);
            return classEntity is not null && await OwnsCompetition(classEntity.CompetitionId) ? classEntity : null;
        }

        // A class with an active entry can't be deleted. Struck entries don't block it: they go with the class,
        // see RemoveStruckEntriesAsync. A result always belongs to an entry, so this covers results too.
        protected async Task<bool> AnyActiveEntriesAsync(List<Guid> classIds) =>
            await Db.Entries.AnyAsync(e => classIds.Contains(e.ClassId) && !e.IsStruck);

        // Marks the entries of the classes (all struck, once AnyActiveEntriesAsync is false) for removal, with their results, and the dogs and handlers
        // that no other entry needs. The database does not cascade these (an entry's dog is Restrict), and
        // handlers and dogs stay within one competition, so this leaves no personal data behind.
        protected async Task RemoveStruckEntriesAsync(List<Guid> classIds)
        {
            var entries = await Db.Entries
                .Include(e => e.Result)
                .Include(e => e.Dog)
                .Where(e => classIds.Contains(e.ClassId))
                .ToListAsync();

            var dogIds = entries.Select(e => e.DogId).Distinct().ToList();
            var dogsUsedElsewhere = await Db.Entries
                .Where(e => dogIds.Contains(e.DogId) && !classIds.Contains(e.ClassId))
                .Select(e => e.DogId)
                .Distinct()
                .ToListAsync();
            var dogs = entries
                .Select(e => e.Dog!)
                .DistinctBy(d => d.Id)
                .Where(d => !dogsUsedElsewhere.Contains(d.Id))
                .ToList();

            var removedDogIds = dogs.Select(d => d.Id).ToList();
            var handlerIds = dogs.Select(d => d.HandlerId).Distinct().ToList();
            var handlersUsedElsewhere = await Db.Dogs
                .Where(d => handlerIds.Contains(d.HandlerId) && !removedDogIds.Contains(d.Id))
                .Select(d => d.HandlerId)
                .Distinct()
                .ToListAsync();
            var handlers = await Db.Handlers
                .Where(h => handlerIds.Contains(h.Id) && !handlersUsedElsewhere.Contains(h.Id))
                .ToListAsync();

            Db.Results.RemoveRange(entries.Where(e => e.Result is not null).Select(e => e.Result!));
            Db.Entries.RemoveRange(entries);
            Db.Dogs.RemoveRange(dogs);
            Db.Handlers.RemoveRange(handlers);
        }

        // Shared by the admin's and the secretary's move endpoints; they differ only in which
        // class status they allow. The move itself is RunningOrderMover.MoveAsync; this only maps
        // its outcome to a response.
        protected async Task<ActionResult<RunningOrderDto>> MoveEntryAsync(
            Class classEntity, MoveEntryRequest request, ClassStatus allowedStatus, string wrongStatusMessage)
        {
            var result = await RunningOrderMover.MoveAsync(Db, classEntity, request, allowedStatus);

            return result.Outcome switch
            {
                MoveOutcome.Moved => new RunningOrderDto(result.EntryIds),
                MoveOutcome.WrongStatus => Conflict(wrongStatusMessage),
                MoveOutcome.NotDrawn => Conflict("The start order must be drawn before entries can be moved."),
                MoveOutcome.UnknownEntry => NotFound(),
                MoveOutcome.PositionOutOfRange =>
                    BadRequest("NewPosition must be between 1 and the number of entries in the class."),
                MoveOutcome.EntryAlreadyRun => Conflict("An entry that has already completed its run cannot be moved."),
                MoveOutcome.BeforeCompletedEntry =>
                    Conflict("An entry cannot be placed before one that has already completed its run."),
                MoveOutcome.ChangedConcurrently =>
                    Conflict("The class changed while the entry was being moved. Reload and try again."),
                _ => throw new InvalidOperationException($"Unhandled move outcome {result.Outcome}."),
            };
        }

        // Safe only because the role-scoped [Authorize] attribute on the concrete controller or
        // its base (Admin or Secretary) guarantees JwtTokenService issued this claim.
        protected Guid GetOrganizerId() => Guid.Parse(User.FindFirst("OrganizerId")!.Value);
    }
}
