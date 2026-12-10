using AgiPuls.Api.Data;
using AgiPuls.Api.Models;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace AgiPuls.Api.Controllers
{
    [Route("api")]
    public class ClassesController(AgiPulsDbContext db) : AdminControllerBase(db)
    {
        private const string ClassChangedMessage = "The class changed while it was being saved. Try again.";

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

        public record CreateClassGroupRequest(ClassType Type, ClassLevel Level, string? CustomLevelName, Guid RuleSetId, string? JudgeName);

        public record UpdateClassRequest(Guid RuleSetId, string? JudgeName, string? CustomLevelName);

        public record UpdateClassGroupRequest(IReadOnlyList<Guid> Ids, Guid RuleSetId, string? JudgeName, string? CustomLevelName);

        [HttpGet("competitions/{competitionId}/classes")]
        public async Task<ActionResult<IEnumerable<ClassDto>>> List(Guid competitionId)
        {
            if (!await OwnsCompetition(competitionId))
            {
                return NotFound();
            }

            var classes = await Db.Classes
                .Where(c => c.CompetitionId == competitionId)
                .OrderBy(c => c.Type).ThenBy(c => c.Level).ThenBy(c => c.SizeCategory)
                .Select(c => ClassDto.FromModel(c))
                .ToListAsync();

            return classes;
        }

        [HttpPost("competitions/{competitionId}/classes")]
        public async Task<ActionResult<IEnumerable<ClassDto>>> CreateGroup(Guid competitionId, CreateClassGroupRequest request)
        {
            if (!await OwnsCompetition(competitionId))
            {
                return NotFound();
            }

            var customLevelName = request.Level == ClassLevel.Annat ? (request.CustomLevelName ?? "").Trim() : "";

            if (request.Level == ClassLevel.Annat && customLevelName.Length == 0)
            {
                return BadRequest("CustomLevelName is required when Level is Annat.");
            }

            var judgeName = (request.JudgeName ?? "").Trim();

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

            if (!await Db.RuleSets.AnyAsync(r => r.Id == request.RuleSetId))
            {
                return BadRequest("Unknown RuleSetId.");
            }

            if (!TryResolveCustomLevelName(classEntity.Level, request.CustomLevelName, classEntity.CustomLevelName, out var customLevelName, out var levelNameError))
            {
                return BadRequest(levelNameError);
            }

            if (await WouldDuplicateExistingClass(classEntity, customLevelName))
            {
                return Conflict("A class with this type and level already exists for this competition.");
            }

            classEntity.JudgeName = (request.JudgeName ?? "").Trim();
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

            var judgeName = (request.JudgeName ?? "").Trim();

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
