using AgiPuls.Api.Models;
using AgiPuls.Api.Scoring;

namespace AgiPuls.Api.Tests;

public class AwardCalculatorTests
{
    private static KeyValuePair<Guid, EntryScore> Ranked(int placement, decimal faults = 0) =>
        new(Guid.NewGuid(), new EntryScore(faults, 0, faults, placement, ScoreState.Ranked));

    private static KeyValuePair<Guid, EntryScore> Disqualified() =>
        new(Guid.NewGuid(), new EntryScore(0, 0, 0, null, ScoreState.Disqualified));

    private static IReadOnlyDictionary<Guid, EntryScore> Scores(params KeyValuePair<Guid, EntryScore>[] runs) =>
        new Dictionary<Guid, EntryScore>(runs);

    private static IEnumerable<KeyValuePair<Guid, EntryScore>> RankedRuns(int count) =>
        Enumerable.Range(1, count).Select(place => Ranked(place));

    private static AwardSetting Rule(AwardRule rule, int? count = null, bool clearOnly = false) =>
        new(rule, count, clearOnly);

    [Fact]
    public void WithoutARule_NobodyGetsTheAward()
    {
        var scores = Scores(Ranked(1), Ranked(2));

        Assert.Empty(AwardCalculator.Awarded(scores, AwardSetting.Unset));
    }

    [Fact]
    public void AllFinished_GivesEveryRankedRunAndNeverADisqualifiedOne()
    {
        var first = Ranked(1);
        var faulty = Ranked(2, faults: 15);
        var scores = Scores(first, faulty, Disqualified());

        var awarded = AwardCalculator.Awarded(scores, Rule(AwardRule.AllFinished));

        Assert.Equal(new[] { first.Key, faulty.Key }.Order(), awarded.Order());
    }

    [Fact]
    public void AllClear_GivesOnlyRunsWithoutFaults()
    {
        var clear = Ranked(1);
        var scores = Scores(clear, Ranked(2, faults: 5), Disqualified());

        var awarded = AwardCalculator.Awarded(scores, Rule(AwardRule.AllClear));

        Assert.Equal([clear.Key], awarded);
    }

    [Fact]
    public void Top3_GivesThePlacesUpToThree()
    {
        var runs = RankedRuns(5).ToArray();

        var awarded = AwardCalculator.Awarded(Scores(runs), Rule(AwardRule.Top3));

        Assert.Equal(runs.Take(3).Select(r => r.Key).Order(), awarded.Order());
    }

    [Fact]
    public void Top3_GivesEveryoneWhoSharesTheThirdPlace()
    {
        var runs = new[] { Ranked(1), Ranked(2), Ranked(3), Ranked(3), Ranked(5) };

        var awarded = AwardCalculator.Awarded(Scores(runs), Rule(AwardRule.Top3));

        Assert.Equal(runs.Take(4).Select(r => r.Key).Order(), awarded.Order());
    }

    [Fact]
    public void Top3_NeverGivesADisqualifiedRunAnything()
    {
        var disqualified = Disqualified();
        var scores = Scores(Ranked(1), disqualified);

        Assert.DoesNotContain(disqualified.Key, AwardCalculator.Awarded(scores, Rule(AwardRule.Top3)));
    }

    [Fact]
    public void Top3_WithClearOnly_SkipsRunsWithFaultsWithoutMovingUp()
    {
        var first = Ranked(1);
        var second = Ranked(2);
        var faultyThird = Ranked(3, faults: 5);
        var fourth = Ranked(4);
        var scores = Scores(first, second, faultyThird, fourth);

        var awarded = AwardCalculator.Awarded(scores, Rule(AwardRule.Top3, clearOnly: true));

        Assert.Equal(new[] { first.Key, second.Key }.Order(), awarded.Order());
    }

    [Fact]
    public void Top3_WithClearOnly_GivesAllClearRunsThatShareTheThirdPlace()
    {
        var runs = new[] { Ranked(1), Ranked(2), Ranked(3), Ranked(3), Ranked(3), Ranked(6) };

        var awarded = AwardCalculator.Awarded(Scores(runs), Rule(AwardRule.Top3, clearOnly: true));

        Assert.Equal(runs.Take(5).Select(r => r.Key).Order(), awarded.Order());
    }

