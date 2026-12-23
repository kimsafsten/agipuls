namespace AgiPuls.Api.Models;

// One emailed link for resetting an organizer's password. The link carries the token itself. Only a
// hash of it is stored, so a copy of the database cannot be used to reset anyone's password.
public class PasswordResetToken
{
    // Length of a SHA-256 hash written as hexadecimal.
    public const int TokenHashLength = 64;

    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid OrganizerId { get; set; }
    public required string TokenHash { get; set; }
    public DateTimeOffset ExpiresAt { get; set; }
    // Set when the link has been used. A link works once.
    public DateTimeOffset? UsedAt { get; set; }
}
