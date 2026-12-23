using System.Text.RegularExpressions;

namespace AgiPuls.Api.Validation;

// How long the text an organizer types may be. Without a limit a single request can store megabytes,
// and the public pages then serve it to everyone. The frontend repeats these as maxLength on its
// fields (src/lib/inputLimits.ts), so change both together.
public static partial class InputLimits
{
    public const int CompetitionName = 100;
    public const int Location = 100;
    public const int Email = 254; // the longest address SMTP allows
    public const int JudgeName = 100;
    public const int CustomLevelName = 50;
    public const int HandlerName = 100;
    public const int DogName = 50;
    public const int Breed = 50;

    // No dog is older, and DateOnly cannot hold year 0, which the import accepted as "0000".
    public static readonly DateOnly EarliestBirthDate = new(1900, 1, 1);

    // Returns what is wrong with a value, or null when it fits. Callers pass the value that is
    // stored, so that padding with spaces can't get past the limit.
    public static string? TooLong(string value, int maxLength, string field) =>
        value.Length > maxLength ? $"{field} must be at most {maxLength} characters." : null;

    // The address ends up in a public mailto: link, which treats ?, & and = as the start of a subject,
    // a body or more recipients. So only letters, digits and . _ + - are allowed before the @, and the
    // host is dot-separated parts with at least one dot. MailAddress was tried first, but it accepts
    // "x@b.se?subject=hi". \z, not $, since $ also matches before a final line break.
    // The frontend has the same rule (EMAIL_PATTERN in src/lib/inputLimits.ts).
    public static bool IsEmailAddress(string value) => value.Length <= Email && EmailPattern().IsMatch(value);

    [GeneratedRegex(@"^[\p{L}\p{N}._+\-]+@([\p{L}\p{N}\-]+\.)+[\p{L}\p{N}\-]+\z")]
    private static partial Regex EmailPattern();
}
