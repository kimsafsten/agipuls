using System.Text.Json.Serialization;
using AgiPuls.Api.Data;
using AgiPuls.Api.Models;
using Microsoft.EntityFrameworkCore;

namespace AgiPuls.Api.Ordering;

// NewPosition is 1-based: 1 puts the entry first in the running order.
public record MoveEntryRequest([property: JsonRequired] Guid EntryId, [property: JsonRequired] int NewPosition);

// The class's entries in running order after a move.
public record RunningOrderDto(IReadOnlyList<Guid> EntryIds);

public enum MoveOutcome
{
    Moved,
    WrongStatus,
    NotDrawn,
    UnknownEntry,
    PositionOutOfRange,
    EntryAlreadyRun,
    BeforeCompletedEntry,
    ChangedConcurrently,
}

// `EntryIds` is the class's entries in running order after the move; empty unless Outcome is Moved.
public record MoveResult(MoveOutcome Outcome, IReadOnlyList<Guid> EntryIds);

public static class RunningOrderMover
{
    // Moves one entry of a class that is in `allowedStatus` and saves. Setting EntriesVersion makes
    // the save fail if a late entry, a start or finish, or another move got in between (Status and
    // EntriesVersion are concurrency tokens), so two moves can never leave duplicate positions.
    //
    // The "nothing before a completed dog" rule, and the one that keeps a disqualified dog where
    // it is, are checked against the Results loaded here and are not guarded by a token:
    // completing or disqualifying a result doesn't touch the class, on purpose, since making it
    // do so would make two results saved at the same moment conflict with each other.
    // If a dog is completed between this load and the save, the move still goes through and the
    // dog ends up ahead of one that has a result (a disqualified dog is simply moved). The window is milliseconds, and only the
    // order is affected (never results or placements); the next move or reload shows it.
    public static async Task<MoveResult> MoveAsync(
        AgiPulsDbContext db, Class classEntity, MoveEntryRequest request, ClassStatus allowedStatus)
    {
        if (classEntity.Status != allowedStatus)
        {
            return new MoveResult(MoveOutcome.WrongStatus, []);
        }

        var query = db.Entries.Where(e => e.ClassId == classEntity.Id);
        if (allowedStatus == ClassStatus.Started)
        {
            // Results are created when the class starts, so before that there are none to load.
            query = query.Include(e => e.Result);
        }

        var entries = await query.ToListAsync();

        // Numbering an undrawn class by moving a dog would take the place of the draw.
        if (allowedStatus == ClassStatus.Draft && entries.All(e => e.StartNumber is null))
        {
            return new MoveResult(MoveOutcome.NotDrawn, []);
        }

        var outcome = TryMove(entries, request.EntryId, request.NewPosition);
        if (outcome != MoveOutcome.Moved)
        {
            return new MoveResult(outcome, []);
        }

        // Moving an entry to the position it already has changes nothing.
        if (db.ChangeTracker.HasChanges())
        {
            classEntity.EntriesVersion = Guid.NewGuid();

            try
            {
                if (allowedStatus == ClassStatus.Draft)
                {
                    await SaveWithNewStartNumbersAsync(db, entries);
                }
                else
                {
                    await db.SaveChangesAsync();
                }
            }
            catch (DbUpdateConcurrencyException)
            {
                return new MoveResult(MoveOutcome.ChangedConcurrently, []);
            }
        }

        return new MoveResult(MoveOutcome.Moved, InRunningOrder(entries).Select(e => e.Id).ToList());
    }

    // Before publishing the start numbers follow the order. They are cleared and saved first:
    // dogs swapping numbers can't be saved in one step under the unique index on
    // (ClassId, StartNumber). The transaction keeps the class from being left without numbers.
    private static async Task SaveWithNewStartNumbersAsync(AgiPulsDbContext db, List<Entry> entries)
    {
        await using var transaction = await db.Database.BeginTransactionAsync();

        foreach (var entry in entries)
        {
            entry.StartNumber = null;
        }

        await db.SaveChangesAsync();

        foreach (var entry in entries)
        {
            entry.StartNumber = entry.RunningOrder;
        }

        await db.SaveChangesAsync();
        await transaction.CommitAsync();
    }

    // Moves one entry to a new position and renumbers RunningOrder 1..n for the whole class.
    // StartNumber is not touched here. `entries` are all of one class, with Result loaded.
    //
    // An entry that has completed its run stays where it is, and nothing can be placed before
    // one, so the list never shows a dog as still to run when it already has a result.
    //
    // A disqualified entry stays where it is too, but it sets no limit for the others: a dog can be
    // disqualified (a third refusal, the "Disk" button) while dogs ahead of it have not run yet,
    // and those must still be possible to move. If the disqualification is removed the entry is
    // an ordinary one again, since both rules read the current flags.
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

        if (IsCompleted(moved) || IsDisqualified(moved))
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

    private static bool IsDisqualified(Entry entry) => entry.Result?.IsDisqualified == true;
}
