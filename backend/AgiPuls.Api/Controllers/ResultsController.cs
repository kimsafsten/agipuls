using System.Text.Json.Serialization;
using AgiPuls.Api.Data;
using AgiPuls.Api.Models;
using AgiPuls.Api.Scoring;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace AgiPuls.Api.Controllers
{
    // Both roles, so not a SecretaryControllerBase: its requirement would still apply on top of
    // this one. Which of them may edit a class depends on its status, see ScoringStatus.
    [Route("api")]
    [Authorize(Roles = "Admin,Secretary")]
    public class ResultsController(AgiPulsDbContext db, TimeProvider timeProvider) : OrganizerScopedControllerBase(db)
    {
        private const int RunsBeforeReferenceTimeIsDue = 5;
        private const int MaxDeltaAttempts = 5;
        private const string ChangedByOthersMessage = "The result was changed by someone else. Reload and try again.";
        private const string NotArrivedMessage = "The dog has not arrived. Mark it as arrived before recording a result.";

        public record ResultClassInfoDto(
            ClassType Type,
            ClassLevel Level,
            string CustomLevelName,
            SizeCategory SizeCategory,
            string JudgeName,
            ClassStatus Status,
            int? CourseLength,
            decimal? ReferenceTime,
            Guid CompetitionId,
            string CompetitionName,
            bool RefusalCounts,
            int? MaxRefusalsBeforeDQ,
            bool AllowNoTimeResults,
            bool UsesReferenceTime,
            bool ReferenceTimeConfirmed,
            bool ReferenceTimeDue);

        public record ResultDto(
            int Refusals,
            int CourseFaults,
            decimal? TimeSeconds,
            bool IsDisqualified,
            bool IsCompleted,
            AttendanceStatus AttendanceStatus,
            string RowVersion)
        {
            public static ResultDto FromModel(Result r) => new(
                r.Refusals, r.CourseFaults, r.TimeSeconds, r.IsDisqualified, r.IsCompleted,
                r.AttendanceStatus, Convert.ToBase64String(r.RowVersion));
        }

        // Calculated from the class's RuleSet on every read, never stored.
        public record ScoreDto(
            decimal CourseFaultPoints, decimal TimeFaults, decimal TotalFaults, int? Placement, ScoreState State)
        {
            public static ScoreDto FromScore(EntryScore s) =>
                new(s.CourseFaultPoints, s.TimeFaults, s.TotalFaults, s.Placement, s.State);
        }

        // Result and Score are null until the class has been started.
        public record ResultEntryDto(
            Guid EntryId, int? StartNumber, string DogName, string DogBreed, string HandlerName,
            ResultDto? Result, ScoreDto? Score, bool IsStruck);

        public record ClassResultsDto(ResultClassInfoDto ClassInfo, IReadOnlyList<ResultEntryDto> Entries);

        public record DeltaRequest([property: JsonRequired] int Delta);

        public record SetDisqualifiedRequest([property: JsonRequired] bool IsDisqualified, string RowVersion);

        public record SetTimeRequest(decimal? TimeSeconds, string RowVersion);

        public record SetCompletedRequest([property: JsonRequired] bool IsCompleted, string RowVersion);

        public record SetAttendanceRequest([property: JsonRequired] AttendanceStatus AttendanceStatus, string RowVersion);

        [HttpGet("classes/{classId}/results")]
        public async Task<ActionResult<ClassResultsDto>> GetClassResults(Guid classId)
        {
            var classEntity = await GetOwnedClassAsync(classId);
            if (classEntity is null)
            {
                return NotFound();
            }

            var ruleSet = await Db.RuleSets.SingleAsync(r => r.Id == classEntity.RuleSetId);

            var entries = await Db.Entries
                .Where(e => e.ClassId == classId)
                .Include(e => e.Dog).ThenInclude(d => d!.Handler)
                .Include(e => e.Result)
                .ToListAsync();

            var scores = PlacementCalculator.Calculate(entries, ruleSet, classEntity.ReferenceTime);

            // Ranked means completed, not disqualified and there, which is what counts.
            var referenceTimeDue = classEntity.Status == ClassStatus.Started
                && ruleSet.UsesReferenceTime
                && !classEntity.ReferenceTimeConfirmed
                && scores.Values.Count(s => s.State == ScoreState.Ranked) >= RunsBeforeReferenceTimeIsDue;

            var classInfo = new ResultClassInfoDto(
                classEntity.Type, classEntity.Level, classEntity.CustomLevelName, classEntity.SizeCategory,
                classEntity.JudgeName, classEntity.Status, classEntity.CourseLength, classEntity.ReferenceTime,
                classEntity.CompetitionId, classEntity.Competition!.Name,
                ruleSet.RefusalCounts, ruleSet.MaxRefusalsBeforeDQ, ruleSet.AllowNoTimeResults,
                ruleSet.UsesReferenceTime, classEntity.ReferenceTimeConfirmed, referenceTimeDue);

            // A finished class no longer lists the entries that didn't show up. Their rows stay in
            // the database; they are only left out of what is returned. The admin still sees them,
            // to be able to correct one that was marked by mistake.
            var visibleEntries = classEntity.Status == ClassStatus.Finished && !IsAdmin
                ? entries.Where(e => e.Result?.AttendanceStatus != AttendanceStatus.NotArrived)
                : entries;

            var entryDtos = visibleEntries
                .OrderBy(e => e.RunningOrder ?? int.MaxValue)
                .Select(e => new ResultEntryDto(
                    e.Id, e.StartNumber, e.Dog!.Name, e.Dog.Breed, e.Dog.Handler!.Name,
                    e.Result is null ? null : ResultDto.FromModel(e.Result),
                    scores.TryGetValue(e.Id, out var score) ? ScoreDto.FromScore(score) : null,
                    e.IsStruck))
                .ToList();

            return new ClassResultsDto(classInfo, entryDtos);
        }

        [HttpPost("entries/{entryId}/result/refusals")]
        public Task<ActionResult<ResultDto>> AdjustRefusals(Guid entryId, DeltaRequest request) =>
            ApplyDeltaAsync(
                entryId, request, r => r.Refusals, (r, value) => r.Refusals = value,
                (r, ruleSet, oldCount, newCount) =>
                    ApplyAutoDisqualification(r, ruleSet.MaxRefusalsBeforeDQ, oldCount, newCount));

        [HttpPost("entries/{entryId}/result/course-faults")]
        public Task<ActionResult<ResultDto>> AdjustCourseFaults(Guid entryId, DeltaRequest request) =>
            ApplyDeltaAsync(entryId, request, r => r.CourseFaults, (r, value) => r.CourseFaults = value);

        [HttpPut("entries/{entryId}/result/disqualified")]
        public async Task<ActionResult<ResultDto>> SetDisqualified(Guid entryId, SetDisqualifiedRequest request)
        {
            var (result, ruleSet, error) = await LoadEditableResultAsync(entryId, request.RowVersion);
            if (error is not null)
            {
                return error;
            }

            // At the refusal limit the disqualification follows from the rules, so there is no override:
            // a count that is wrong is lowered instead, which clears it (see ApplyAutoDisqualification).
            if (!request.IsDisqualified
                && ruleSet!.MaxRefusalsBeforeDQ is { } max && result!.Refusals >= max)
            {
                return Conflict("The disqualification follows from the refusals. Lower the count instead.");
            }

            if (request.IsDisqualified && IsNotArrived(result!))
            {
                return Conflict(NotArrivedMessage);
            }

            result!.IsDisqualified = request.IsDisqualified;
            return await SaveAsync(result);
        }

        [HttpPut("entries/{entryId}/result/time")]
        public async Task<ActionResult<ResultDto>> SetTime(Guid entryId, SetTimeRequest request)
        {
            if (request.TimeSeconds is { } time && !Seconds.IsValid(time))
            {
                return BadRequest("TimeSeconds must be positive, at most 999.99, with at most two decimals.");
            }

            var (result, ruleSet, error) = await LoadEditableResultAsync(entryId, request.RowVersion);
            if (error is not null)
            {
                return error;
            }

            if (request.TimeSeconds is not null && IsNotArrived(result!))
            {
                return Conflict(NotArrivedMessage);
            }

            result!.TimeSeconds = request.TimeSeconds;

            // Setting the time is the last thing done once the dog is over the finish line, so it
            // marks the run as completed (and clearing it reopens it). Rule sets that take no time
            // use SetCompleted instead, and a time entered there doesn't change the state.
            if (!ruleSet!.AllowNoTimeResults)
            {
                result.IsCompleted = request.TimeSeconds is not null;
            }

            return await SaveAsync(result);
        }

        [HttpPut("entries/{entryId}/result/completed")]
        public async Task<ActionResult<ResultDto>> SetCompleted(Guid entryId, SetCompletedRequest request)
        {
            var (result, ruleSet, error) = await LoadEditableResultAsync(entryId, request.RowVersion);
            if (error is not null)
            {
                return error;
            }

            // Rule sets that take a time complete the run by saving the time (see SetTime); letting
            // this endpoint complete a run without a time would rank it first with zero faults.
            if (!ruleSet!.AllowNoTimeResults)
            {
                return BadRequest("This rule set requires a time; the run is completed by saving the time.");
            }

            if (request.IsCompleted && IsNotArrived(result!))
            {
                return Conflict(NotArrivedMessage);
            }

            result!.IsCompleted = request.IsCompleted;
            return await SaveAsync(result);
        }

        [HttpPut("entries/{entryId}/result/attendance")]
        public async Task<ActionResult<ResultDto>> SetAttendance(Guid entryId, SetAttendanceRequest request)
        {
            if (!Enum.IsDefined(request.AttendanceStatus))
            {
                return BadRequest("Unknown AttendanceStatus.");
            }

            var (result, _, error) = await LoadEditableResultAsync(entryId, request.RowVersion);
            if (error is not null)
            {
                return error;
            }

            // A run with a result took place, so the dog was there.
            if (request.AttendanceStatus == AttendanceStatus.NotArrived
                && (result!.IsCompleted || result.IsDisqualified))
            {
                return Conflict("The run has a result, so the dog can't be marked as not arrived.");
            }

            result!.AttendanceStatus = request.AttendanceStatus;
            return await SaveAsync(result);
        }

        // Counters are relative (+1/-1) and need no RowVersion from the client. Each attempt
        // re-reads the current value, and if another request saved in between (Result.RowVersion
        // is a concurrency token, so our UPDATE would affect 0 rows) the delta is re-applied to
        // the fresh value. That way two devices tapping "+" at the same moment both count.
        private async Task<ActionResult<ResultDto>> ApplyDeltaAsync(
            Guid entryId, DeltaRequest request, Func<Result, int> get, Action<Result, int> set,
            Action<Result, RuleSet, int, int>? afterChange = null)
        {
            if (request.Delta is not (1 or -1))
            {
                return BadRequest("Delta must be 1 or -1.");
            }

            for (var attempt = 1; attempt <= MaxDeltaAttempts; attempt++)
            {
                var (result, ruleSet, error) = await LoadEditableResultAsync(entryId);
                if (error is not null)
                {
                    return error;
                }

                if (request.Delta > 0 && IsNotArrived(result!))
                {
                    return Conflict(NotArrivedMessage);
                }

                var previous = get(result!);
                var updated = previous + request.Delta;
                if (updated < 0)
                {
                    return Conflict("The count cannot go below zero.");
                }

                set(result!, updated);
                afterChange?.Invoke(result!, ruleSet!, previous, updated);
                if (await TrySaveAsync())
                {
                    return ResultDto.FromModel(result!);
                }

                // Drop the stale tracked entities so the next attempt reads the current rows.
                Db.ChangeTracker.Clear();
            }

            return Conflict(ChangedByOthersMessage);
        }

        // Nothing can be added to the result of a dog that isn't there. Undoing stays possible, so that
        // a run that already has both can be fixed.
        private static bool IsNotArrived(Result result) => result.AttendanceStatus == AttendanceStatus.NotArrived;

        // Reaching the threshold sets IsDisqualified. Dropping back below it (an undone tap)
        // clears it again. IsDisqualified is a single flag, so a manual disqualification on a
        // dog sitting exactly at the threshold is cleared by that same "-" tap too.
        private static void ApplyAutoDisqualification(Result result, int? maxRefusals, int oldCount, int newCount)
        {
            if (maxRefusals is not { } max)
            {
                return;
            }

            if (newCount >= max)
            {
                result.IsDisqualified = true;
            }
            else if (oldCount >= max)
            {
                result.IsDisqualified = false;
            }
        }

        // Returns the tracked Result and the class's RuleSet, or the error to send back: 404 if the entry isn't in one
        // of this organizer's classes, 409 if the class isn't in the caller's ScoringStatus, 423 if another
        // device holds the class, 400/409 for a malformed/stale RowVersion when one is required.
        private async Task<(Result? Result, RuleSet? RuleSet, ActionResult? Error)> LoadEditableResultAsync(
            Guid entryId, string? expectedRowVersion = null)
        {
            var organizerId = GetOrganizerId();
            var loaded = await (
                from e in Db.Entries
                where e.Id == entryId
                join c in Db.Classes on e.ClassId equals c.Id
                join comp in Db.Competitions on c.CompetitionId equals comp.Id
                join rs in Db.RuleSets on c.RuleSetId equals rs.Id
                where comp.OrganizerId == organizerId
                select new { Class = c, RuleSet = rs, e.IsStruck }).SingleOrDefaultAsync();
            var classEntity = loaded?.Class;
            if (classEntity is null)
            {
                return (null, null, NotFound());
            }

            if (classEntity.Status != ScoringStatus)
            {
                return (null, null, Conflict(IsAdmin
                    ? "The admin can only correct results in a finished class."
                    : "Results can only be edited while the class is started."));
            }

            if (loaded!.IsStruck)
            {
                return (null, null, Conflict("The entry has been struck. Results can't be recorded for it."));
            }

            if (await RefuseIfLockedByOtherAsync(classEntity.Id, timeProvider.GetUtcNow()) is { } locked)
            {
                return (null, null, locked);
            }

            // Class.Status is a concurrency token. Marking it modified (to the same value) makes
            // the save also check it, so a result can't slip in after the class has been finished
            // between this check and the save.
            Db.Entry(classEntity).Property(c => c.Status).IsModified = true;

            var result = await Db.Results.SingleOrDefaultAsync(r => r.EntryId == entryId);
            if (result is null)
            {
                return (null, null, NotFound());
            }

            if (expectedRowVersion is not null)
            {
                byte[] expected;
                try
                {
                    expected = Convert.FromBase64String(expectedRowVersion);
                }
                catch (FormatException)
                {
                    return (null, null, BadRequest("RowVersion is not valid base64."));
                }

                if (!expected.AsSpan().SequenceEqual(result.RowVersion))
                {
                    return (null, null, Conflict(ChangedByOthersMessage));
                }
            }

            return (result, loaded!.RuleSet, null);
        }

        private async Task<ActionResult<ResultDto>> SaveAsync(Result result) =>
            await TrySaveAsync() ? ResultDto.FromModel(result) : Conflict(ChangedByOthersMessage);

        // False if a concurrent request changed this Result (its RowVersion) or moved the class
        // to another status between our load and this save.
        private async Task<bool> TrySaveAsync()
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
    }
}
