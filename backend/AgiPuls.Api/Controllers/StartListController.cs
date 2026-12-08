using AgiPuls.Api.Data;
using AgiPuls.Api.Models;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace AgiPuls.Api.Controllers
{
    [Route("api")]
    public class StartListController(AgiPulsDbContext db) : AdminControllerBase(db)
    {
        public record ClassInfoDto(
            ClassType Type,
            ClassLevel Level,
            string CustomLevelName,
            SizeCategory SizeCategory,
            string JudgeName,
            ClassStatus Status,
            Guid CompetitionId,
            string CompetitionName);

        public record StartListEntryDto(Guid EntryId, int? StartNumber, string DogName, string DogBreed, string HandlerName);

        public record StartListDto(ClassInfoDto ClassInfo, IReadOnlyList<StartListEntryDto> Entries);

        private readonly record struct OwnedClass(Class Class, string CompetitionName);

        [HttpGet("classes/{classId}/start-list")]
        public async Task<ActionResult<StartListDto>> Get(Guid classId)
        {
            var owned = await GetOwnedClassAsync(classId);
            if (owned is null)
            {
                return NotFound();
            }

            return await BuildStartListDto(owned.Value.Class, owned.Value.CompetitionName);
        }

        [HttpPost("classes/{classId}/start-list/generate")]
        public async Task<ActionResult<StartListDto>> Generate(Guid classId)
        {
            var owned = await GetOwnedClassAsync(classId);
            if (owned is null)
            {
                return NotFound();
            }

            var (classEntity, competitionName) = owned.Value;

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

            return await BuildStartListDto(classEntity, competitionName, entries);
        }

        [HttpPost("classes/{classId}/start-list/publish")]
        public async Task<ActionResult<StartListDto>> Publish(Guid classId)
        {
            var owned = await GetOwnedClassAsync(classId);
            if (owned is null)
            {
                return NotFound();
            }

            var (classEntity, competitionName) = owned.Value;

            if (classEntity.Status != ClassStatus.Draft)
            {
                return Conflict("The start list can only be published while the class is still a draft.");
            }

            var entries = await Db.Entries
                .Where(e => e.ClassId == classId)
                .Include(e => e.Dog).ThenInclude(d => d!.Handler)
                .ToListAsync();

            if (entries.Any(e => e.StartNumber is null))
            {
                return Conflict("The start order must be generated before the start list can be published.");
            }

            classEntity.Status = ClassStatus.StartListPublished;
            await Db.SaveChangesAsync();

            return await BuildStartListDto(classEntity, competitionName, entries);
        }

        private async Task<OwnedClass?> GetOwnedClassAsync(Guid classId)
        {
            var organizerId = GetOrganizerId();
            var row = await Db.Classes
                .Where(c => c.Id == classId)
                .Join(Db.Competitions, c => c.CompetitionId, comp => comp.Id,
                    (c, comp) => new { Class = c, comp.Name, comp.OrganizerId })
                .SingleOrDefaultAsync();

            return row is not null && row.OrganizerId == organizerId ? new OwnedClass(row.Class, row.Name) : null;
        }

        private async Task<StartListDto> BuildStartListDto(Class classEntity, string competitionName, List<Entry>? loadedEntries = null)
        {
            var entries = loadedEntries ?? await Db.Entries
                .Where(e => e.ClassId == classEntity.Id)
                .Include(e => e.Dog).ThenInclude(d => d!.Handler)
                .ToListAsync();

            var classInfo = new ClassInfoDto(
                classEntity.Type, classEntity.Level, classEntity.CustomLevelName, classEntity.SizeCategory,
                classEntity.JudgeName, classEntity.Status, classEntity.CompetitionId, competitionName);

            return new StartListDto(classInfo, ToOrderedDtos(entries));
        }

        private static List<StartListEntryDto> ToOrderedDtos(IEnumerable<Entry> entries) =>
            entries
                .Select(e => new StartListEntryDto(e.Id, e.StartNumber, e.Dog!.Name, e.Dog!.Breed, e.Dog!.Handler!.Name))
                .OrderBy(d => d.StartNumber ?? int.MaxValue)
                .ToList();
    }
}
