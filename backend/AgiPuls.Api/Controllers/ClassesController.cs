using AgiPuls.Api.Data;
using AgiPuls.Api.Models;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace AgiPuls.Api.Controllers
{
    [ApiController]
    [Authorize(Roles = "Admin")]
    [Route("api")]
    public class ClassesController(AgiPulsDbContext db) : ControllerBase
    {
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

        [HttpGet("competitions/{competitionId}/classes")]
        public async Task<ActionResult<IEnumerable<ClassDto>>> List(Guid competitionId)
        {
            if (!await OwnsCompetition(competitionId))
            {
                return NotFound();
            }

            var classes = await db.Classes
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

            if (!await db.RuleSets.AnyAsync(r => r.Id == request.RuleSetId))
            {
                return BadRequest("Unknown RuleSetId.");
            }

            var alreadyExists = await db.Classes.AnyAsync(c =>
                c.CompetitionId == competitionId &&
                c.Type == request.Type &&
                c.Level == request.Level &&
                c.CustomLevelName == customLevelName);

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

            db.Classes.AddRange(classes);
            await db.SaveChangesAsync();

            return classes.Select(ClassDto.FromModel).ToList();
        }

        [HttpPut("classes/{id}")]
        public async Task<ActionResult<ClassDto>> Update(Guid id, UpdateClassRequest request)
        {
            var classEntity = await db.Classes.SingleOrDefaultAsync(c => c.Id == id);
            if (classEntity is null || !await OwnsCompetition(classEntity.CompetitionId))
            {
                return NotFound();
            }

            var judgeName = (request.JudgeName ?? "").Trim();

            if (!await db.RuleSets.AnyAsync(r => r.Id == request.RuleSetId))
            {
                return BadRequest("Unknown RuleSetId.");
            }

            classEntity.JudgeName = judgeName;
            classEntity.RuleSetId = request.RuleSetId;

            if (classEntity.Level == ClassLevel.Annat && request.CustomLevelName is not null)
            {
                classEntity.CustomLevelName = request.CustomLevelName.Trim();
            }

            await db.SaveChangesAsync();

            return ClassDto.FromModel(classEntity);
        }

        private async Task<bool> OwnsCompetition(Guid competitionId) =>
            await db.Competitions.AnyAsync(c => c.Id == competitionId && c.OrganizerId == GetOrganizerId());

        private Guid GetOrganizerId() => Guid.Parse(User.FindFirst("OrganizerId")!.Value);
    }
}
