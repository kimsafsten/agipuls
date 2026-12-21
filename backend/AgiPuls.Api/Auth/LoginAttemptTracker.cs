namespace AgiPuls.Api.Auth;

// Stops password guessing against one account, whatever addresses the guesses come from. Unknown names
// are counted like real ones, so the block does not tell which accounts exist. Kept in memory: there is
// one API instance, and a restart only forgets the counts.
public sealed class LoginAttemptTracker(TimeProvider time)
{
    public const int MaxAttempts = 10;
    public static readonly TimeSpan Window = TimeSpan.FromMinutes(15);

    private readonly Dictionary<string, (int Count, DateTimeOffset Ends)> attempts = [];
    private readonly Lock gate = new();

    // Counts the attempt before the password is checked, so parallel requests cannot all slip through.
    // False when the name is blocked. A successful sign-in has to call Clear.
    public bool TryRegister(string identifier, out bool isLastAttempt)
    {
        var now = time.GetUtcNow();

        lock (gate)
        {
            if (!attempts.TryGetValue(identifier, out var entry) || entry.Ends <= now)
            {
                RemoveExpired(now);
                entry = (0, now + Window);
            }

            if (entry.Count >= MaxAttempts)
            {
                isLastAttempt = false;
                return false;
            }

            var count = entry.Count + 1;
            isLastAttempt = count == MaxAttempts;

            // The block lasts a full window from the attempt that causes it, not from the first one counted.
            attempts[identifier] = (count, isLastAttempt ? now + Window : entry.Ends);
            return true;
        }
    }

    public void Clear(string identifier)
    {
        lock (gate)
        {
            attempts.Remove(identifier);
        }
    }

    // Keeps names that are never tried again from piling up.
    private void RemoveExpired(DateTimeOffset now)
    {
        foreach (var (identifier, entry) in attempts)
        {
            if (entry.Ends <= now)
            {
                attempts.Remove(identifier);
            }
        }
    }
}
