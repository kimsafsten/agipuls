using System.Globalization;
using AgiPuls.Api.Auth;
using AgiPuls.Api.Data;
using AgiPuls.Api.Models;
using AgiPuls.Api.Ordering;
using AgiPuls.Api.Scoring;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;

namespace AgiPuls.Api.Controllers
{
    // Read-only and open to anyone, so it is [AllowAnonymous] and doesn't derive from the
    // organizer-scoped bases. Only the fields in the records below ever leave the API.
    //
    // Answers may be reused for a few seconds, by the browser and by the server's response cache
    // (requests that carry an Authorization header are never cached). The results page polls
    // every 15 seconds, so this costs a spectator nothing and spares the database. Each client
    // address may ask a limited number of times a minute.
    [AllowAnonymous]
    [ApiController]
    [Route(PublicController.RoutePrefix)]
    [ResponseCache(Duration = PublicController.CacheSeconds, Location = ResponseCacheLocation.Any)]
    [EnableRateLimiting(RateLimitPolicies.Public)]
    public class PublicController(AgiPulsDbContext db, TimeProvider clock) : ControllerBase
    {
        // Program.cs matches this path to keep request headers away from the response cache.
        public const string RoutePrefix = "api/public";

        public const int CacheSeconds = 5;

        // How many dogs the results page shows as coming up.
        private const int UpNextCount = 3;

        public record PublicCompetitionDto(Guid Id, string Name, string Location, DateOnly Date, string ContactEmail);

        public record PublicClassDto(
            Guid Id, ClassType Type, ClassLevel Level, string CustomLevelName, SizeCategory SizeCategory,
            string JudgeName, ClassStatus Status);

        // ResultsMayChange tells the results page whether it is worth polling: see GetCompetition.
        public record PublicCompetitionDetailsDto(
            PublicCompetitionDto Competition, IReadOnlyList<PublicClassDto> Classes, bool ResultsMayChange);

        public record PublicClassInfoDto(
            ClassType Type, ClassLevel Level, string CustomLevelName, SizeCategory SizeCategory,
            string JudgeName, ClassStatus Status, int? CourseLength, decimal? ReferenceTime,
            Guid CompetitionId, string CompetitionName, bool TimeTaken, bool ResultsMayChange,
            AwardSetting Prize, AwardSetting Rosette);

        // Only ranked and disqualified runs are listed. Time and faults are only set for ranked ones.
        // HasPrize and HasRosette are only ever true once the class is finished.
        public record PublicResultEntryDto(
            Guid EntryId, int? StartNumber, string DogName, string DogBreed, string HandlerName,
            ScoreState State, int? Placement, decimal? TimeSeconds,
            decimal? CourseFaultPoints, decimal? TimeFaults, decimal? TotalFaults,
            bool HasPrize, bool HasRosette);

        // The only fields of a dog that has not run yet that ever leave the API.
        public record PublicUpNextEntryDto(Guid EntryId, int? StartNumber, string DogName, string HandlerName);

        // UpNext is the next dogs to run, in running order. LatestEntryId is the last dog in running
        // order with a finished run (it is one of Entries), or null if there is none. Both are empty
        // unless the class is running, see GetClassResults.
        public record PublicClassResultsDto(
            PublicClassInfoDto ClassInfo, IReadOnlyList<PublicResultEntryDto> Entries,
            IReadOnlyList<PublicUpNextEntryDto> UpNext, Guid? LatestEntryId);

        // The entry count covers every dog entered, whether or not the start order is published. Struck
        // entries are not counted.
        public record PublicEntryClassDto(
            Guid Id, ClassType Type, ClassLevel Level, string CustomLevelName, SizeCategory SizeCategory,
            string JudgeName, ClassStatus Status, int EntryCount);

        public record PublicCompetitionEntryClassesDto(
            PublicCompetitionDto Competition, IReadOnlyList<PublicEntryClassDto> Classes);

        public record PublicStartListClassInfoDto(
            ClassType Type, ClassLevel Level, string CustomLevelName, SizeCategory SizeCategory,
            string JudgeName, ClassStatus Status, Guid CompetitionId, string CompetitionName);

        // StartNumber is null until the start list is published.
        public record PublicStartListEntryDto(
            Guid EntryId, int? StartNumber, string DogName, string DogBreed, string HandlerName, bool IsStruck);

        public record PublicStartListDto(
            PublicStartListClassInfoDto ClassInfo, bool StartListPublished,
            IReadOnlyList<PublicStartListEntryDto> Entries);

        // Competitions that are today or later, the soonest first: entry lists and start lists.
        [HttpGet("competitions")]
        public async Task<ActionResult<IEnumerable<PublicCompetitionDto>>> ListCompetitions()
        {
            var today = Today();
            return await db.Competitions
                .Where(c => c.Date >= today)
                .OrderBy(c => c.Date).ThenBy(c => c.Name)
                .Select(c => new PublicCompetitionDto(c.Id, c.Name, c.Location, c.Date, c.ContactEmail))
                .ToListAsync();
        }

