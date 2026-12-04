using AgiPuls.Api.Data;
using AgiPuls.Api.Models;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace AgiPuls.Api.Controllers
{
    [ApiController]
    [Authorize(Roles = "Admin")]
    [Route("api/competitions")]
    public class CompetitionsController(AgiPulsDbContext db) : ControllerBase
    {
        public record CompetitionDto(Guid Id, string Name, string Location, DateOnly Date, string ContactEmail)
        {
            public static CompetitionDto FromModel(Competition c) => new(c.Id, c.Name, c.Location, c.Date, c.ContactEmail);
        }

        public record CompetitionRequest(string Name, string Location, DateOnly Date, string ContactEmail);

        [HttpGet]
        public async Task<ActionResult<IEnumerable<CompetitionDto>>> List()
        {
            var organizerId = GetOrganizerId();

            var competitions = await db.Competitions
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

            var competition = await db.Competitions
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

            var competition = new Competition
            {
                OrganizerId = GetOrganizerId(),
                Name = request.Name,
                Location = request.Location,
                Date = request.Date,
                ContactEmail = request.ContactEmail,
            };

            db.Competitions.Add(competition);
            await db.SaveChangesAsync();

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

            var competition = await db.Competitions
                .SingleOrDefaultAsync(c => c.Id == id && c.OrganizerId == organizerId);

            if (competition is null)
            {
                return NotFound();
            }

            competition.Name = request.Name;
            competition.Location = request.Location;
            competition.Date = request.Date;
            competition.ContactEmail = request.ContactEmail;

            await db.SaveChangesAsync();

            return CompetitionDto.FromModel(competition);
        }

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

            error = null;
            return true;
        }

        // Safe only because [Authorize(Roles = "Admin")] guarantees JwtTokenService issued this claim.
        private Guid GetOrganizerId() => Guid.Parse(User.FindFirst("OrganizerId")!.Value);
    }
}
