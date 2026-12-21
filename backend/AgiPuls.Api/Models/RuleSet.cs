namespace AgiPuls.Api.Models;

public class RuleSet
{
    // Seeded id of the official rules, the default for a new class.
    public static readonly Guid OfficialRulesId = Guid.Parse("2885d65b-af59-4d90-aadc-af1c0bc2ede6");

    public Guid Id { get; set; } = Guid.NewGuid();
    public required string Name { get; set; }
    public bool IsSystem { get; set; }
    public bool TimeFaultsEnabled { get; set; }
    public bool AllowNoTimeResults { get; set; }
    public bool RefusalCounts { get; set; }
    public int? MaxRefusalsBeforeDQ { get; set; }
    public int RefusalPenaltyValue { get; set; }
    public int CourseFaultPenaltyValue { get; set; }

    // False for e.g. Clear round, where the reference time doesn't affect any result.
    public bool UsesReferenceTime => TimeFaultsEnabled && !AllowNoTimeResults;
}