        // The competitions that run today: the start page links straight to their start lists
        // and results.
        [HttpGet("competitions/today")]
        public async Task<ActionResult<IEnumerable<PublicCompetitionDto>>> ListTodaysCompetitions()
        {
            var today = Today();
            return await db.Competitions
                .Where(c => c.Date == today)
                .OrderBy(c => c.Name)
                .Select(c => new PublicCompetitionDto(c.Id, c.Name, c.Location, c.Date, c.ContactEmail))
                .ToListAsync();
        }

        // Competitions that are today or earlier, the latest first: results. Today is in both
        // lists, since a competition has a start list and results on the same day.
        [HttpGet("results")]
        public async Task<ActionResult<IEnumerable<PublicCompetitionDto>>> ListResultCompetitions()
        {
            var today = Today();
            return await db.Competitions
                .Where(c => c.Date <= today)
                .OrderByDescending(c => c.Date).ThenBy(c => c.Name)
                .Select(c => new PublicCompetitionDto(c.Id, c.Name, c.Location, c.Date, c.ContactEmail))
                .ToListAsync();
        }

        // Every class, whatever its status, so the entries can be seen before the competition.
        [HttpGet("competitions/{competitionId}/classes")]
        public async Task<ActionResult<PublicCompetitionEntryClassesDto>> GetCompetitionClasses(Guid competitionId)
        {
            var competition = await db.Competitions.SingleOrDefaultAsync(c => c.Id == competitionId);
            if (competition is null)
            {
                return NotFound();
            }

            var classes = await db.Classes
                .Where(c => c.CompetitionId == competitionId)
                .OrderBy(c => c.Type).ThenBy(c => c.Level).ThenBy(c => c.CustomLevelName).ThenBy(c => c.SizeCategory)
                .Select(c => new PublicEntryClassDto(
                    c.Id, c.Type, c.Level, c.CustomLevelName, c.SizeCategory, c.JudgeName, c.Status,
                    db.Entries.Count(e => e.ClassId == c.Id && !e.IsStruck)))
                .ToListAsync();

            return new PublicCompetitionEntryClassesDto(
                new PublicCompetitionDto(
                    competition.Id, competition.Name, competition.Location, competition.Date, competition.ContactEmail),
                classes);
        }

        // Before the start list is published the entries are listed alphabetically and without
        // start numbers: the order may already have been generated, and it must stay hidden until
        // the organizer publishes it. After that it is the running order, as the admin sees it.
        [HttpGet("classes/{classId}/start-list")]
        public async Task<ActionResult<PublicStartListDto>> GetStartList(Guid classId)
        {
            var classEntity = await db.Classes
                .Include(c => c.Competition)
                .SingleOrDefaultAsync(c => c.Id == classId);
            if (classEntity is null)
            {
                return NotFound();
            }

            var entries = await db.Entries
                .Where(e => e.ClassId == classId)
                .Include(e => e.Dog).ThenInclude(d => d!.Handler)
                .ToListAsync();

            var published = classEntity.Status != ClassStatus.Draft;

            // The page leads with the dog's name, so that is what the alphabetical order follows.
            var ordered = published
                ? RunningOrderMover.InRunningOrder(entries)
                : entries.OrderBy(e => e.Dog!.Name, Swedish).ThenBy(e => e.Dog!.Handler!.Name, Swedish).ToList();

            var rows = ordered
                .Select(e => new PublicStartListEntryDto(
                    e.Id, published ? e.StartNumber : null, e.Dog!.Name, e.Dog.Breed, e.Dog.Handler!.Name, e.IsStruck))
                .ToList();

            var classInfo = new PublicStartListClassInfoDto(
                classEntity.Type, classEntity.Level, classEntity.CustomLevelName, classEntity.SizeCategory,
                classEntity.JudgeName, classEntity.Status, classEntity.CompetitionId, classEntity.Competition!.Name);

            return new PublicStartListDto(classInfo, published, rows);
        }

        // Lists only the classes that have results to show: started or finished, with at least one entry
        // that is not struck (the same count as the entry count of the class list). A class without
        // entries has nothing to show and is left out, even if the secretariat has finished it; it
        // appears if an entry arrives later. The competition page applies the same rule to its
        // "Resultat" button (hasResults in competitions/[id]/page.tsx): keep the two in step.
        //
        // ResultsMayChange is true while a class that is not Finished remains, hidden ones included:
        // it may still start, and a competition without classes may still get some. It is false once
        // every class is finished, and for a competition that ended before yesterday, so an abandoned
        // draft doesn't keep every open page polling forever.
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
                    && (c.Status == ClassStatus.Started || c.Status == ClassStatus.Finished)
                    && db.Entries.Any(e => e.ClassId == c.Id && !e.IsStruck))
                .OrderBy(c => c.Type).ThenBy(c => c.Level).ThenBy(c => c.CustomLevelName).ThenBy(c => c.SizeCategory)
                .Select(c => new PublicClassDto(
                    c.Id, c.Type, c.Level, c.CustomLevelName, c.SizeCategory, c.JudgeName, c.Status))
                .ToListAsync();

