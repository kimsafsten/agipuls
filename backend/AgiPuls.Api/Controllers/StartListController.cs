using AgiPuls.Api.Data;
using AgiPuls.Api.Models;
using AgiPuls.Api.Ordering;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Npgsql;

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
            string CompetitionName,
            DateOnly CompetitionDate,
            int? CourseLength,
            decimal? ReferenceTime,
            bool ReferenceTimeConfirmed,
            AwardSetting Prize,
            AwardSetting Rosette);

        public record StartListEntryDto(
            Guid EntryId, int? StartNumber, string DogName, string DogBreed, string HandlerName, bool IsStruck);

        public record StartListDto(ClassInfoDto ClassInfo, IReadOnlyList<StartListEntryDto> Entries);

        public record CompetitionStartListDto(
            Guid ClassId, ClassInfoDto ClassInfo, IReadOnlyList<StartListEntryDto> Entries);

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

        // Everything the competition's printed lists need, in one request, so that a print never
        // holds just some of the classes. Same class order as the public pages.
        [HttpGet("competitions/{competitionId}/start-lists")]
        public async Task<ActionResult<List<CompetitionStartListDto>>> ListForCompetition(Guid competitionId)
        {
            if (!await OwnsCompetition(competitionId))
            {
                return NotFound();
            }

            var classes = await Db.Classes
                .Where(c => c.CompetitionId == competitionId)
                .Include(c => c.Competition)
                .OrderBy(c => c.Type).ThenBy(c => c.Level).ThenBy(c => c.CustomLevelName).ThenBy(c => c.SizeCategory)
                .ToListAsync();

            var classIds = classes.Select(c => c.Id).ToList();
            var entries = await Db.Entries
                .Where(e => classIds.Contains(e.ClassId))
                .Include(e => e.Dog).ThenInclude(d => d!.Handler)
                .ToListAsync();
            var entriesByClass = entries.ToLookup(e => e.ClassId);

            return classes
                .Select(c => new CompetitionStartListDto(c.Id, ToClassInfoDto(c), ToOrderedDtos(entriesByClass[c.Id])))
                .ToList();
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
                return Conflict("The start order can no longer be drawn once the start list has been published.");
            }

            var entries = await Db.Entries
                .Where(e => e.ClassId == classId)
                .Include(e => e.Dog).ThenInclude(d => d!.Handler)
                .ToListAsync();

            // A class is drawn once. From then on late entries are numbered last and the admin
            // moves them (CreateEntry and Move).
            if (entries.Any(e => e.StartNumber is not null))
            {
                return Conflict("The start order has already been drawn.");
            }

            // A struck entry takes no part in the draw and is left without numbers; if the strike
            // is undone later, it is numbered like a late entry.
            var order = StartOrder.Draw(entries.Where(e => !e.IsStruck), Random.Shared);

            for (var i = 0; i < order.Count; i++)
            {
                order[i].StartNumber = i + 1;
                order[i].RunningOrder = i + 1;
            }

            // EntriesVersion and Status are concurrency tokens, so this fails the save if the class
            // was published, drawn or got a new entry since it was loaded.
            classEntity.EntriesVersion = Guid.NewGuid();

            try
            {
                await Db.SaveChangesAsync();
            }
            catch (DbUpdateException ex) when (ex is DbUpdateConcurrencyException
                || ex.InnerException is PostgresException { SqlState: PostgresErrorCodes.UniqueViolation })
            {
                return Conflict("The class changed while the start order was being drawn. Try again.");
            }

            return await BuildStartListDto(classEntity, entries);
        }

        // Both settings are optional. Leaving a property out keeps what the class has, which is nothing
        // until the admin says. Sending an unset setting (rule null: the admin declined) clears it, so
        // a client that wants to keep the class's values has to send them. They can be set or changed
        // later, see ClassAwardsController.
        // ApplyToSameLevel also gives the other classes of this level in the competition the rule(s)
        // set here, see AwardSpreader.
        public record PublishStartListRequest(AwardSetting? Prize, AwardSetting? Rosette, bool ApplyToSameLevel = false);

        [HttpPost("classes/{classId}/start-list/publish")]
        public async Task<ActionResult<StartListDto>> Publish(Guid classId, PublishStartListRequest? request = null)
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

            var invalid = request?.Prize?.Validate() ?? request?.Rosette?.Validate();
            if (invalid is not null)
            {
                return BadRequest(invalid);
            }

            var entries = await Db.Entries
                .Where(e => e.ClassId == classId)
                .Include(e => e.Dog).ThenInclude(d => d!.Handler)
                .ToListAsync();

            if (entries.Any(e => !e.IsStruck && e.StartNumber is null))
            {
                return Conflict("The start order must be generated before the start list can be published.");
            }

            // A struck entry that was left out of the draw is numbered last, so that every entry of a
            // published class has a start number and a place in the running order, and a reorder
            // never has to give one a running order without a start number.
            var lastStartNumber = entries.Max(e => e.StartNumber) ?? 0;
            var lastRunningOrder = entries.Max(e => e.RunningOrder) ?? 0;
            var unnumbered = entries
                .Where(e => e.StartNumber is null)
                .OrderBy(e => e.Dog!.Name, StringComparer.CurrentCultureIgnoreCase);
            foreach (var struck in unnumbered)
            {
                struck.StartNumber = ++lastStartNumber;
                struck.RunningOrder = ++lastRunningOrder;
            }

            if (request is { ApplyToSameLevel: true })
            {
                await AwardSpreader.SpreadAsync(
                    Db, classEntity,
                    AwardSetting.ToSpread(request.Prize, classEntity.Prize),
                    AwardSetting.ToSpread(request.Rosette, classEntity.Rosette));
            }

            classEntity.Status = ClassStatus.StartListPublished;
            classEntity.Prize = request?.Prize ?? classEntity.Prize;
            classEntity.Rosette = request?.Rosette ?? classEntity.Rosette;

            try
            {
                await Db.SaveChangesAsync();
            }
            catch (DbUpdateConcurrencyException)
            {
                // The class changed since it was loaded, e.g. a late entry that has no start
                // number was added.
                return Conflict("The class changed while the start list was being published. Try again.");
            }

            return await BuildStartListDto(classEntity, entries);
        }

        // The admin moves entries from the draw until the class is started; the secretary takes
        // over from there (RunningOrderController). Before publishing the start numbers follow the
        // order, after it they stay.
        [HttpPost("classes/{classId}/start-list/move")]
        public async Task<ActionResult<RunningOrderDto>> Move(Guid classId, MoveEntryRequest request)
        {
            var classEntity = await GetOwnedClassAsync(classId);
            if (classEntity is null)
            {
                return NotFound();
            }

            var allowedStatus = classEntity.Status == ClassStatus.Draft
                ? ClassStatus.Draft
                : ClassStatus.StartListPublished;

            return await MoveEntryAsync(
                classEntity, request, allowedStatus,
                "Entries can only be moved before the class has started.");
        }

        private async Task<StartListDto> BuildStartListDto(Class classEntity, List<Entry>? loadedEntries = null)
        {
            var entries = loadedEntries ?? await Db.Entries
                .Where(e => e.ClassId == classEntity.Id)
                .Include(e => e.Dog).ThenInclude(d => d!.Handler)
                .ToListAsync();

            return new StartListDto(ToClassInfoDto(classEntity), ToOrderedDtos(entries));
        }

        // Competition must be loaded.
        private static ClassInfoDto ToClassInfoDto(Class classEntity) => new(
            classEntity.Type, classEntity.Level, classEntity.CustomLevelName, classEntity.SizeCategory,
            classEntity.JudgeName, classEntity.Status, classEntity.CompetitionId, classEntity.Competition!.Name,
            classEntity.Competition.Date, classEntity.CourseLength, classEntity.ReferenceTime,
            classEntity.ReferenceTimeConfirmed, classEntity.Prize, classEntity.Rosette);

        // In running order; the start numbers shown are the original ones.
        private static List<StartListEntryDto> ToOrderedDtos(IEnumerable<Entry> entries) =>
            RunningOrderMover.InRunningOrder(entries)
                .Select(e => new StartListEntryDto(e.Id, e.StartNumber, e.Dog!.Name, e.Dog!.Breed, e.Dog!.Handler!.Name, e.IsStruck))
                .ToList();
    }
}
