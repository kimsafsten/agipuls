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
            int? MaxRefusalsBeforeDQ);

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
                ruleSet.RefusalCounts, ruleSet.MaxRefusalsBeforeDQ);

            var entryDtos = entries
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

        // Counters are relative (+1/-1) and need no RowVersion: two devices both tapping "+"
        // should both count, and each request re-reads the current value from the database.
        private async Task<ActionResult<ResultDto>> ApplyDeltaAsync(
            Guid entryId, DeltaRequest request, Func<Result, int> get, Action<Result, int> set)
        {
            if (request.Delta is not (1 or -1))
            {
                return BadRequest("Delta must be 1 or -1.");
            }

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
            return await SaveAsync(result!);
        }

        // Returns the tracked Result, or the error to send back: 404 if the entry isn't in one
        // of this organizer's classes, 409 if the class isn't Started (not started yet, or
        // Finished and locked), 400/409 for a malformed/stale RowVersion when one is required.
        private async Task<(Result? Result, ActionResult? Error)> LoadEditableResultAsync(
            Guid entryId, string? expectedRowVersion = null)
        {
            var entry = await Db.Entries.SingleOrDefaultAsync(e => e.Id == entryId);
            var classEntity = entry is null ? null : await GetOwnedClassAsync(entry.ClassId);
            if (classEntity is null)
            {
                return (null, NotFound());
            }

            if (classEntity.Status != ClassStatus.Started)
            {
                return (null, Conflict("Results can only be edited while the class is started."));
            }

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
                    return (null, Conflict("The result was changed by someone else. Reload and try again."));
                }
            }

            return (result, null);
        }

        private async Task<ActionResult<ResultDto>> SaveAsync(Result result)
        {
            try
            {
                await Db.SaveChangesAsync();
            }
            catch (DbUpdateConcurrencyException)
            {
                // A concurrent request changed this Result (or finished the class) between our
                // load and this save.
                return Conflict("The result was changed by someone else. Reload and try again.");
            }

            return ResultDto.FromModel(result);
        }
    }
}