            var statuses = await db.Classes
                .Where(c => c.CompetitionId == competitionId)
                .Select(c => c.Status)
                .Distinct()
                .ToListAsync();
            var resultsMayChange = IsRecent(competition.Date)
                && (statuses.Count == 0 || statuses.Any(s => s != ClassStatus.Finished));

            return new PublicCompetitionDetailsDto(
                new PublicCompetitionDto(
                    competition.Id, competition.Name, competition.Location, competition.Date, competition.ContactEmail),
                classes, resultsMayChange);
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

            // The awards follow the final result, so none are given while the class is still running.
            var finished = classEntity.Status == ClassStatus.Finished;
            var prizes = finished ? AwardCalculator.Awarded(scores, classEntity.Prize) : new HashSet<Guid>();
            var rosettes = finished ? AwardCalculator.Awarded(scores, classEntity.Rosette) : new HashSet<Guid>();

            // A run is public once it is over: dogs still waiting or running, and dogs that never
            // arrived, are left out. ScoreState is declared in display order: ranked first.
            var rows = entries
                .Where(e => IsOver(scores, e))
                .Select(e => ToRow(e, scores[e.Id], timeTaken, prizes.Contains(e.Id), rosettes.Contains(e.Id)))
                .OrderBy(r => r.State).ThenBy(r => r.Placement).ThenBy(r => r.StartNumber ?? int.MaxValue)
                .ToList();

            // A class left Started on an old competition is a forgotten one: nobody is scoring it.
            var running = classEntity.Status == ClassStatus.Started && IsRecent(classEntity.Competition!.Date);

            var classInfo = new PublicClassInfoDto(
                classEntity.Type, classEntity.Level, classEntity.CustomLevelName, classEntity.SizeCategory,
                classEntity.JudgeName, classEntity.Status, classEntity.CourseLength, classEntity.ReferenceTime,
                classEntity.CompetitionId, classEntity.Competition!.Name, timeTaken, running,
                classEntity.Prize, classEntity.Rosette);

            if (!running)
            {
                return new PublicClassResultsDto(classInfo, rows, [], null);
            }

            // Position in the running order, not start number: a dog that was moved runs when it is
            // moved to. Nobody has to say who is on course: dogs that are scored or absent are skipped.
            var inOrder = RunningOrderMover.InRunningOrder(entries);
            var upNext = inOrder
                .Where(e => scores.TryGetValue(e.Id, out var score) && score.State == ScoreState.Unscored)
                .Take(UpNextCount)
                .Select(e => new PublicUpNextEntryDto(e.Id, e.StartNumber, e.Dog!.Name, e.Dog.Handler!.Name))
                .ToList();
            var latest = inOrder.LastOrDefault(e => IsOver(scores, e));

            return new PublicClassResultsDto(classInfo, rows, upNext, latest?.Id);
        }

        // A run is over once it is ranked or disqualified.
        private static bool IsOver(IReadOnlyDictionary<Guid, EntryScore> scores, Entry entry) =>
            scores.TryGetValue(entry.Id, out var score)
            && score.State is ScoreState.Ranked or ScoreState.Disqualified;

        private static readonly StringComparer Swedish = StringComparer.Create(new CultureInfo("sv-SE"), ignoreCase: true);

        // Today or yesterday: yesterday still counts, since a class can run past midnight.
        private bool IsRecent(DateOnly competitionDate) => competitionDate >= Today().AddDays(-1);

        private DateOnly Today() => DateOnly.FromDateTime(clock.GetLocalNow().DateTime);

        private static PublicResultEntryDto ToRow(
            Entry entry, EntryScore score, bool timeTaken, bool hasPrize, bool hasRosette)
        {
            var ranked = score.State == ScoreState.Ranked;

            return new PublicResultEntryDto(
                entry.Id, entry.StartNumber, entry.Dog!.Name, entry.Dog.Breed, entry.Dog.Handler!.Name,
                score.State, score.Placement,
                ranked && timeTaken ? entry.Result!.TimeSeconds : null,
                ranked ? score.CourseFaultPoints : null,
                ranked ? score.TimeFaults : null,
                ranked ? score.TotalFaults : null,
                hasPrize, hasRosette);
        }
    }
}
