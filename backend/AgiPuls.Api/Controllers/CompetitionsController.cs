using AgiPuls.Api.Data;
using AgiPuls.Api.Models;
using AgiPuls.Api.Validation;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace AgiPuls.Api.Controllers
{
    [Route("api/competitions")]
    public class CompetitionsController(AgiPulsDbContext db, TimeProvider clock) : AdminControllerBase(db)
    {
        private const string PastDateMessage = "The date can't be in the past.";

        public record CompetitionDto(Guid Id, string Name, string Location, DateOnly Date, string ContactEmail)
        {
            public static CompetitionDto FromModel(Competition c) => new(c.Id, c.Name, c.Location, c.Date, c.ContactEmail);
        }

        public record CompetitionRequest(string Name, string Location, DateOnly Date, string ContactEmail);

        [HttpGet]
        public async Task<ActionResult<IEnumerable<CompetitionDto>>> List()
        {
            var organizerId = GetOrganizerId();

            var competitions = await Db.Competitions
                .Where(c => c.OrganizerId == organizerId)
                .OrderBy(c => c.Date)
                .Select(c => CompetitionDto.FromModel(c))
                .ToListAsync();

            return competitions;
        }

        [HttpGet("{id}")]
        public async Task<ActionResult<CompetitionDto>> Get(Guid id)
        {
            var organizerId = GetOrganizerId();

            var competition = await Db.Competitions
                .SingleOrDefaultAsync(c => c.Id == id && c.OrganizerId == organizerId);

            if (competition is null)
            {
                return NotFound();
            }

            return CompetitionDto.FromModel(competition);
        }

        [HttpPost]
        public async Task<ActionResult<CompetitionDto>> Create(CompetitionRequest request)
        {
            if (!TryValidate(request, out var error))
            {
                return BadRequest(error);
            }

            if (IsPast(request.Date))
            {
                return BadRequest(PastDateMessage);
            }

            var competition = new Competition
            {
                OrganizerId = GetOrganizerId(),
                Name = request.Name,
                Location = request.Location,
                Date = request.Date,
                ContactEmail = request.ContactEmail,
            };

            Db.Competitions.Add(competition);
            await Db.SaveChangesAsync();

            var dto = CompetitionDto.FromModel(competition);
            return CreatedAtAction(nameof(Get), new { id = competition.Id }, dto);
        }

        [HttpPut("{id}")]
        public async Task<ActionResult<CompetitionDto>> Update(Guid id, CompetitionRequest request)
        {
            if (!TryValidate(request, out var error))
            {
                return BadRequest(error);
            }

            var organizerId = GetOrganizerId();

            var competition = await Db.Competitions
                .SingleOrDefaultAsync(c => c.Id == id && c.OrganizerId == organizerId);

            if (competition is null)
            {
                return NotFound();
            }

            // A competition that has been held can still be edited, as long as its date stays.
            if (request.Date != competition.Date && IsPast(request.Date))
            {
                return BadRequest(PastDateMessage);
            }

            competition.Name = request.Name;
            competition.Location = request.Location;
            competition.Date = request.Date;
            competition.ContactEmail = request.ContactEmail;

            await Db.SaveChangesAsync();

            return CompetitionDto.FromModel(competition);
        }

        // Only a competition without entries can be deleted, so no handler, dog or result is ever lost.
        [HttpDelete("{id}")]
        public async Task<IActionResult> Delete(Guid id)
        {
            var organizerId = GetOrganizerId();

            var competition = await Db.Competitions
                .SingleOrDefaultAsync(c => c.Id == id && c.OrganizerId == organizerId);

            if (competition is null)
            {
                return NotFound();
            }

            var classes = await Db.Classes.Where(c => c.CompetitionId == id).ToListAsync();

            if (await AnyEntriesAsync(classes.Select(c => c.Id).ToList()))
            {
                return Conflict("A competition with entries cannot be deleted.");
            }

            // The classes are removed as tracked rows, so an entry added after the check above
            // changes a concurrency token and fails the save instead of being deleted with them.
            Db.Classes.RemoveRange(classes);
            Db.Competitions.Remove(competition);

            try
            {
                await Db.SaveChangesAsync();
            }
            catch (DbUpdateConcurrencyException)
            {
                return Conflict("The competition changed while it was being deleted. Try again.");
            }

            return NoContent();
        }

        // Handlers are anonymized a number of days after the competition date, with no way back, so
        // a mistyped year must not get through. See HandlerAnonymizer.
        private bool IsPast(DateOnly date) => date < DateOnly.FromDateTime(clock.GetLocalNow().DateTime);

        private static bool TryValidate(CompetitionRequest request, out string? error)
        {
            if (string.IsNullOrWhiteSpace(request.Name))
            {
                error = "Name is required.";
                return false;
            }

            if (string.IsNullOrWhiteSpace(request.Location))
            {
                error = "Location is required.";
                return false;
            }

            if (string.IsNullOrWhiteSpace(request.ContactEmail))
            {
                error = "ContactEmail is required.";
                return false;
            }

            if (request.Date == default)
            {
                error = "Date is required.";
                return false;
            }

            // Checked as sent, since that is what is stored. A trimmed copy would let padding through.
            error = InputLimits.TooLong(request.Name, InputLimits.CompetitionName, "Name")
                ?? InputLimits.TooLong(request.Location, InputLimits.Location, "Location");
            if (error is not null)
            {
                return false;
            }

            if (!InputLimits.IsEmailAddress(request.ContactEmail))
            {
                error = "ContactEmail must be a valid email address.";
                return false;
            }

            error = null;
            return true;
        }
    }
}
