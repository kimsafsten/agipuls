using AgiPuls.Api.Data;
using AgiPuls.Api.Models;
using AgiPuls.Api.Scoring;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace AgiPuls.Api.Controllers
{
    // Read-only and open to anyone, so it has no [Authorize] and doesn't derive from the
    // organizer-scoped bases. Only the fields in the records below ever leave the API.
    [ApiController]
    [Route("api/public")]
    public class PublicController(AgiPulsDbContext db) : ControllerBase
    {
        public record PublicCompetitionDto(Guid Id, string Name, string Location, DateOnly Date, string ContactEmail);

        public record PublicClassDto(
            Guid Id, ClassType Type, ClassLevel Level, string CustomLevelName, SizeCategory SizeCategory,
            string JudgeName, ClassStatus Status);

        public record PublicCompetitionDetailsDto(
            PublicCompetitionDto Competition, IReadOnlyList<PublicClassDto> Classes);

        public record PublicClassInfoDto(
            ClassType Type, ClassLevel Level, string CustomLevelName, SizeCategory SizeCategory,
            string JudgeName, ClassStatus Status, int? CourseLength, decimal? ReferenceTime,
            Guid CompetitionId, string CompetitionName, bool TimeTaken);

        // Only ranked and disqualified runs are listed. Time and faults are only set for ranked ones.
        public record PublicResultEntryDto(
            Guid EntryId, int? StartNumber, string DogName, string DogBreed, string HandlerName,
            ScoreState State, int? Placement, decimal? TimeSeconds,
            decimal? CourseFaultPoints, decimal? TimeFaults, decimal? TotalFaults);

        public record PublicClassResultsDto(
            PublicClassInfoDto ClassInfo, IReadOnlyList<PublicResultEntryDto> Entries);

        [HttpGet("competitions")]
        public async Task<ActionResult<IEnumerable<PublicCompetitionDto>>> ListCompetitions() =>
            await db.Competitions
                .OrderByDescending(c => c.Date).ThenBy(c => c.Name)
                .Select(c => new PublicCompetitionDto(c.Id, c.Name, c.Location, c.Date, c.ContactEmail))
                .ToListAsync();

        // Lists only the classes that have results to show.
        [HttpGet("competitions/{competitionId}")]
        public async Task<ActionResult<PublicCompetitionDetailsDto>> GetCompetition(Guid competitionId)
        {
            var competition = await db.Competitions.SingleOrDefaultAsync(c => c.Id == competitionId);
            if (competition is null)
            {
                return NotFound();
            }

            var classes = await db.Classes
                .Where(c => c.CompetitionId == competitionId
                    && (c.Status == ClassStatus.Started || c.Status == ClassStatus.Finished))
                .OrderBy(c => c.Type).ThenBy(c => c.Level).ThenBy(c => c.CustomLevelName).ThenBy(c => c.SizeCategory)
                .Select(c => new PublicClassDto(
                    c.Id, c.Type, c.Level, c.CustomLevelName, c.SizeCategory, c.JudgeName, c.Status))
                .ToListAsync();

            return new PublicCompetitionDetailsDto(
                new PublicCompetitionDto(
                    competition.Id, competition.Name, competition.Location, competition.Date, competition.ContactEmail),
                classes);
        }

        [HttpGet("classes/{classId}/results")]
        public async Task<ActionResult<PublicClassResultsDto>> GetClassResults(Guid classId)
        {
            var classEntity = await db.Classes
                .Include(c => c.Competition)
                .Include(c => c.RuleSet)
                .SingleOrDefaultAsync(c => c.Id == classId);

            // A class that hasn't started answers like one that doesn't exist, so an
            // unpublished start order can't be read here.
            if (classEntity is null || classEntity.Status is not (ClassStatus.Started or ClassStatus.Finished))
            {
                return NotFound();
            }

            var entries = await db.Entries
                .Where(e => e.ClassId == classId)
                .Include(e => e.Dog).ThenInclude(d => d!.Handler)
                .Include(e => e.Result)
                .ToListAsync();

            var ruleSet = classEntity.RuleSet!;
            var timeTaken = !ruleSet.AllowNoTimeResults;
            var scores = PlacementCalculator.Calculate(entries, ruleSet, classEntity.ReferenceTime);

            // A run is public once it is over: dogs still waiting or running, and dogs that never
            // arrived, are left out. ScoreState is declared in display order: ranked first.
            var rows = entries
                .Where(e => scores.TryGetValue(e.Id, out var score)
                    && score.State is ScoreState.Ranked or ScoreState.Disqualified)
                .Select(e => ToRow(e, scores[e.Id], timeTaken))
                .OrderBy(r => r.State).ThenBy(r => r.Placement).ThenBy(r => r.StartNumber ?? int.MaxValue)
                .ToList();

            var classInfo = new PublicClassInfoDto(
                classEntity.Type, classEntity.Level, classEntity.CustomLevelName, classEntity.SizeCategory,
                classEntity.JudgeName, classEntity.Status, classEntity.CourseLength, classEntity.ReferenceTime,
                classEntity.CompetitionId, classEntity.Competition!.Name, timeTaken);

            return new PublicClassResultsDto(classInfo, rows);
        }

        private static PublicResultEntryDto ToRow(Entry entry, EntryScore score, bool timeTaken)
        {
            var ranked = score.State == ScoreState.Ranked;

            return new PublicResultEntryDto(
                entry.Id, entry.StartNumber, entry.Dog!.Name, entry.Dog.Breed, entry.Dog.Handler!.Name,
                score.State, score.Placement,
                ranked && timeTaken ? entry.Result!.TimeSeconds : null,
                ranked ? score.CourseFaultPoints : null,
                ranked ? score.TimeFaults : null,
                ranked ? score.TotalFaults : null);
        }
    }
}
