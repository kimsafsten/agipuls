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

        protected async Task<bool> OwnsCompetition(Guid competitionId) =>
            await Db.Competitions.AnyAsync(c => c.Id == competitionId && c.OrganizerId == GetOrganizerId());

        protected async Task<Class?> GetOwnedClassAsync(Guid classId)
        {
            var classEntity = await Db.Classes.Include(c => c.Competition).SingleOrDefaultAsync(c => c.Id == classId);
            return classEntity is not null && await OwnsCompetition(classEntity.CompetitionId) ? classEntity : null;
        }

        // A class with entries can't be deleted. A result always belongs to an entry, so this covers results too.
        protected async Task<bool> AnyEntriesAsync(List<Guid> classIds) =>
            await Db.Entries.AnyAsync(e => classIds.Contains(e.ClassId));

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

        // Safe only because the role-scoped [Authorize] attribute on the concrete
        // controller base (Admin or Secretary) guarantees JwtTokenService issued this claim.
        protected Guid GetOrganizerId() => Guid.Parse(User.FindFirst("OrganizerId")!.Value);
    }
}
