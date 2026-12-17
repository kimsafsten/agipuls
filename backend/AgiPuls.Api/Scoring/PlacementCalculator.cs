using AgiPuls.Api.Models;

namespace AgiPuls.Api.Scoring;

public enum ScoreState { Ranked, Disqualified, Unscored, NotArrived }

public record EntryScore(
    decimal CourseFaultPoints, decimal TimeFaults, decimal TotalFaults, int? Placement, ScoreState State);

// Pure scoring: no database access, everything is read from the class's RuleSet.
public static class PlacementCalculator
{
    private readonly record struct Run(Guid EntryId, decimal Total, decimal? Time);

    // Entries without a Result (class not started) and struck entries are left out of the returned scores.
    public static IReadOnlyDictionary<Guid, EntryScore> Calculate(
        IEnumerable<Entry> entries, RuleSet ruleSet, decimal? referenceTime)
    {
        var scores = new Dictionary<Guid, EntryScore>();
        var ranked = new List<Run>();

        foreach (var entry in entries)
        {
            // A struck entry takes no part: no score, no placement.
            if (entry.IsStruck || entry.Result is not { } result)
            {
                continue;
            }

            if (result.AttendanceStatus == AttendanceStatus.NotArrived)
            {
                scores[entry.Id] = new EntryScore(0, 0, 0, null, ScoreState.NotArrived);
                continue;
            }

            var courseFaultPoints = CourseFaultPoints(result, ruleSet);
            var timeFaults = TimeFaults(result, ruleSet, referenceTime);
            var total = courseFaultPoints + timeFaults;

            // A disqualification is final on its own; every other run needs to be marked completed.
            var state = result.IsDisqualified ? ScoreState.Disqualified
                : result.IsCompleted ? ScoreState.Ranked
                : ScoreState.Unscored;

            scores[entry.Id] = new EntryScore(courseFaultPoints, timeFaults, total, null, state);
            if (state == ScoreState.Ranked)
            {
                ranked.Add(new Run(entry.Id, total, TieBreakTime(result, ruleSet)));
            }
        }

        // Standard competition ranking: 1 + the number of strictly better runs, so exact ties share a place.
        foreach (var run in ranked)
        {
            var placement = 1 + ranked.Count(other => IsBetter(other, run));
            scores[run.EntryId] = scores[run.EntryId] with { Placement = placement };
        }

        return scores;
    }

    private static decimal CourseFaultPoints(Result result, RuleSet ruleSet) =>
        result.CourseFaults * ruleSet.CourseFaultPenaltyValue
        + (ruleSet.RefusalCounts ? result.Refusals * ruleSet.RefusalPenaltyValue : 0);

    // Time only counts when the rule set enables it and doesn't waive it (AllowNoTimeResults).
    private static decimal TimeFaults(Result result, RuleSet ruleSet, decimal? referenceTime) =>
        ruleSet.UsesReferenceTime
            && result.TimeSeconds is { } time && referenceTime is { } reference
            ? Math.Max(0, time - reference)
            : 0;

    // A faster time breaks a tie in total, but only where time is taken at all.
    private static decimal? TieBreakTime(Result result, RuleSet ruleSet) =>
        ruleSet.AllowNoTimeResults ? null : result.TimeSeconds;

    // A missing time never compares as faster, so runs without one stay tied on total.
    private static bool IsBetter(Run a, Run b) =>
        a.Total < b.Total || (a.Total == b.Total && a.Time < b.Time);
}
