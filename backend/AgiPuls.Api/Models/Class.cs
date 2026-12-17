namespace AgiPuls.Api.Models;

public class Class
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid CompetitionId { get; set; }
    public Competition? Competition { get; set; }
    public Guid RuleSetId { get; set; }
    public RuleSet? RuleSet { get; set; }

    public ClassType Type { get; set; }
    public ClassLevel Level { get; set; }
    public string CustomLevelName { get; set; } = "";
    public SizeCategory SizeCategory { get; set; }

    public string JudgeName { get; set; } = "";
    public int? CourseLength { get; set; }
    public decimal? ReferenceTime { get; set; }

    // Set by the secretary. A confirmed reference time can't be changed, and a class with time
    // faults can't be finished without it.
    public bool ReferenceTimeConfirmed { get; set; }
    public ClassStatus Status { get; set; } = ClassStatus.Draft;

    // Who gets a prize and a rosette. Null rules mean the admin hasn't said (yet); then nobody does.
    // See AwardSetting, and Prize/Rosette below for the three columns of each as one value.
    public AwardRule? PrizeRule { get; set; }
    public int? PrizeCount { get; set; }
    public bool PrizeClearOnly { get; set; }
    public AwardRule? RosetteRule { get; set; }
    public int? RosetteCount { get; set; }
    public bool RosetteClearOnly { get; set; }

    public AwardSetting Prize
    {
        get => new(PrizeRule, PrizeCount, PrizeClearOnly);
        set => (PrizeRule, PrizeCount, PrizeClearOnly) = (value.Rule, value.Count, value.ClearOnly);
    }

    public AwardSetting Rosette
    {
        get => new(RosetteRule, RosetteCount, RosetteClearOnly);
        set => (RosetteRule, RosetteCount, RosetteClearOnly) = (value.Rule, value.Count, value.ClearOnly);
    }

    // Changes whenever entries are added, so that saving a class loaded before that fails.
    public Guid EntriesVersion { get; set; }
}
