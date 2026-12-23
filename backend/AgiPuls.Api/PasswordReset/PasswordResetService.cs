using System.Buffers.Text;
using System.Security.Cryptography;
using System.Text;
using AgiPuls.Api.Auth;
using AgiPuls.Api.Data;
using AgiPuls.Api.Email;
using AgiPuls.Api.Models;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;

namespace AgiPuls.Api.PasswordReset;

public enum ResetOutcome
{
    Done,
    // Unknown, used or expired. The three are not told apart.
    InvalidLink,
    InvalidPassword,
}

public record ResetResult(ResetOutcome Outcome, string? PasswordError = null);

// Emails an organizer a link for choosing a new password, and takes the new password when the link is used.
// The link holds a random token. Only its hash is stored, so a copy of the database cannot be used to
// reset anyone's password.
public class PasswordResetService(
    AgiPulsDbContext db,
    IEmailSender email,
    IConfiguration configuration,
    TimeProvider time,
    IPasswordHasher<Organizer> hasher,
    LoginAttemptTracker attempts)
{
    public static readonly TimeSpan Lifetime = TimeSpan.FromHours(1);

    // Stops someone from filling another person's inbox, whatever addresses the requests come from.
    public static readonly TimeSpan MinTimeBetweenEmails = TimeSpan.FromMinutes(2);

    public const string Subject = "Återställ ditt lösenord för AgiPuls";

    private const int TokenBytes = 32;
    // A token is 43 characters. Anything much longer is not one, and need not be hashed.
    private const int MaxTokenLength = 128;
    private const int MaxEmailLength = 254;

    // Creates the link and emails it, if an organizer has this address. Does nothing otherwise, and says
    // nothing about which it was: the caller answers the same either way.
    public async Task IssueAsync(string address, CancellationToken cancellationToken = default)
    {
        var publicUrl = configuration["App:PublicUrl"]?.Trim().TrimEnd('/');
        if (!Uri.TryCreate(publicUrl, UriKind.Absolute, out var baseUri) || baseUri.Scheme is not ("http" or "https"))
        {
            throw new InvalidOperationException("App:PublicUrl must be set to the address of the site.");
        }

        var normalized = address.Trim().ToLowerInvariant();
        if (normalized.Length == 0 || normalized.Length > MaxEmailLength)
        {
            return;
        }

        var organizer = await db.Organizers.SingleOrDefaultAsync(o => o.Email.ToLower() == normalized, cancellationToken);
        if (organizer is null)
        {
            return;
        }

        var now = time.GetUtcNow();
        var earlier = await db.PasswordResetTokens
            .Where(t => t.OrganizerId == organizer.Id)
            .ToListAsync(cancellationToken);

        // A token has no creation time of its own: it is made Lifetime before it expires.
        if (earlier.Any(t => t.ExpiresAt - Lifetime > now - MinTimeBetweenEmails))
        {
            return;
        }

        var token = Base64Url.EncodeToString(RandomNumberGenerator.GetBytes(TokenBytes));
        var record = new PasswordResetToken
        {
            OrganizerId = organizer.Id,
            TokenHash = Hash(token),
            ExpiresAt = now + Lifetime,
        };

        // Only the newest link works, and old rows do not pile up.
        db.PasswordResetTokens.RemoveRange(earlier);
        db.PasswordResetTokens.Add(record);
        await db.SaveChangesAsync(cancellationToken);

        try
        {
            // The token goes after a #, so it is never sent to a server or in a Referer header.
            var link = $"{publicUrl}/reset-password#token={token}";
            await email.SendAsync(new EmailMessage(organizer.Email, Subject, Body(link)), cancellationToken);
        }
        catch
        {
            // A link nobody received would only block the next try.
            db.PasswordResetTokens.Remove(record);
            await db.SaveChangesAsync(CancellationToken.None);
            throw;
        }
    }

    // Sets the new password if the token is good. A token works once. Two requests with the same token at
    // the same moment could both succeed, which gives the holder nothing they did not already have.
    public async Task<ResetResult> ResetAsync(
        string? token, string? password, CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrEmpty(token) || token.Length > MaxTokenLength)
        {
            return new ResetResult(ResetOutcome.InvalidLink);
        }

        var hash = Hash(token);
        var now = time.GetUtcNow();
        var record = await db.PasswordResetTokens.SingleOrDefaultAsync(t => t.TokenHash == hash, cancellationToken);
        if (record is null || record.UsedAt is not null || record.ExpiresAt <= now)
        {
            return new ResetResult(ResetOutcome.InvalidLink);
        }

        var organizer = await db.Organizers.SingleOrDefaultAsync(o => o.Id == record.OrganizerId, cancellationToken);
        if (organizer is null)
        {
            return new ResetResult(ResetOutcome.InvalidLink);
        }

        var error = PasswordPolicy.Validate(password, organizer.Email);
        if (error is not null)
        {
            return new ResetResult(ResetOutcome.InvalidPassword, error);
        }

        organizer.PasswordHash = hasher.HashPassword(organizer, password!);
        // Ends every session that was signed in with the old password.
        organizer.SecurityStamp = Guid.NewGuid();
        record.UsedAt = now;
        await db.SaveChangesAsync(cancellationToken);

        // The organizer may have been locked out by failed attempts before asking for the link.
        attempts.Clear(organizer.Email.ToLowerInvariant());

        return new ResetResult(ResetOutcome.Done);
    }

    public static string Hash(string token) =>
        Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(token)));

    private static string Body(string link) =>
        $"""
        Hej!

        Någon har bett om att få återställa lösenordet för ditt AgiPuls-konto. Öppna länken nedan för att välja ett nytt lösenord. Länken fungerar en gång och gäller i en timme.

        {link}

        Har du inte bett om detta kan du bortse från det här mejlet. Ditt lösenord ändras inte.

        AgiPuls
        """;
}
