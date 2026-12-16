using System.Text.Json.Serialization;
using AgiPuls.Api.Data;
using AgiPuls.Api.Models;
using AgiPuls.Api.Scoring;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace AgiPuls.Api.Controllers
{
    [Route("api")]
    public class ClassLifecycleController(AgiPulsDbContext db, TimeProvider timeProvider) : SecretaryControllerBase(db)
    {
        public record StartClassRequest(int CourseLength, decimal ReferenceTime);

        [HttpPost("classes/{classId}/start")]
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
                    "CourseLength must be positive. ReferenceTime must be positive, at most 9999.99, with at most two decimals.");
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

        // Finishing only moves Class.Status to Finished. That is what locks the Results: every
        // result-editing endpoint rejects a class that isn't Started. No Result is touched or
        // deleted, NotArrived ones included.
        [HttpPost("classes/{classId}/finish")]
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

        [HttpPut("classes/{classId}/reference-time")]
        public Task<ActionResult<ClassesController.ClassDto>> SetReferenceTime(Guid classId, ReferenceTimeRequest request) =>
            ChangeReferenceTimeAsync(classId, request, classEntity =>
            {
                if (classEntity.ReferenceTimeConfirmed)
                {
                    return "The reference time is confirmed and can no longer be changed.";
                }

                classEntity.ReferenceTime = request.ReferenceTime;
                return null;
            });

        // The request carries the time the secretary saw, so that a value changed on another
        // device is never confirmed unseen.
        [HttpPost("classes/{classId}/reference-time/confirm")]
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
                return BadRequest("ReferenceTime must be positive, at most 9999.99, with at most two decimals.");
            }

            if (classEntity.Status != ClassStatus.Started)
            {
                return Conflict("The reference time can only be changed or confirmed while the class is started.");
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
