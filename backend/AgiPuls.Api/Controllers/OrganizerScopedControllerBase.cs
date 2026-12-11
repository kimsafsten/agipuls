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

        // Shared by the admin's and the secretary's move endpoints; they differ only in which
        // class status they allow. Setting EntriesVersion makes the save fail if a late entry, a
        // start or finish, or another move got in between (Status and EntriesVersion are
        // concurrency tokens), so two moves can never leave duplicate positions.
        //
        // The "nothing before a completed dog" rule is checked against the Results loaded here and
        // is not guarded by a token: completing a result doesn't touch the class, on purpose, since
        // making it do so would make two results saved at the same moment conflict with each other.
        // If a dog is completed between this load and the save, the move still goes through and the
        // dog ends up ahead of one that has a result. The window is milliseconds, and only the
        // order is affected (never results or placements); the next move or reload shows it.
        protected async Task<ActionResult<RunningOrderDto>> MoveEntryAsync(
            Class classEntity, MoveEntryRequest request, ClassStatus allowedStatus, string wrongStatusMessage)
        {
            if (classEntity.Status != allowedStatus)
            {
                return Conflict(wrongStatusMessage);
            }

            var entries = await Db.Entries
                .Where(e => e.ClassId == classEntity.Id)
                .Include(e => e.Result)
                .ToListAsync();

            switch (RunningOrderMover.TryMove(entries, request.EntryId, request.NewPosition))
            {
                case MoveOutcome.UnknownEntry:
                    return NotFound();
                case MoveOutcome.PositionOutOfRange:
                    return BadRequest("NewPosition must be between 1 and the number of entries in the class.");
                case MoveOutcome.EntryAlreadyRun:
                    return Conflict("An entry that has already completed its run cannot be moved.");
                case MoveOutcome.BeforeCompletedEntry:
                    return Conflict("An entry cannot be placed before one that has already completed its run.");
            }

            // Moving an entry to the position it already has changes nothing.
            if (Db.ChangeTracker.HasChanges())
            {
                classEntity.EntriesVersion = Guid.NewGuid();

                try
                {
                    await Db.SaveChangesAsync();
                }
                catch (DbUpdateConcurrencyException)
                {
                    return Conflict("The class changed while the entry was being moved. Reload and try again.");
                }
            }

            return new RunningOrderDto(RunningOrderMover.InRunningOrder(entries).Select(e => e.Id).ToList());
        }

        // Safe only because the role-scoped [Authorize] attribute on the concrete
        // controller base (Admin or Secretary) guarantees JwtTokenService issued this claim.
        protected Guid GetOrganizerId() => Guid.Parse(User.FindFirst("OrganizerId")!.Value);
    }
}
