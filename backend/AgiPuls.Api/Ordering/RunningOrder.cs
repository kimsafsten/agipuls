using AgiPuls.Api.Models;

namespace AgiPuls.Api.Ordering;

// NewPosition is 1-based: 1 puts the entry first in the running order.
public record MoveEntryRequest(Guid EntryId, int NewPosition);

// The class's entries in running order after a move.
public record RunningOrderDto(IReadOnlyList<Guid> EntryIds);

public enum MoveOutcome
{
    Moved,
    UnknownEntry,
    PositionOutOfRange,
    EntryAlreadyRun,
    BeforeCompletedEntry,
}

public static class RunningOrderMover
{
    // Moves one entry to a new position and renumbers RunningOrder 1..n for the whole class.
    // StartNumber is never touched. `entries` are all of one class, with Result loaded.
    //
    // An entry that has completed its run stays where it is, and nothing can be placed before
    // one, so the list never shows a dog as still to run when it already has a result.
    public static MoveOutcome TryMove(IEnumerable<Entry> entries, Guid entryId, int newPosition)
    {
        var ordered = InRunningOrder(entries);

        var moved = ordered.SingleOrDefault(e => e.Id == entryId);
        if (moved is null)
        {
            return MoveOutcome.UnknownEntry;
        }

        if (newPosition < 1 || newPosition > ordered.Count)
        {
            return MoveOutcome.PositionOutOfRange;
        }

        if (IsCompleted(moved))
        {
            return MoveOutcome.EntryAlreadyRun;
        }

        ordered.Remove(moved);

        var firstOpenIndex = ordered.FindLastIndex(IsCompleted) + 1;
        var insertAt = newPosition - 1;
        if (insertAt < firstOpenIndex)
        {
            return MoveOutcome.BeforeCompletedEntry;
        }

        ordered.Insert(insertAt, moved);

        for (var i = 0; i < ordered.Count; i++)
        {
            ordered[i].RunningOrder = i + 1;
        }

        return MoveOutcome.Moved;
    }

    public static List<Entry> InRunningOrder(IEnumerable<Entry> entries) =>
        entries.OrderBy(e => e.RunningOrder ?? int.MaxValue).ToList();

    private static bool IsCompleted(Entry entry) => entry.Result?.IsCompleted == true;
}
