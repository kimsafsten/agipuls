using AgiPuls.Api.Data;
using AgiPuls.Api.Models;
using AgiPuls.Api.Ordering;
using Microsoft.AspNetCore.Mvc;

namespace AgiPuls.Api.Controllers
{
    [Route("api")]
    public class RunningOrderController(AgiPulsDbContext db, TimeProvider timeProvider) : SecretaryControllerBase(db)
    {
        // The secretary only handles what happens on the day, i.e. while the class is started.
        // Moves before the start belong to the admin (StartListController.Move).
        [HttpPost("classes/{classId}/running-order/move")]
        public async Task<ActionResult<RunningOrderDto>> Move(Guid classId, MoveEntryRequest request)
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

            return await MoveEntryAsync(
                classEntity, request, ClassStatus.Started, "Entries can only be moved while the class is started.");
        }
    }
}
