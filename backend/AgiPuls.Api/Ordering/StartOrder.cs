using AgiPuls.Api.Data;
using AgiPuls.Api.Models;

namespace AgiPuls.Api.Ordering;

// Draws the start order of a class at random, but keeps one handler's runs at least TargetSpread
// places apart, or as far apart as the size of the class allows.
public static class StartOrder
{
    private const int TargetSpread = 10;
    private const int SwapsPerEntry = 100;

    // `Wanted` is the distance to this handler's next run that the draw aims for.
    private readonly record struct Run(Entry Entry, int Handler, int Wanted);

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

        var sorted = handlers.OrderByDescending(dogs => dogs.Length).ToArray();
        var most = sorted[0].Length;
        var busiest = sorted.Count(dogs => dogs.Length == most);
        var total = sorted.Sum(dogs => dogs.Length);
        var minSpread = most == 1 ? 1 : Math.Min(TargetSpread, (total - busiest) / (most - 1));

        // Nobody gets less than minSpread. A handler with fewer runs than the busiest aims higher:
        // for what the class would allow if only their own runs had to be spread.
        var runs = sorted
            .Select((dogs, handler) =>
            {
                var wanted = dogs.Length == most
                    ? minSpread
                    : Math.Min(TargetSpread, (total - 1) / Math.Max(dogs.Length - 1, 1));
                return dogs.Select(e => new Run(e, handler, wanted)).ToArray();
            })
            .ToArray();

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

        // `runs` is sorted with the most runs first. That matters: handlers with most - 1 runs are
        // dealt first and get one run in each block without wrapping around, which could otherwise
        // put two of their runs too close.
        var others = runs.Skip(busiest).SelectMany(r => r).ToList();
        for (var i = 0; i < others.Count; i++)
        {
            blocks[i % (most - 1)].Add(others[i]);
        }

        return blocks.SelectMany(b => b).ToArray();
    }

    // Swaps random pairs, undoing the swaps that bring a handler's runs closer than minSpread or
    // leave the handlers further from their wanted distance than before.
    private static void Mix(Run[] order, int minSpread, Random random)
    {
        var shortfall = Shortfall(order);
        for (var attempt = 0; attempt < order.Length * SwapsPerEntry; attempt++)
        {
            var first = random.Next(order.Length);
            var second = random.Next(order.Length);
            (order[first], order[second]) = (order[second], order[first]);

            if (IsSpread(order, minSpread) && Shortfall(order) is var next && next <= shortfall)
            {
                shortfall = next;
            }
            else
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

    // The places missing, added up over each pair of a handler's consecutive runs, for every pair
    // to be the wanted distance apart.
    private static int Shortfall(Run[] order)
    {
        var missing = 0;
        for (var i = 0; i < order.Length; i++)
        {
            for (var j = i + 1; j < Math.Min(i + order[i].Wanted, order.Length); j++)
            {
                if (order[i].Handler == order[j].Handler)
                {
                    missing += order[i].Wanted - (j - i);
                    break;
                }
            }
        }

        return missing;
    }

    // By email, since one person can have more than one Handler row. Without an email the name
    // has to do.
    private static string HandlerKey(Handler handler)
    {
        var email = DogIdentity.Normalize(handler.Email);
        return email.Length > 0 ? email : DogIdentity.Normalize(handler.Name);
    }
}
