namespace AgiPuls.Api.Auth;

// What a new password has to meet. Existing passwords are not checked: they are only known as hashes.
public static class PasswordPolicy
{
    public const int MinLength = 8;
    public const string TooCommonMessage =
        "The password is too common or the same as the account name. Choose another one.";

    // Likely guesses that the international list lacks: it is old, and it is in English.
    private static readonly string[] ExtraGuesses =
    [
        "password12", "password123", "password1234", "p@ssw0rd", "p@ssw0rd1", "admin123", "admin1234",
        "welcome123", "sunshine1", "letmein123", "qwerty1234", "changeme123", "changeme123!",
        "lösenord", "lösenord1", "lösenord123", "hejhej123", "hejhejhej", "sommar2026", "sommar2027",
        "vinter2026", "vinter2027", "agipuls123", "agipuls2026", "agipuls2027", "agility1", "agility123",
        "agility2026", "agility2027", "hundsport", "hundsport1", "hundar123", "sekreterare", "sekreterare1",
    ];

    private static readonly HashSet<string> CommonPasswords = LoadCommonPasswords();

    // Returns what is wrong with a new password, or null when it can be used.
    public static string? Validate(string? password, string accountName)
    {
        // Spaces first and last do not count, or they could pad a short password past the minimum.
        var candidate = password?.Trim() ?? "";
        if (candidate.Length < MinLength)
        {
            return $"Password must be at least {MinLength} characters.";
        }

        return CommonPasswords.Contains(candidate) || candidate.Equals(accountName, StringComparison.OrdinalIgnoreCase)
            ? TooCommonMessage
            : null;
    }

    // common-passwords.txt is built into the assembly. Its origin is in common-passwords.LICENSE.txt.
    private static HashSet<string> LoadCommonPasswords()
    {
        using var stream = typeof(PasswordPolicy).Assembly.GetManifestResourceStream("common-passwords.txt")
            ?? throw new InvalidOperationException("The list of common passwords is missing from the build.");
        using var reader = new StreamReader(stream);

        var passwords = new HashSet<string>(ExtraGuesses,StringComparer.OrdinalIgnoreCase);
        while (reader.ReadLine() is { } line)
        {
            passwords.Add(line);
        }

        return passwords;
    }
}
