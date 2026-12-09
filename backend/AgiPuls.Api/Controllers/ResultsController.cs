using AgiPuls.Api.Data;
using AgiPuls.Api.Models;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace AgiPuls.Api.Controllers
{
    [Route("api")]
    public class ResultsController(AgiPulsDbContext db) : SecretaryControllerBase(db)
    {
        private const decimal MaxTimeSeconds = 9999.99m; // Result.TimeSeconds is decimal(6,2)
        private const int MaxDeltaAttempts = 5;
        private const string ChangedByOthersMessage = "The result was changed by someone else. Reload and try again.";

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
            bool AllowNoTimeResults);

        public record ResultDto(
            int Refusals,
            int CourseFaults,
            decimal? TimeSeconds,
            bool IsDisqualified,
            AttendanceStatus AttendanceStatus,
            string RowVersion)
        {
            public static ResultDto FromModel(Result r) => new(
                r.Refusals, r.CourseFaults, r.TimeSeconds, r.IsDisqualified,
                r.AttendanceStatus, Convert.ToBase64String(r.RowVersion));
        }

        // Result is null until the class has been started.
        public record ResultEntryDto(
            Guid EntryId, int? StartNumber, string DogName, string DogBreed, string HandlerName, ResultDto? Result);

        public record ClassResultsDto(ResultClassInfoDto ClassInfo, IReadOnlyList<ResultEntryDto> Entries);

        public record DeltaRequest(int Delta);

        public record SetDisqualifiedRequest(bool IsDisqualified, string RowVersion);

        public record SetTimeRequest(decimal? TimeSeconds, string RowVersion);

        public record SetAttendanceRequest(AttendanceStatus AttendanceStatus, string RowVersion);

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

            var classInfo = new ResultClassInfoDto(
                classEntity.Type, classEntity.Level, classEntity.CustomLevelName, classEntity.SizeCategory,
                classEntity.JudgeName, classEntity.Status, classEntity.CourseLength, classEntity.ReferenceTime,
                classEntity.CompetitionId, classEntity.Competition!.Name,
                ruleSet.RefusalCounts, ruleSet.MaxRefusalsBeforeDQ, ruleSet.AllowNoTimeResults);

            // A finished class no longer lists the entries that didn't show up. Their rows stay in
            // the database; they are only left out of what is returned.
            var visibleEntries = classEntity.Status == ClassStatus.Finished
                ? entries.Where(e => e.Result?.AttendanceStatus != AttendanceStatus.NotArrived)
                : entries;

            var entryDtos = visibleEntries
                .OrderBy(e => e.StartNumber ?? int.MaxValue)
                .Select(e => new ResultEntryDto(
                    e.Id, e.StartNumber, e.Dog!.Name, e.Dog.Breed, e.Dog.Handler!.Name,
                    e.Result is null ? null : ResultDto.FromModel(e.Result)))
                .ToList();

            return new ClassResultsDto(classInfo, entryDtos);
        }

        [HttpPost("entries/{entryId}/result/refusals")]
        public Task<ActionResult<ResultDto>> AdjustRefusals(Guid entryId, DeltaRequest request) =>
            ApplyDeltaAsync(entryId, request, r => r.Refusals, (r, value) => r.Refusals = value);

        [HttpPost("entries/{entryId}/result/course-faults")]
        public Task<ActionResult<ResultDto>> AdjustCourseFaults(Guid entryId, DeltaRequest request) =>
            ApplyDeltaAsync(entryId, request, r => r.CourseFaults, (r, value) => r.CourseFaults = value);

        [HttpPut("entries/{entryId}/result/disqualified")]
        public async Task<ActionResult<ResultDto>> SetDisqualified(Guid entryId, SetDisqualifiedRequest request)
        {
            var (result, error) = await LoadEditableResultAsync(entryId, request.RowVersion);
            if (error is not null)
            {
                return error;
            }

            result!.IsDisqualified = request.IsDisqualified;
            return await SaveAsync(result);
        }

        [HttpPut("entries/{entryId}/result/time")]
        public async Task<ActionResult<ResultDto>> SetTime(Guid entryId, SetTimeRequest request)
        {
            if (request.TimeSeconds is { } time
                && (time <= 0 || time > MaxTimeSeconds || decimal.Round(time, 2) != time))
            {
                return BadRequest("TimeSeconds must be positive, at most 9999.99, with at most two decimals.");
            }

            var (result, error) = await LoadEditableResultAsync(entryId, request.RowVersion);
            if (error is not null)
            {
                return error;
            }

            result!.TimeSeconds = request.TimeSeconds;
            return await SaveAsync(result);
        }

        [HttpPut("entries/{entryId}/result/attendance")]
        public async Task<ActionResult<ResultDto>> SetAttendance(Guid entryId, SetAttendanceRequest request)
        {
            if (!Enum.IsDefined(request.AttendanceStatus))
            {
                return BadRequest("Unknown AttendanceStatus.");
            }

            var (result, error) = await LoadEditableResultAsync(entryId, request.RowVersion);
            if (error is not null)
            {
                return error;
            }

            result!.AttendanceStatus = request.AttendanceStatus;
            return await SaveAsync(result);
        }

        // Counters are relative (+1/-1) and need no RowVersion from the client. Each attempt
        // re-reads the current value, and if another request saved in between (Result.RowVersion
        // is a concurrency token, so our UPDATE would affect 0 rows) the delta is re-applied to
        // the fresh value. That way two devices tapping "+" at the same moment both count.
        private async Task<ActionResult<ResultDto>> ApplyDeltaAsync(
            Guid entryId, DeltaRequest request, Func<Result, int> get, Action<Result, int> set)
        {
            if (request.Delta is not (1 or -1))
            {
                return BadRequest("Delta must be 1 or -1.");
            }

            for (var attempt = 1; attempt <= MaxDeltaAttempts; attempt++)
            {
                var (result, error) = await LoadEditableResultAsync(entryId);
                if (error is not null)
                {
                    return error;
                }

                var updated = get(result!) + request.Delta;
                if (updated < 0)
                {
                    return Conflict("The count cannot go below zero.");
                }

                set(result!, updated);
                if (await TrySaveAsync())
                {
                    return ResultDto.FromModel(result!);
                }

                // Drop the stale tracked entities so the next attempt reads the current rows.
                Db.ChangeTracker.Clear();
            }

            return Conflict(ChangedByOthersMessage);
        }

        // Returns the tracked Result, or the error to send back: 404 if the entry isn't in one
        // of this organizer's classes, 409 if the class isn't Started (not started yet, or
        // Finished and locked), 400/409 for a malformed/stale RowVersion when one is required.
        private async Task<(Result? Result, ActionResult? Error)> LoadEditableResultAsync(
            Guid entryId, string? expectedRowVersion = null)
        {
            var organizerId = GetOrganizerId();
            var classEntity = await (
                from e in Db.Entries
                where e.Id == entryId
                join c in Db.Classes on e.ClassId equals c.Id
                join comp in Db.Competitions on c.CompetitionId equals comp.Id
                where comp.OrganizerId == organizerId
                select c).SingleOrDefaultAsync();
            if (classEntity is null)
            {
                return (null, NotFound());
            }

            if (classEntity.Status != ClassStatus.Started)
            {
                return (null, Conflict("Results can only be edited while the class is started."));
            }

            // Class.Status is a concurrency token. Marking it modified (to the same value) makes
            // the save also check it, so a result can't slip in after the class has been finished
            // between this check and the save.
            Db.Entry(classEntity).Property(c => c.Status).IsModified = true;

            var result = await Db.Results.SingleOrDefaultAsync(r => r.EntryId == entryId);
            if (result is null)
            {
                return (null, NotFound());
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
                    return (null, BadRequest("RowVersion is not valid base64."));
                }

                if (!expected.AsSpan().SequenceEqual(result.RowVersion))
                {
                    return (null, Conflict(ChangedByOthersMessage));
                }
            }

            return (result, null);
        }

        private async Task<ActionResult<ResultDto>> SaveAsync(Result result) =>
            await TrySaveAsync() ? ResultDto.FromModel(result) : Conflict(ChangedByOthersMessage);

        // False if a concurrent request changed this Result (its RowVersion) or moved the class
        // on from Started (its Status) between our load and this save.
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
