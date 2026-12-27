using System.Text.Json.Serialization;
using AgiPuls.Api.Data;
using AgiPuls.Api.Models;
using AgiPuls.Api.Scoring;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace AgiPuls.Api.Controllers
{
    // Open to both roles only for SetReferenceTime; every other action is the secretary's.
    [Route("api")]
    [Authorize(Roles = "Admin,Secretary")]
    public class ClassLifecycleController(AgiPulsDbContext db, TimeProvider timeProvider)
        : OrganizerScopedControllerBase(db)
    {
        public record StartClassRequest(
            [property: JsonRequired] int CourseLength,
            [property: JsonRequired] decimal ReferenceTime);

        [HttpPost("classes/{classId}/start")]
        [Authorize(Roles = "Secretary")]
        public async Task<ActionResult<ClassesController.ClassDto>> Start(Guid classId, StartClassRequest request)
        {
            var classEntity = await GetOwnedClassAsync(classId);
            if (classEntity is null)
            {
                return NotFound();
            }

            if (await RefuseIfLockedByOtherAsync(classId, timeProvider.GetUtcNow()) is { } locked)
            {
                return locked;
            }

            if (request.CourseLength <= 0 || !Seconds.IsValid(request.ReferenceTime))
            {
                return BadRequest(
                    "CourseLength must be positive. ReferenceTime must be positive, at most 999.99, with at most two decimals.");
            }

            if (classEntity.Status != ClassStatus.StartListPublished)
            {
                return Conflict("The class can only be started once its start list has been published.");
            }

            classEntity.CourseLength = request.CourseLength;
            classEntity.ReferenceTime = request.ReferenceTime;
            classEntity.Status = ClassStatus.Started;

            var entryIds = await Db.Entries.Where(e => e.ClassId == classId).Select(e => e.Id).ToListAsync();
            Db.Results.AddRange(entryIds.Select(id => new Result { EntryId = id, AttendanceStatus = AttendanceStatus.Present }));

            try
            {
                await Db.SaveChangesAsync();
            }
            catch (DbUpdateConcurrencyException)
            {
                // Between our status check and this save, a concurrent request started this class
                // or added an entry to it (Status and EntriesVersion are concurrency tokens, so the
                // UPDATE affected 0 rows).
                return Conflict("The class can only be started once its start list has been published.");
            }

            return ClassesController.ClassDto.FromModel(classEntity);
        }

        // Finishing only moves Class.Status to Finished, and only once every start that is not
        // struck is settled (no dog is left without a result). That is what locks the Results for
        // the secretary: afterwards only the admin can correct them. No Result is touched or
        // deleted, NotArrived ones included.
        [HttpPost("classes/{classId}/finish")]
        [Authorize(Roles = "Secretary")]
        public async Task<ActionResult<ClassesController.ClassDto>> Finish(Guid classId)
        {
            var classEntity = await GetOwnedClassAsync(classId);
            if (classEntity is null)
            {
                return NotFound();
            }

            if (await RefuseIfLockedByOtherAsync(classId, timeProvider.GetUtcNow()) is { } locked)
            {
                return locked;
            }

            if (classEntity.Status != ClassStatus.Started)
            {
                return Conflict("The class can only be finished while it is started.");
            }

            // A dog without a result would be left out of the final result list, so every start has
            // to be settled first: completed, disqualified or marked as not arrived. The same rule
            // as PlacementCalculator (Unscored) and isRunOver in ResultEntry.tsx: change them together.
            // Every entry gets a Result when the class starts (or when a late entry is added), so
            // Result != null only leaves out an entry that has nothing to settle.
            var withoutResult = await Db.Entries.CountAsync(e =>
                e.ClassId == classId
                && !e.IsStruck
                && e.Result != null
                && !e.Result.IsCompleted
                && !e.Result.IsDisqualified
                && e.Result.AttendanceStatus != AttendanceStatus.NotArrived);
            if (withoutResult > 0)
            {
                return Conflict(
                    $"{withoutResult} {(withoutResult == 1 ? "dog has" : "dogs have")} no result. "
                    + "Register a result, disqualify the dog or mark it as not arrived before finishing the class.");
            }

            if (!classEntity.ReferenceTimeConfirmed)
            {
                var ruleSet = await Db.RuleSets.SingleAsync(r => r.Id == classEntity.RuleSetId);
                if (ruleSet.UsesReferenceTime)
                {
                    return Conflict("The reference time must be confirmed before the class is finished.");
                }
            }

            classEntity.Status = ClassStatus.Finished;

            try
            {
                await Db.SaveChangesAsync();
            }
            catch (DbUpdateConcurrencyException)
            {
                // A concurrent request already finished this class between our status check and
                // this save (Class.Status is a concurrency token, so the UPDATE affected 0 rows).
                return Conflict("The class can only be finished while it is started.");
            }

            return ClassesController.ClassDto.FromModel(classEntity);
        }

        public record ReferenceTimeRequest([property: JsonRequired] decimal ReferenceTime);

        // A confirmed time is fixed for the secretary. The admin can still correct it once the
        // class is finished, and it stays confirmed.
        [HttpPut("classes/{classId}/reference-time")]
        public Task<ActionResult<ClassesController.ClassDto>> SetReferenceTime(Guid classId, ReferenceTimeRequest request) =>
            ChangeReferenceTimeAsync(classId, request, classEntity =>
            {
                if (classEntity.ReferenceTimeConfirmed && !IsAdmin)
                {
                    return "The reference time is confirmed and can no longer be changed.";
                }

                classEntity.ReferenceTime = request.ReferenceTime;
                return null;
            });

        // The request carries the time the secretary saw, so that a value changed on another
        // device is never confirmed unseen.
        [HttpPost("classes/{classId}/reference-time/confirm")]
        [Authorize(Roles = "Secretary")]
        public Task<ActionResult<ClassesController.ClassDto>> ConfirmReferenceTime(Guid classId, ReferenceTimeRequest request) =>
            ChangeReferenceTimeAsync(classId, request, classEntity =>
            {
                if (classEntity.ReferenceTime != request.ReferenceTime)
                {
                    return "The reference time was changed by someone else. Reload and try again.";
                }

                classEntity.ReferenceTimeConfirmed = true;
                return null;
            });

        // `change` returns why it can't be applied, or null once it has been.
        private async Task<ActionResult<ClassesController.ClassDto>> ChangeReferenceTimeAsync(
            Guid classId, ReferenceTimeRequest request, Func<Class, string?> change)
        {
            var classEntity = await GetOwnedClassAsync(classId);
            if (classEntity is null)
            {
                return NotFound();
            }

            if (await RefuseIfLockedByOtherAsync(classId, timeProvider.GetUtcNow()) is { } locked)
            {
                return locked;
            }

            if (!Seconds.IsValid(request.ReferenceTime))
            {
                return BadRequest("ReferenceTime must be positive, at most 999.99, with at most two decimals.");
            }

            if (classEntity.Status != ScoringStatus)
            {
                return Conflict(IsAdmin
                    ? "The admin can only correct the reference time of a finished class."
                    : "The reference time can only be changed or confirmed while the class is started.");
            }

            // Every class is started with a reference time, but only some rule sets use it.
            if (IsAdmin && !(await Db.RuleSets.SingleAsync(r => r.Id == classEntity.RuleSetId)).UsesReferenceTime)
            {
                return Conflict("This class's rule set doesn't use a reference time.");
            }

            if (change(classEntity) is { } problem)
            {
                return Conflict(problem);
            }

            try
            {
                await Db.SaveChangesAsync();
            }
            catch (DbUpdateConcurrencyException)
            {
                return Conflict("The class was changed by someone else. Reload and try again.");
            }

            return ClassesController.ClassDto.FromModel(classEntity);
        }
    }
}
