using AgiPuls.Api.Data;
using AgiPuls.Api.Models;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace AgiPuls.Api.Controllers
{
    [Route("api")]
    public class StartListController(AgiPulsDbContext db) : AdminControllerBase(db)
    {
        public record StartListEntryDto(Guid EntryId, int? StartNumber, string DogName, string DogBreed, string HandlerName);

        [HttpGet("classes/{classId}/start-list")]
        public async Task<ActionResult<IEnumerable<StartListEntryDto>>> Get(Guid classId)
        {
            var classEntity = await GetOwnedClassAsync(classId);
            if (classEntity is null)
            {
                return NotFound();
            }

            return await LoadOrdered(classId);
        }

        [HttpPost("classes/{classId}/start-list/generate")]
        public async Task<ActionResult<IEnumerable<StartListEntryDto>>> Generate(Guid classId)
        {
            var classEntity = await GetOwnedClassAsync(classId);
            if (classEntity is null)
            {
                return NotFound();
            }

            if (classEntity.Status != ClassStatus.Draft)
            {
                return Conflict("The start list can no longer be generated or regenerated once it has been published.");
            }

            var entries = await Db.Entries
                .Where(e => e.ClassId == classId)
                .Include(e => e.Dog).ThenInclude(d => d!.Handler)
                .ToListAsync();

            var shuffled = entries.OrderBy(_ => Random.Shared.Next()).ToList();

            for (var i = 0; i < shuffled.Count; i++)
            {
                shuffled[i].StartNumber = i + 1;
            }

            await Db.SaveChangesAsync();

            return ToOrderedDtos(entries);
        }

        private async Task<Class?> GetOwnedClassAsync(Guid classId)
        {
            var classEntity = await Db.Classes.SingleOrDefaultAsync(c => c.Id == classId);
            return classEntity is not null && await OwnsCompetition(classEntity.CompetitionId) ? classEntity : null;
        }

        private async Task<List<StartListEntryDto>> LoadOrdered(Guid classId) =>
            ToOrderedDtos(await Db.Entries
                .Where(e => e.ClassId == classId)
                .Include(e => e.Dog).ThenInclude(d => d!.Handler)
                .ToListAsync());

        private static List<StartListEntryDto> ToOrderedDtos(IEnumerable<Entry> entries) =>
            entries
                .Select(e => new StartListEntryDto(e.Id, e.StartNumber, e.Dog!.Name, e.Dog!.Breed, e.Dog!.Handler!.Name))
                .OrderBy(d => d.StartNumber ?? int.MaxValue)
                .ToList();
    }
}
