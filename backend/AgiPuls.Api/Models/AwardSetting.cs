using System.Text.Json.Serialization;

namespace AgiPuls.Api.Models;

// Who gets a prize or a rosette. Declared in the order the admin is offered them.
public enum AwardRule { AllFinished, AllClear, Top3, BestPercent15, Count }

// One prize or rosette setting of a class. Rule is null while the admin hasn't said (declined).
// Count is only set for AwardRule.Count. ClearOnly additionally requires a run without faults, and
// only means something for the rules that go by placement. ClearOnly is JsonRequired because this type
// is also read from request bodies: a missing flag would otherwise arrive as false.
public record AwardSetting(AwardRule? Rule, int? Count, [property: JsonRequired] bool ClearOnly)
{
    // No class has more dogs than this, so a higher count can only be a typo.
    public const int MaxCount = 1000;

    public static readonly AwardSetting Unset = new(null, null, false);

    // What the admin can have copied to the other classes of the same level: a rule that holds
    // for any class. Declining says nothing, and a count belongs to the one class it was set for.
    public bool CanSpread() => Rule is not (null or AwardRule.Count);

    // The setting to copy to the other classes when the admin asks for that: the requested one if it
    // can be copied and is a change for this class, otherwise null. What a class already has was
    // either chosen for it or copied before, so it is left as it is.
    public static AwardSetting? ToSpread(AwardSetting? requested, AwardSetting current) =>
        requested is not null && requested.CanSpread() && requested != current ? requested : null;

    // Why the setting is not valid, or null.
    public string? Validate()
    {
        if (Rule is { } rule && !Enum.IsDefined(rule))
        {
            return "Unknown award rule.";
        }

        if (Rule == AwardRule.Count)
        {
            if (Count is null or < 0 or > MaxCount)
            {
                return $"Count must be between 0 and {MaxCount} when the rule is Count.";
            }
        }
        else if (Count is not null)
        {
            return "Count can only be set when the rule is Count.";
        }

        if (ClearOnly && Rule is not (AwardRule.Top3 or AwardRule.BestPercent15 or AwardRule.Count))
        {
            return "ClearOnly can only be combined with Top3, BestPercent15 or Count.";
        }

        return null;
    }
}
