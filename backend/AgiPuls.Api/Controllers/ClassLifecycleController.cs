using AgiPuls.Api.Data;
using AgiPuls.Api.Models;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace AgiPuls.Api.Controllers
{
    [Route("api")]
    public class ClassLifecycleController(AgiPulsDbContext db) : SecretaryControllerBase(db)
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

            if (request.CourseLength <= 0 || request.ReferenceTime <= 0)
            {
                return BadRequest("CourseLength and ReferenceTime must be positive.");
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

            if (classEntity.Status != ClassStatus.Started)
            {
                return Conflict("The class can only be finished while it is started.");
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
    }
}
