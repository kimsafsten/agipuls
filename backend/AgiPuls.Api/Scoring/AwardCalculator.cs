using AgiPuls.Api.Models;

namespace AgiPuls.Api.Scoring;

// Pure, like PlacementCalculator: works out who gets a prize or a rosette from the scores of a class.
public static class AwardCalculator
{
    private const int BestPercent = 15;

    // The entries that get the award. Only ranked runs can: a disqualified run never does. A shared
    // place counts as one, so everyone who shares the last awarded place gets the award too.
    public static IReadOnlySet<Guid> Awarded(IReadOnlyDictionary<Guid, EntryScore> scores, AwardSetting setting)
    {
        if (setting.Rule is not { } rule)
        {
            return new HashSet<Guid>();
        }

        var ranked = scores.Where(s => s.Value.State == ScoreState.Ranked).ToList();
        var placeLimit = PlaceLimit(rule, setting, ranked.Count + scores.Count(s => s.Value.State == ScoreState.Disqualified));
        var clearOnly = setting.ClearOnly || rule == AwardRule.AllClear;

        return ranked
            .Where(s => placeLimit is null || s.Value.Placement <= placeLimit)
            .Where(s => !clearOnly || s.Value.TotalFaults == 0)
            .Select(s => s.Key)
            .ToHashSet();
    }

    // The last place that gets the award, or null when every ranked run does (subject to ClearOnly).
    // For the 15 % rule, `started` counts the dogs that ran: ranked and disqualified runs.
    private static int? PlaceLimit(AwardRule rule, AwardSetting setting, int started) => rule switch
    {
        AwardRule.AllFinished or AwardRule.AllClear => null,
        AwardRule.Top3 => 3,
        AwardRule.BestPercent15 => (started * BestPercent + 99) / 100,
        AwardRule.Count => setting.Count ?? 0,
        _ => throw new ArgumentOutOfRangeException(nameof(setting), rule, "Unknown award rule."),
    };
}