    // 15 % of the dogs that ran, rounded up. Ranked and disqualified runs both ran.
    [Theory]
    [InlineData(0, 0, 0)]
    [InlineData(1, 0, 1)]
    [InlineData(6, 0, 1)]   // 0.9
    [InlineData(7, 0, 2)]   // 1.05
    [InlineData(20, 0, 3)]  // exactly 3
    [InlineData(21, 0, 4)]  // 3.15
    [InlineData(100, 0, 15)]
    [InlineData(5, 5, 2)]   // 10 started: 1.5
    [InlineData(1, 19, 1)]  // 20 started, but only one ranked run to give it to
    public void BestPercent15_GivesTheBestFifteenPercentOfThoseWhoRan(int ranked, int disqualified, int expected)
    {
        var runs = RankedRuns(ranked).Concat(Enumerable.Range(0, disqualified).Select(_ => Disqualified())).ToArray();

        var awarded = AwardCalculator.Awarded(Scores(runs), Rule(AwardRule.BestPercent15));

        Assert.Equal(Math.Min(expected, ranked), awarded.Count);
    }

    [Fact]
    public void BestPercent15_WithClearOnly_StillCountsEveryoneWhoRan()
    {
        // 20 started: 3 places. Only the first two of them are clear.
        var runs = new[] { Ranked(1), Ranked(2), Ranked(3, faults: 5) }
            .Concat(Enumerable.Range(4, 17).Select(place => Ranked(place, faults: 10)))
            .ToArray();

        var awarded = AwardCalculator.Awarded(Scores(runs), Rule(AwardRule.BestPercent15, clearOnly: true));

        Assert.Equal(runs.Take(2).Select(r => r.Key).Order(), awarded.Order());
    }

    [Theory]
    [InlineData(0, 0)]
    [InlineData(1, 1)]
    [InlineData(5, 5)]
    [InlineData(50, 8)]
    public void Count_GivesThePlacesUpToTheNumber(int count, int expected)
    {
        var runs = RankedRuns(8).ToArray();

        var awarded = AwardCalculator.Awarded(Scores(runs), Rule(AwardRule.Count, count));

        Assert.Equal(expected, awarded.Count);
    }

    [Fact]
    public void Count_WithClearOnly_GivesOnlyClearRunsWithinTheNumber()
    {
        var first = Ranked(1);
        var scores = Scores(first, Ranked(2, faults: 5), Ranked(3));

        var awarded = AwardCalculator.Awarded(scores, Rule(AwardRule.Count, 2, clearOnly: true));

        Assert.Equal([first.Key], awarded);
    }

    [Fact]
    public void ARunThatHasNotBeenScored_GetsNothing()
    {
        var scores = Scores(
            Ranked(1),
            new(Guid.NewGuid(), new EntryScore(0, 0, 0, null, ScoreState.Unscored)),
            new(Guid.NewGuid(), new EntryScore(0, 0, 0, null, ScoreState.NotArrived)));

        Assert.Single(AwardCalculator.Awarded(scores, Rule(AwardRule.AllFinished)));
    }

    [Theory]
    [InlineData(null, null, false, true)]
    [InlineData(AwardRule.AllFinished, null, false, true)]
    [InlineData(AwardRule.AllClear, null, false, true)]
    [InlineData(AwardRule.Top3, null, true, true)]
    [InlineData(AwardRule.BestPercent15, null, true, true)]
    [InlineData(AwardRule.Count, 0, false, true)]
    [InlineData(AwardRule.Count, 12, true, true)]
    [InlineData(AwardRule.Count, null, false, false)]   // a count is needed
    [InlineData(AwardRule.Count, -1, false, false)]
    [InlineData(AwardRule.Top3, 3, false, false)]       // a count belongs to Count only
    [InlineData(null, 3, false, false)]
    [InlineData(AwardRule.AllFinished, null, true, false)]  // ClearOnly makes no sense here
    [InlineData(AwardRule.AllClear, null, true, false)]
    [InlineData(null, null, true, false)]
    [InlineData((AwardRule)99, null, false, false)]
    public void Validate_AcceptsOnlyMeaningfulCombinations(AwardRule? rule, int? count, bool clearOnly, bool valid)
    {
        var error = new AwardSetting(rule, count, clearOnly).Validate();

        Assert.Equal(valid, error is null);
    }
}
