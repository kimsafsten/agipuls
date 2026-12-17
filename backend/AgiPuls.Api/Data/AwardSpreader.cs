using AgiPuls.Api.Models;
using Microsoft.EntityFrameworkCore;

namespace AgiPuls.Api.Data;

// Copies a prize and/or rosette setting to the other classes of the same level in a competition.
public static class AwardSpreader
{
    // Gives the other classes of the same level in the competition the prize and/or rosette (null:
    // leave that one), whatever their type and size, e.g. every Blåbär class but no Hallon class.
    // Whatever rule they had is replaced. A finished class is never touched, as that would change its
    // result list. The changes are saved by the caller's SaveChangesAsync, together with its own.
    // Returns how many classes were changed. The source class must be one the organizer owns, which
    // makes the others theirs.
    public static async Task<int> SpreadAsync(
        AgiPulsDbContext db, Class source, AwardSetting? prize, AwardSetting? rosette)
    {
        if (prize is null && rosette is null)
        {
            return 0;
        }

        var sameLevel = await db.Classes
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
