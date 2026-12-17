using AgiPuls.Api.Data;
using AgiPuls.Api.Models;
using Microsoft.AspNetCore.Authorization;
using Microsoft.EntityFrameworkCore;

namespace AgiPuls.Api.Controllers
{
    [Authorize(Roles = "Admin")]
    public abstract class AdminControllerBase(AgiPulsDbContext db) : OrganizerScopedControllerBase(db)
    {
        // Copies a prize and/or rosette setting (null: leave that one) to the other classes of the same
        // level in the competition, whatever their type and size, e.g. every Blåbär class but no
        // Hallon class. A finished class is never touched, as that would change its result list. The
        // changes are saved by the caller's SaveChangesAsync, together with its own. Returns how many
        // classes were changed. The class must be one the organizer owns, which makes the others theirs.
        protected async Task<int> SpreadAwardsAsync(Class source, AwardSetting? prize, AwardSetting? rosette)
        {
            if (prize is null && rosette is null)
            {
                return 0;
            }

            var sameLevel = await Db.Classes
                .Where(c => c.CompetitionId == source.CompetitionId
                    && c.Id != source.Id
                    && c.Level == source.Level
                    && (source.Level != ClassLevel.Annat || c.CustomLevelName == source.CustomLevelName)
                    && c.Status != ClassStatus.Finished)
                .ToListAsync();

            foreach (var other in sameLevel)
            {
                other.Prize = prize ?? other.Prize;
                other.Rosette = rosette ?? other.Rosette;
            }

            return sameLevel.Count;
        }
    }
}
