using AgiPuls.Api.Models;
using AgiPuls.Api.Scoring;

namespace AgiPuls.Api.Tests;

public class PlacementCalculatorTests
{
    private const decimal ReferenceTime = 35.5m;

    // The four system rule sets, as seeded in AgiPulsDbContext.
    private static RuleSet OfficialRules() => new()
    {
        Name = "Official rules", TimeFaultsEnabled = true, AllowNoTimeResults = false, RefusalCounts = true,
        MaxRefusalsBeforeDQ = 3, RefusalPenaltyValue = 5, CourseFaultPenaltyValue = 5,
    };

    private static RuleSet NoRefusals() => new()
    {
        Name = "No refusals", TimeFaultsEnabled = true, AllowNoTimeResults = false, RefusalCounts = false,
        RefusalPenaltyValue = 5, CourseFaultPenaltyValue = 5,
    };

    private static RuleSet FiveRefusals() => new()
    {
        Name = "5 refusals", TimeFaultsEnabled = true, AllowNoTimeResults = false, RefusalCounts = true,
        MaxRefusalsBeforeDQ = 5, RefusalPenaltyValue = 5, CourseFaultPenaltyValue = 5,
    };

    private static RuleSet ClearRound() => new()
    {
        Name = "Clear round", TimeFaultsEnabled = false, AllowNoTimeResults = true, RefusalCounts = true,
        MaxRefusalsBeforeDQ = 3, RefusalPenaltyValue = 5, CourseFaultPenaltyValue = 5,
    };

    private static Entry RunOf(
        int refusals = 0, int courseFaults = 0, decimal? time = null, bool completed = true,
        bool disqualified = false, AttendanceStatus attendance = AttendanceStatus.Present)
    {
        var entry = new Entry();
        entry.Result = new Result
        {
            EntryId = entry.Id,
            Refusals = refusals,
            CourseFaults = courseFaults,
            TimeSeconds = time,
            IsCompleted = completed,
            IsDisqualified = disqualified,
            AttendanceStatus = attendance,
        };
        return entry;
    }

    private static IReadOnlyDictionary<Guid, EntryScore> Score(RuleSet ruleSet, params Entry[] entries) =>
        PlacementCalculator.Calculate(entries, ruleSet, ReferenceTime);

    [Fact]
    public void AStruckEntry_IsLeftOutAndDoesNotAffectThePlacements()
    {
        var struck = RunOf(time: 30m);
        struck.IsStruck = true;
        var other = RunOf(time: 32m);

        var scores = Score(OfficialRules(), struck, other);

        Assert.DoesNotContain(struck.Id, scores.Keys);
        Assert.Equal(1, scores[other.Id].Placement);
    }

    // --- Faults ---

    [Fact]
    public void OfficialRules_AddsCourseFaultsRefusalsAndTimeFaults()
    {
        var run = RunOf(refusals: 1, courseFaults: 2, time: 39.62m);

        var score = Score(OfficialRules(), run)[run.Id];

        Assert.Equal(15m, score.CourseFaultPoints);
        Assert.Equal(4.12m, score.TimeFaults);
        Assert.Equal(19.12m, score.TotalFaults);
    }

    [Fact]
    public void RunExactlyAtTheReferenceTime_HasNoTimeFault()
    {
        var run = RunOf(time: ReferenceTime);

        Assert.Equal(0m, Score(OfficialRules(), run)[run.Id].TimeFaults);
    }

    [Fact]
    public void RunATenthOfASecondOverTheReferenceTime_HasATimeFault()
    {
        var run = RunOf(time: 35.6m);

        Assert.Equal(0.1m, Score(OfficialRules(), run)[run.Id].TimeFaults);
    }

    [Fact]
    public void RunAHundredthOfASecondOverTheReferenceTime_CostsAHundredth()
    {
        var run = RunOf(time: 35.51m);

        Assert.Equal(0.01m, Score(OfficialRules(), run)[run.Id].TimeFaults);
    }

    [Fact]
    public void RunFasterThanTheReferenceTime_HasNoNegativeTimeFault()
    {
        var run = RunOf(time: 30m);

        Assert.Equal(0m, Score(OfficialRules(), run)[run.Id].TotalFaults);
    }

    [Fact]
    public void WhenRefusalsDoNotCount_TheyAddNoFaults()
    {
        var run = RunOf(refusals: 2, courseFaults: 1, time: 30m);

        var score = Score(NoRefusals(), run)[run.Id];

        Assert.Equal(5m, score.CourseFaultPoints);
    }

    [Fact]
    public void FiveRefusals_CountsEachRefusalAsAFault()
    {
        var run = RunOf(refusals: 4, time: 30m);

        Assert.Equal(20m, Score(FiveRefusals(), run)[run.Id].TotalFaults);
    }

    [Fact]
    public void ClearRound_IgnoresTimeButCountsCourseFaultsAndRefusals()
    {
        var run = RunOf(refusals: 1, courseFaults: 1, time: 90m);

        var score = Score(ClearRound(), run)[run.Id];

        Assert.Equal(0m, score.TimeFaults);
        Assert.Equal(10m, score.TotalFaults);
    }

