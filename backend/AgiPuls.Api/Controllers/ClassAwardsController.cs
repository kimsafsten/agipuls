using System.Text.Json.Serialization;
using AgiPuls.Api.Data;
using AgiPuls.Api.Models;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace AgiPuls.Api.Controllers
{
    // Who gets a prize and a rosette is first set when the start list is published, or left open
    // there. This is how it is set afterwards, or changed.
    [Route("api")]
    public class ClassAwardsController(AgiPulsDbContext db) : AdminControllerBase(db)
    {
        // ApplyToSameLevel also gives the other classes of this level in the competition the rule(s)
        // changed here, see AwardSpreader.
        public record SetAwardsRequest(
            AwardSetting Prize,
            AwardSetting Rosette,
            [property: JsonRequired] bool AcknowledgeFinished,
            bool ApplyToSameLevel = false);

        // SpreadToClasses: how many other classes were given the rule(s), 0 if not asked for.
        public record ClassAwardsDto(AwardSetting Prize, AwardSetting Rosette, int SpreadToClasses = 0);

        // The printed results of a finished class follow these settings, so changing a setting that
        // was already made changes who got what. That needs AcknowledgeFinished, so that it isn't
        // done unseen. Setting one for the first time doesn't, as nothing was decided before.
        [HttpPut("classes/{classId}/awards")]
        public async Task<ActionResult<ClassAwardsDto>> Set(Guid classId, SetAwardsRequest request)
        {
            var classEntity = await GetOwnedClassAsync(classId);
            if (classEntity is null)
            {
                return NotFound();
            }

            var invalid = request.Prize.Validate() ?? request.Rosette.Validate();
            if (invalid is not null)
            {
                return BadRequest(invalid);
            }

            if (classEntity.Status == ClassStatus.Finished && !request.AcknowledgeFinished
                && (Replaces(classEntity.Prize, request.Prize) || Replaces(classEntity.Rosette, request.Rosette)))
            {
                return Conflict("The class is finished. Changing its prize or rosette changes its result list; acknowledge that to go on.");
            }

            var spreadToClasses = 0;
            if (request.ApplyToSameLevel)
            {
                spreadToClasses = await AwardSpreader.SpreadAsync(
                    Db, classEntity,
                    AwardSetting.ToSpread(request.Prize, classEntity.Prize),
                    AwardSetting.ToSpread(request.Rosette, classEntity.Rosette));
            }

            classEntity.Prize = request.Prize;
            classEntity.Rosette = request.Rosette;

            try
            {
                await Db.SaveChangesAsync();
            }
            catch (DbUpdateConcurrencyException)
            {
                return Conflict("The class changed while it was being saved. Try again.");
            }

            return new ClassAwardsDto(classEntity.Prize, classEntity.Rosette, spreadToClasses);
        }

        private static bool Replaces(AwardSetting current, AwardSetting requested) =>
            current.Rule is not null && current != requested;
    }
}
