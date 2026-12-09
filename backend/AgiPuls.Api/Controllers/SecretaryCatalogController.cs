using AgiPuls.Api.Data;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace AgiPuls.Api.Controllers
{
    [Route("api/secretary")]
    public class SecretaryCatalogController(AgiPulsDbContext db) : SecretaryControllerBase(db)
    {
        [HttpGet("competitions")]
        public async Task<ActionResult<IEnumerable<CompetitionsController.CompetitionDto>>> ListCompetitions()
        {
            var organizerId = GetOrganizerId();

            var competitions = await Db.Competitions
                .Where(c => c.OrganizerId == organizerId)
                .OrderBy(c => c.Date)
                .Select(c => CompetitionsController.CompetitionDto.FromModel(c))
                .ToListAsync();

            return competitions;
        }

        [HttpGet("competitions/{competitionId}/classes")]
        public async Task<ActionResult<IEnumerable<ClassesController.ClassDto>>> ListClasses(Guid competitionId)
        {
            if (!await OwnsCompetition(competitionId))
            {
                return NotFound();
            }

            var classes = await Db.Classes
                .Where(c => c.CompetitionId == competitionId)
                .OrderBy(c => c.Type).ThenBy(c => c.Level).ThenBy(c => c.SizeCategory)
                .Select(c => ClassesController.ClassDto.FromModel(c))
                .ToListAsync();

            return classes;
        }
    }
}
