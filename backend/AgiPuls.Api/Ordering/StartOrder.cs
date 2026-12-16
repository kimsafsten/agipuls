using AgiPuls.Api.Data;
using AgiPuls.Api.Models;

namespace AgiPuls.Api.Ordering;

// Draws the start order of a class at random, but keeps one handler's runs at least TargetSpread
// places apart, or as far apart as the size of the class allows.
public static class StartOrder
{
    private const int TargetSpread = 10;
    private const int SwapsPerEntry = 100;

    private readonly record struct Run(Entry Entry, int Handler);

    // `entries` are all of one class, with Dog.Handler loaded.
    public static List<Entry> Draw(IEnumerable<Entry> entries, Random random)
    {
        var handlers = entries
            .GroupBy(e => HandlerKey(e.Dog!.Handler!))
            .Select(g => g.ToArray())
            .ToArray();
        if (handlers.Length == 0)
        {
            return [];
        }

        // Shuffling before the (stable) sort leaves chance to decide between handlers with
        // equally many runs, and between one handler's dogs.
        random.Shuffle(handlers);
        foreach (var dogs in handlers)
        {
            random.Shuffle(dogs);
        }

        var runs = handlers
            .OrderByDescending(dogs => dogs.Length)
            .Select((dogs, handler) => dogs.Select(e => new Run(e, handler)).ToArray())
            .ToArray();

        var most = runs[0].Length;
        var busiest = runs.Count(r => r.Length == most);
        var total = runs.Sum(r => r.Length);
        var minSpread = most == 1 ? 1 : Math.Min(TargetSpread, (total - busiest) / (most - 1));

        var order = BuildSpreadOrder(runs, busiest);
        Mix(order, minSpread, random);

        return order.Select(r => r.Entry).ToList();
    }

    // A valid order to start from, with one block for each run of the busiest handlers. They take
    // the same places in every block. The others are dealt out one run at a time to all blocks
    // but the last, which keeps every one of those blocks long enough.
    private static Run[] BuildSpreadOrder(Run[][] runs, int busiest)
    {
        var most = runs[0].Length;
        var blocks = Enumerable.Range(0, most)
            .Select(i => runs.Take(busiest).Select(r => r[i]).ToList())
            .ToArray();

        var others = runs.Skip(busiest).SelectMany(r => r).ToList();
        for (var i = 0; i < others.Count; i++)
        {
            blocks[i % (most - 1)].Add(others[i]);
        }

        return blocks.SelectMany(b => b).ToArray();
    }

    // Swaps random pairs, undoing the swaps that bring a handler's runs too close.
    private static void Mix(Run[] order, int minSpread, Random random)
    {
        for (var attempt = 0; attempt < order.Length * SwapsPerEntry; attempt++)
        {
            var first = random.Next(order.Length);
            var second = random.Next(order.Length);
            (order[first], order[second]) = (order[second], order[first]);

            if (!IsSpread(order, minSpread))
            {
                (order[first], order[second]) = (order[second], order[first]);
            }
        }
    }

    private static bool IsSpread(Run[] order, int minSpread)
    {
        for (var i = 0; i < order.Length; i++)
        {
            for (var j = i + 1; j < Math.Min(i + minSpread, order.Length); j++)
            {
                if (order[i].Handler == order[j].Handler)
                {
                    return false;
                }
            }
        }

        return true;
    }

    // By email, since one person can have more than one Handler row. Without an email the name
    // has to do.
    private static string HandlerKey(Handler handler)
    {
        var email = DogIdentity.Normalize(handler.Email);
        return email.Length > 0 ? email : DogIdentity.Normalize(handler.Name);
    }
}
