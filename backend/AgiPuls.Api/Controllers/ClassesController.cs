using System.Text.Json.Serialization;
using AgiPuls.Api.Data;
using AgiPuls.Api.Models;
using AgiPuls.Api.Validation;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace AgiPuls.Api.Controllers
{
    [Route("api")]
    public class ClassesController(AgiPulsDbContext db) : AdminControllerBase(db)
    {
        private const string ClassChangedMessage = "The class changed while it was being saved. Try again.";
        private const string RuleSetLockedMessage = "The rule set of a started or finished class cannot be changed.";

        public record ClassDto(
            Guid Id,
            Guid CompetitionId,
            ClassType Type,
            ClassLevel Level,
            string CustomLevelName,
            SizeCategory SizeCategory,
            Guid RuleSetId,
            string JudgeName,
            int? CourseLength,
            decimal? ReferenceTime,
            ClassStatus Status)
        {
            public static ClassDto FromModel(Class c) => new(
                c.Id, c.CompetitionId, c.Type, c.Level, c.CustomLevelName, c.SizeCategory,
                c.RuleSetId, c.JudgeName, c.CourseLength, c.ReferenceTime, c.Status);
        }

        // The class list also says how many are entered in each size, how many of those are struck, and whether the
        // start order has been drawn.
        // ClassDto is shared with the endpoints that change a class, which have no use for these, so the list has
        // a record of its own. It extends ClassDto, so a field added to ClassDto reaches the list without a second edit.
        public record ClassListItemDto : ClassDto
        {
            public ClassListItemDto(ClassDto classDto, int entryCount, int struckEntryCount, bool isDrawn) : base(classDto)
            {
                EntryCount = entryCount;
                StruckEntryCount = struckEntryCount;
                IsDrawn = isDrawn;
            }

            // Active entries only.
            public int EntryCount { get; }

            // Deleting the class deletes these, so the page warns about them.
            public int StruckEntryCount { get; }

            // Once the start order is drawn, entries have start numbers. Before it is published they are the order.
            public bool IsDrawn { get; }

            public static ClassListItemDto FromModel(Class c, int entryCount, int struckEntryCount, bool isDrawn) =>
                new(ClassDto.FromModel(c), entryCount, struckEntryCount, isDrawn);
        }

        public record CreateClassGroupRequest(
            [property: JsonRequired] ClassType Type,
            [property: JsonRequired] ClassLevel Level,
            string? CustomLevelName,
            [property: JsonRequired] Guid RuleSetId,
            string? JudgeName);

        public record UpdateClassRequest([property: JsonRequired] Guid RuleSetId, string? JudgeName, string? CustomLevelName);

        public record UpdateClassGroupRequest(
            IReadOnlyList<Guid> Ids,
            [property: JsonRequired] Guid RuleSetId,
            string? JudgeName,
            string? CustomLevelName);

        public record AddSizeRequest([property: JsonRequired] SizeCategory SizeCategory);

        [HttpGet("competitions/{competitionId}/classes")]
        public async Task<ActionResult<IEnumerable<ClassListItemDto>>> List(Guid competitionId)
        {
            if (!await OwnsCompetition(competitionId))
            {
                return NotFound();
            }

            // Struck entries are not counted, the same rule as the public class list.
            var rows = await Db.Classes
                .Where(c => c.CompetitionId == competitionId)
                .OrderBy(c => c.Type).ThenBy(c => c.Level).ThenBy(c => c.SizeCategory)
                .Select(c => new
                {
                    Class = c,
                    EntryCount = Db.Entries.Count(e => e.ClassId == c.Id && !e.IsStruck),
                    StruckEntryCount = Db.Entries.Count(e => e.ClassId == c.Id && e.IsStruck),
                    IsDrawn = Db.Entries.Any(e => e.ClassId == c.Id && e.StartNumber != null),
                })
                .ToListAsync();

            return rows.Select(r => ClassListItemDto.FromModel(r.Class, r.EntryCount, r.StruckEntryCount, r.IsDrawn)).ToList();
        }

        [HttpPost("competitions/{competitionId}/classes")]
        public async Task<ActionResult<IEnumerable<ClassDto>>> CreateGroup(Guid competitionId, CreateClassGroupRequest request)
        {
            if (!await OwnsCompetition(competitionId))
            {
                return NotFound();
            }

            if (!Enum.IsDefined(request.Type) || !Enum.IsDefined(request.Level))
            {
                return BadRequest("Unknown Type or Level.");
            }

            var customLevelName = request.Level == ClassLevel.Annat ? (request.CustomLevelName ?? "").Trim() : "";

            if (request.Level == ClassLevel.Annat && customLevelName.Length == 0)
            {
                return BadRequest("CustomLevelName is required when Level is Annat.");
            }

            var judgeName = (request.JudgeName ?? "").Trim();

            var lengthError = InputLimits.TooLong(customLevelName, InputLimits.CustomLevelName, "CustomLevelName")
                ?? InputLimits.TooLong(judgeName, InputLimits.JudgeName, "JudgeName");
            if (lengthError is not null)
            {
                return BadRequest(lengthError);
            }

            if (!await Db.RuleSets.AnyAsync(r => r.Id == request.RuleSetId))
            {
                return BadRequest("Unknown RuleSetId.");
            }

            var normalizedCustomLevelName = customLevelName.ToUpper();

            var alreadyExists = await Db.Classes.AnyAsync(c =>
                c.CompetitionId == competitionId &&
                c.Type == request.Type &&
                c.Level == request.Level &&
                c.CustomLevelName.ToUpper() == normalizedCustomLevelName);

            if (alreadyExists)
            {
                return Conflict("A class with this type and level already exists for this competition.");
            }

            var classes = Enum.GetValues<SizeCategory>().Select(size => new Class
            {
                CompetitionId = competitionId,
                Type = request.Type,
                Level = request.Level,
                CustomLevelName = customLevelName,
                SizeCategory = size,
                RuleSetId = request.RuleSetId,
                JudgeName = judgeName,
            }).ToList();

            Db.Classes.AddRange(classes);
            await Db.SaveChangesAsync();

            return classes.Select(ClassDto.FromModel).ToList();
        }

        [HttpPut("classes/{id}")]
        public async Task<ActionResult<ClassDto>> Update(Guid id, UpdateClassRequest request)
        {
            var classEntity = await Db.Classes.SingleOrDefaultAsync(c => c.Id == id);
            if (classEntity is null || !await OwnsCompetition(classEntity.CompetitionId))
            {
                return NotFound();
            }

            var judgeName = (request.JudgeName ?? "").Trim();
            if (InputLimits.TooLong(judgeName, InputLimits.JudgeName, "JudgeName") is { } judgeError)
            {
                return BadRequest(judgeError);
            }

            if (!await Db.RuleSets.AnyAsync(r => r.Id == request.RuleSetId))
            {
                return BadRequest("Unknown RuleSetId.");
            }

            if (WouldChangeLockedRuleSet([classEntity], request.RuleSetId))
            {
                return Conflict(RuleSetLockedMessage);
            }

            if (!TryResolveCustomLevelName(classEntity.Level, request.CustomLevelName, classEntity.CustomLevelName, out var customLevelName, out var levelNameError))
            {
                return BadRequest(levelNameError);
            }

            if (await WouldDuplicateExistingClass(classEntity, customLevelName))
            {
                return Conflict("A class with this type and level already exists for this competition.");
            }

            classEntity.JudgeName = judgeName;
            classEntity.RuleSetId = request.RuleSetId;
            classEntity.CustomLevelName = customLevelName;

            if (!await TrySaveClassesAsync())
            {
                return Conflict(ClassChangedMessage);
            }

            return ClassDto.FromModel(classEntity);
        }

        [HttpPut("competitions/{competitionId}/classes/group")]
        public async Task<ActionResult<IEnumerable<ClassDto>>> UpdateGroup(Guid competitionId, UpdateClassGroupRequest request)
        {
            if (!await OwnsCompetition(competitionId))
            {
                return NotFound();
            }

            if (request.Ids.Count == 0)
            {
                return BadRequest("At least one class id is required.");
            }

            var judgeName = (request.JudgeName ?? "").Trim();
            if (InputLimits.TooLong(judgeName, InputLimits.JudgeName, "JudgeName") is { } judgeError)
            {
                return BadRequest(judgeError);
            }

            var classes = await Db.Classes
                .Where(c => request.Ids.Contains(c.Id) && c.CompetitionId == competitionId)
                .ToListAsync();

            if (classes.Count != request.Ids.Count)
            {
                return NotFound();
            }

            if (!await Db.RuleSets.AnyAsync(r => r.Id == request.RuleSetId))
            {
                return BadRequest("Unknown RuleSetId.");
            }

            if (WouldChangeLockedRuleSet(classes, request.RuleSetId))
            {
                return Conflict(RuleSetLockedMessage);
            }

            var level = classes[0].Level;
            var type = classes[0].Type;

            if (!TryResolveCustomLevelName(level, request.CustomLevelName, classes[0].CustomLevelName, out var customLevelName, out var levelNameError))
            {
                return BadRequest(levelNameError);
            }

            foreach (var classEntity in classes)
            {
                if (await WouldDuplicateExistingClass(classEntity, customLevelName))
                {
                    return Conflict("A class with this type and level already exists for this competition.");
                }
            }

            foreach (var classEntity in classes)
            {
                classEntity.JudgeName = judgeName;
                classEntity.RuleSetId = request.RuleSetId;
                classEntity.CustomLevelName = customLevelName;
            }

            if (!await TrySaveClassesAsync())
            {
                return Conflict(ClassChangedMessage);
            }

            return classes.Select(ClassDto.FromModel).ToList();
        }

        // Adds one size back to a class group. The new class copies type, level, rule set and judge from
        // the class in the route; reference time and course length start empty, as for any new class.
        [HttpPost("classes/{id}/sizes")]
        public async Task<ActionResult<ClassDto>> AddSize(Guid id, AddSizeRequest request)
        {
            if (!Enum.IsDefined(request.SizeCategory))
            {
                return BadRequest("Unknown SizeCategory.");
            }

            var template = await GetOwnedClassAsync(id);
            if (template is null)
            {
                return NotFound();
            }

            var normalizedCustomLevelName = template.CustomLevelName.ToUpper();

            var alreadyExists = await Db.Classes.AnyAsync(c =>
                c.CompetitionId == template.CompetitionId &&
                c.Type == template.Type &&
                c.Level == template.Level &&
                c.SizeCategory == request.SizeCategory &&
                c.CustomLevelName.ToUpper() == normalizedCustomLevelName);

            if (alreadyExists)
            {
                return Conflict("This class already has that size.");
            }

            var newClass = new Class
            {
                CompetitionId = template.CompetitionId,
                Type = template.Type,
                Level = template.Level,
                CustomLevelName = template.CustomLevelName,
                SizeCategory = request.SizeCategory,
                RuleSetId = template.RuleSetId,
                JudgeName = template.JudgeName,
            };

            Db.Classes.Add(newClass);

            try
            {
                await Db.SaveChangesAsync();
            }
            catch (DbUpdateException ex) when (ex.InnerException is PostgresException { SqlState: PostgresErrorCodes.UniqueViolation })
            {
                // Two requests adding the same size at once; the unique index lets only one through.
                return Conflict("This class already has that size.");
            }

            return StatusCode(StatusCodes.Status201Created, ClassDto.FromModel(newClass));
        }

        // Deleting is refused as soon as a class has entries (and so, results), see DeleteClassesAsync.
        [HttpDelete("classes/{id}")]
        public async Task<IActionResult> Delete(Guid id)
        {
            var classEntity = await GetOwnedClassAsync(id);
            if (classEntity is null)
            {
                return NotFound();
            }

            return await DeleteClassesAsync([classEntity]);
        }

        [HttpDelete("competitions/{competitionId}/classes/group")]
        public async Task<IActionResult> DeleteGroup(Guid competitionId, [FromQuery] Guid[] ids)
        {
            if (!await OwnsCompetition(competitionId))
            {
                return NotFound();
            }

            var distinctIds = ids.Distinct().ToList();
            if (distinctIds.Count == 0)
            {
                return BadRequest("At least one class id is required.");
            }

            var classes = await Db.Classes
                .Where(c => distinctIds.Contains(c.Id) && c.CompetitionId == competitionId)
                .ToListAsync();

            if (classes.Count != distinctIds.Count)
            {
                return NotFound();
            }

            var first = classes[0];
            var isOneGroup = classes.All(c =>
                c.Type == first.Type &&
                c.Level == first.Level &&
                string.Equals(c.CustomLevelName, first.CustomLevelName, StringComparison.OrdinalIgnoreCase));

            if (!isOneGroup)
            {
                return BadRequest("The classes must all have the same type and level.");
            }

            return await DeleteClassesAsync(classes);
        }

        private async Task<IActionResult> DeleteClassesAsync(List<Class> classes)
        {
            var classIds = classes.Select(c => c.Id).ToList();

            // Struck entries go with the class, so the organizer must have refunded their fees first; the page asks for that.
            if (await AnyActiveEntriesAsync(classIds))
            {
                return Conflict("A class with active entries cannot be deleted. Strike every entry first.");
            }

            await RemoveStruckEntriesAsync(classIds);
            Db.Classes.RemoveRange(classes);

            // EntriesVersion is a concurrency token, so an entry added or unstruck after the check above fails the save.
            if (!await TrySaveClassesAsync())
            {
                return Conflict(ClassChangedMessage);
            }

            return NoContent();
        }

        private async Task<bool> TrySaveClassesAsync()
        {
            try
            {
                await Db.SaveChangesAsync();
                return true;
            }
            catch (DbUpdateConcurrencyException)
            {
                return false;
            }
        }

        // Placements are recalculated from the rule set on every read, so a change would alter earlier results.
        private static bool WouldChangeLockedRuleSet(IReadOnlyCollection<Class> classes, Guid ruleSetId) =>
            classes.Any(c => c.RuleSetId != ruleSetId)
            && classes.Any(c => c.Status is ClassStatus.Started or ClassStatus.Finished);

        private static bool TryResolveCustomLevelName(ClassLevel level, string? requestedCustomLevelName, string currentCustomLevelName, out string customLevelName, out string? error)
        {
            error = null;

            if (level != ClassLevel.Annat)
            {
                customLevelName = "";
                return true;
            }

            if (requestedCustomLevelName is null)
            {
                customLevelName = currentCustomLevelName;
                return true;
            }

            customLevelName = requestedCustomLevelName.Trim();
            if (customLevelName.Length == 0)
            {
                error = "CustomLevelName is required when Level is Annat.";
                return false;
            }

            error = InputLimits.TooLong(customLevelName, InputLimits.CustomLevelName, "CustomLevelName");
            if (error is not null)
            {
                return false;
            }

            return true;
        }

        private async Task<bool> WouldDuplicateExistingClass(Class candidate, string customLevelName)
        {
            var normalizedCustomLevelName = customLevelName.ToUpper();

            return await Db.Classes.AnyAsync(c =>
                c.Id != candidate.Id &&
                c.CompetitionId == candidate.CompetitionId &&
                c.Type == candidate.Type &&
                c.Level == candidate.Level &&
                c.SizeCategory == candidate.SizeCategory &&
                c.CustomLevelName.ToUpper() == normalizedCustomLevelName);
        }
    }
}