    [Fact]
    public void WhenTimeFaultsAreDisabled_SlowRunsAreNotPenalised()
    {
        var rules = OfficialRules();
        rules.TimeFaultsEnabled = false;
        var run = RunOf(time: 90m);

        Assert.Equal(0m, Score(rules, run)[run.Id].TimeFaults);
    }

    [Fact]
    public void WithoutAReferenceTime_NoTimeFaultsAreCounted()
    {
        var run = RunOf(time: 90m);

        var scores = PlacementCalculator.Calculate([run], OfficialRules(), referenceTime: null);

        Assert.Equal(0m, scores[run.Id].TimeFaults);
    }

    [Fact]
    public void PenaltyValuesComeFromTheRuleSet()
    {
        var rules = OfficialRules();
        rules.CourseFaultPenaltyValue = 3;
        rules.RefusalPenaltyValue = 2;
        var run = RunOf(refusals: 2, courseFaults: 2, time: 30m);

        Assert.Equal(10m, Score(rules, run)[run.Id].CourseFaultPoints);
    }

    // --- Placement ---

    [Fact]
    public void CompletedRuns_AreRankedByTotalAscending()
    {
        var slow = RunOf(time: 40m);   // 4.5 time faults
        var fault = RunOf(courseFaults: 1, time: 30m); // 5
        var clean = RunOf(time: 30m);  // 0

        var scores = Score(OfficialRules(), slow, fault, clean);

        Assert.Equal(1, scores[clean.Id].Placement);
        Assert.Equal(2, scores[slow.Id].Placement);
        Assert.Equal(3, scores[fault.Id].Placement);
    }

    [Fact]
    public void EqualTotal_IsDecidedByTheFasterTime()
    {
        var faster = RunOf(time: 30m);
        var slower = RunOf(time: 32m);

        var scores = Score(OfficialRules(), slower, faster);

        Assert.Equal(1, scores[faster.Id].Placement);
        Assert.Equal(2, scores[slower.Id].Placement);
    }

    [Fact]
    public void ExactlyEqualRuns_ShareAPlaceAndTheNextPlaceIsSkipped()
    {
        var a = RunOf(time: 30m);
        var b = RunOf(time: 30m);
        var c = RunOf(time: 31m);

        var scores = Score(OfficialRules(), a, b, c);

        Assert.Equal(1, scores[a.Id].Placement);
        Assert.Equal(1, scores[b.Id].Placement);
        Assert.Equal(3, scores[c.Id].Placement);
    }

    [Fact]
    public void ClearRound_TimeDoesNotBreakTies()
    {
        var a = RunOf(time: 20m);
        var b = RunOf(time: 60m);
        var c = RunOf(completed: true); // no time taken at all
        var withFault = RunOf(courseFaults: 1);

        var scores = Score(ClearRound(), a, b, c, withFault);

        Assert.Equal(1, scores[a.Id].Placement);
        Assert.Equal(1, scores[b.Id].Placement);
        Assert.Equal(1, scores[c.Id].Placement);
        Assert.Equal(4, scores[withFault.Id].Placement);
    }

    // --- Who gets ranked ---

    [Fact]
    public void RunThatIsNotCompleted_IsNotRankedAndDoesNotAffectOthers()
    {
        var running = RunOf(time: 30m, completed: false);
        var done = RunOf(time: 40m);

        var scores = Score(OfficialRules(), running, done);

        Assert.Equal(ScoreState.Unscored, scores[running.Id].State);
        Assert.Null(scores[running.Id].Placement);
        Assert.Equal(1, scores[done.Id].Placement);
    }

    [Fact]
    public void DisqualifiedRun_IsNotRankedEvenWhenNotCompleted()
    {
        var disqualified = RunOf(refusals: 3, completed: false, disqualified: true);
        var done = RunOf(time: 40m);

        var scores = Score(OfficialRules(), disqualified, done);

        Assert.Equal(ScoreState.Disqualified, scores[disqualified.Id].State);
        Assert.Null(scores[disqualified.Id].Placement);
        Assert.Equal(1, scores[done.Id].Placement);
    }

    [Fact]
    public void DisqualifiedRunThatWasCompleted_IsStillNotRanked()
    {
        var disqualified = RunOf(time: 30m, disqualified: true);

        var score = Score(OfficialRules(), disqualified)[disqualified.Id];

        Assert.Equal(ScoreState.Disqualified, score.State);
        Assert.Null(score.Placement);
    }

    [Fact]
    public void NotArrivedRun_IsNotRankedAndDoesNotAffectOthers()
    {
        var absent = RunOf(attendance: AttendanceStatus.NotArrived);
        var done = RunOf(time: 40m);

        var scores = Score(OfficialRules(), absent, done);

        Assert.Equal(ScoreState.NotArrived, scores[absent.Id].State);
        Assert.Null(scores[absent.Id].Placement);
        Assert.Equal(1, scores[done.Id].Placement);
    }

    [Fact]
    public void EntryWithoutAResult_IsLeftOut()
    {
        var notStarted = new Entry();

        var scores = Score(OfficialRules(), notStarted);

        Assert.Empty(scores);
    }
}
