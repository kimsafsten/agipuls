using AgiPuls.Api.Models;
using AgiPuls.Api.Ordering;

namespace AgiPuls.Api.Tests;

public class StartOrderTests
{
    private const int Draws = 200;

    private static Entry CreateEntry(string email, string handlerName = "Anna Andersson") => new()
    {
        Dog = new Dog
        {
            Name = "Rex",
            Breed = "Border Collie",
            Handler = new Handler { Name = handlerName, Email = email },
        },
    };

    // A class where each number in `dogs` is one handler with that many dogs, followed by
    // `singles` handlers with one dog each.
    private static List<Entry> CreateClass(int[] dogs, int singles) =>
        dogs.Concat(Enumerable.Repeat(1, singles))
            .SelectMany((count, handler) =>
                Enumerable.Range(0, count).Select(_ => CreateEntry($"handler{handler}@example.com")))
            .ToList();

    // The places between the two closest runs of any one handler, or of the one with `email`.
    private static int ClosestRuns(List<Entry> order, string? email = null) =>
        order.Select((entry, place) => (entry.Dog!.Handler!.Email, place))
            .Where(x => email is null || x.Email == email)
            .GroupBy(x => x.Email)
            .SelectMany(g => g.Zip(g.Skip(1), (a, b) => b.place - a.place))
            .Min();

    // The places, 0-based, that the first two entries get in one draw.
    private static (int, int) PlacesOfFirstTwo(List<Entry> entries, int seed)
    {
        var order = StartOrder.Draw(entries, new Random(seed));
        var places = new[] { order.IndexOf(entries[0]), order.IndexOf(entries[1]) };
        return (places.Min(), places.Max());
    }

    [Theory]
    [InlineData(new[] { 2 }, 28, 10)] // large class
    [InlineData(new[] { 2 }, 6, 7)] // too small for 10
    [InlineData(new[] { 3 }, 6, 4)]
    [InlineData(new[] { 2, 2, 2, 2, 2 }, 0, 5)] // nothing but pairs
    [InlineData(new[] { 4, 4, 3, 2 }, 3, 4)]
    [InlineData(new[] { 3 }, 0, 1)] // one handler only
    public void Draw_SpreadsAHandlersRunsAsFarAsTheClassAllows(int[] dogs, int singles, int expected)
    {
        var entries = CreateClass(dogs, singles);

        for (var seed = 0; seed < Draws; seed++)
        {
            var order = StartOrder.Draw(entries, new Random(seed));

            Assert.Equal(entries.Count, order.Distinct().Count());
            Assert.True(ClosestRuns(order) >= expected, $"Seed {seed}: {ClosestRuns(order)} < {expected}");
        }
    }

    [Theory]
    [InlineData(5, 13)]
    [InlineData(3, 10)]
    [InlineData(6, 22)]
    public void Draw_SomeoneWithMoreRuns_DoesNotBringTwoDogsCloser(int dogsOfTheBusiest, int singles)
    {
        var entries = CreateClass([dogsOfTheBusiest, 2], singles);

        for (var seed = 0; seed < Draws; seed++)
        {
            var order = StartOrder.Draw(entries, new Random(seed));

            var closest = ClosestRuns(order, "handler1@example.com");
            Assert.True(closest >= 10, $"Seed {seed}: {closest} < 10");
        }
    }

    [Fact]
    public void Draw_MatchesHandlersByEmailIgnoringCaseAndSpaces()
    {
        List<Entry> entries =
        [
            CreateEntry("anna@example.com", "Anna Andersson"),
            CreateEntry(" Anna@Example.com ", "Anna"),
            .. CreateClass([], 6),
        ];

        Assert.All(Enumerable.Range(0, Draws), seed => Assert.Equal((0, 7), PlacesOfFirstTwo(entries, seed)));
    }

    [Fact]
    public void Draw_WithoutEmail_MatchesHandlersByName()
    {
        List<Entry> entries = [CreateEntry("", "Bo Berg"), CreateEntry("", "bo  berg"), .. CreateClass([], 6)];

        Assert.All(Enumerable.Range(0, Draws), seed => Assert.Equal((0, 7), PlacesOfFirstTwo(entries, seed)));
    }

    [Fact]
    public void Draw_WithoutEmail_KeepsDifferentNamesApart()
    {
        List<Entry> entries = [CreateEntry("", "Bo Berg"), CreateEntry("", "Cia Ceder"), .. CreateClass([], 6)];

        var places = Enumerable.Range(0, Draws).Select(seed => PlacesOfFirstTwo(entries, seed)).ToList();

        Assert.Contains(places, p => p.Item2 - p.Item1 == 1);
    }

    [Fact]
    public void Draw_IsOtherwiseRandom()
    {
        var entries = CreateClass([2], 28);

        var places = Enumerable.Range(0, Draws).Select(seed => PlacesOfFirstTwo(entries, seed)).Distinct();

        // There are 210 allowed pairs of places for the two dogs.
        Assert.True(places.Count() > 100);
    }
}
