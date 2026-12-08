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

        [HttpGet("classes/{classId}/start-list")]
        public async Task<ActionResult<StartListDto>> Get(Guid classId)
        {
            var classEntity = await GetOwnedClassAsync(classId);
            if (classEntity is null)
            {
                return NotFound();
            }

            return await BuildStartListDto(classEntity);
        }

        [HttpPost("classes/{classId}/start-list/generate")]
        public async Task<ActionResult<StartListDto>> Generate(Guid classId)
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

            return await BuildStartListDto(classEntity, entries);
        }

        [HttpPost("classes/{classId}/start-list/publish")]
        public async Task<ActionResult<StartListDto>> Publish(Guid classId)
        {
            var classEntity = await GetOwnedClassAsync(classId);
            if (classEntity is null)
            {
                return NotFound();
            }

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

            return await BuildStartListDto(classEntity, entries);
        }

        private async Task<Class?> GetOwnedClassAsync(Guid classId)
        {
            var classEntity = await Db.Classes.SingleOrDefaultAsync(c => c.Id == classId);
            return classEntity is not null && await OwnsCompetition(classEntity.CompetitionId) ? classEntity : null;
        }

        private async Task<StartListDto> BuildStartListDto(Class classEntity, List<Entry>? loadedEntries = null)
        {
            var competitionName = await Db.Competitions
                .Where(c => c.Id == classEntity.CompetitionId)
                .Select(c => c.Name)
                .SingleAsync();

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
