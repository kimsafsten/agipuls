using AgiPuls.Api.Data;
using AgiPuls.Api.Models;
using Microsoft.EntityFrameworkCore;

namespace AgiPuls.Api.Privacy;

// Personal data is kept for a limited time (docs/personal-data.md): a number of days after the
// competition, the handler's name is replaced by initials and the email is deleted. The rows stay,
// so start lists and results are still complete. There is no way back.
public static class HandlerAnonymizer
{
    public const int RetentionDays = 10;

    // Anonymizes every handler who has no entry in a competition that is upcoming or less than
    // RetentionDays old, and returns how many there were. That includes a handler with no entries
    // at all, so a handler must be saved together with their first entry.
    public static async Task<int> AnonymizeExpiredAsync(
        AgiPulsDbContext db, TimeProvider clock, CancellationToken cancellationToken = default)
    {
        var lastExpiredDate = DateOnly.FromDateTime(clock.GetLocalNow().DateTime).AddDays(-RetentionDays);

        var stillNeeded =
            from entry in db.Entries
            join classEntity in db.Classes on entry.ClassId equals classEntity.Id
            join competition in db.Competitions on classEntity.CompetitionId equals competition.Id
            where competition.Date > lastExpiredDate
            select entry.Dog!.HandlerId;

        var expired = await db.Handlers
            .Where(h => h.AnonymizedAt == null && !stillNeeded.Contains(h.Id))
            .ToListAsync(cancellationToken);

        var now = clock.GetUtcNow();
        foreach (var handler in expired)
        {
            Anonymize(handler, now);
        }

        await db.SaveChangesAsync(cancellationToken);

        return expired.Count;
    }

    // "Anna-Karin Berg" becomes "A.B.". A name without a single letter becomes "–".
    public static string Initials(string name)
    {
        var initials = string.Concat(name
            .Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries)
            .Select(word => word.FirstOrDefault(char.IsLetter))
            .Where(letter => letter != default)
            .Select(letter => $"{char.ToUpperInvariant(letter)}."));

        return initials.Length == 0 ? "–" : initials;
    }

    private static void Anonymize(Handler handler, DateTimeOffset now)
    {
        handler.Name = Initials(handler.Name);
        handler.Email = "";
        handler.AnonymizedAt = now;
    }
}
