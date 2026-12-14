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

    // Changes whenever entries are added, so that saving a class loaded before that fails.
    public Guid EntriesVersion { get; set; }
}
