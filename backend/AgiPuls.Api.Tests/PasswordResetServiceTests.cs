using AgiPuls.Api.Auth;
using AgiPuls.Api.Data;
using AgiPuls.Api.Email;
using AgiPuls.Api.Models;
using AgiPuls.Api.PasswordReset;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;

namespace AgiPuls.Api.Tests;

public class PasswordResetServiceTests
{
    private const string Email = "anna@example.com";
    private const string OldPassword = "the-old-password-1";
    private const string NewPassword = "a-brand-new-password-2";
    private const string LinkStart = "https://site.example/reset-password#token=";

    private sealed class TestClock : TimeProvider
    {
        public DateTimeOffset Now { get; set; } = new(2027, 1, 10, 12, 0, 0, TimeSpan.Zero);

        public override DateTimeOffset GetUtcNow() => Now;
    }

    private sealed class Fixture : IDisposable
    {
        private readonly PasswordHasher<Organizer> hasher = new();

        public AgiPulsDbContext Db { get; } = new(new DbContextOptionsBuilder<AgiPulsDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString())
            .Options);
        public CapturingEmailSender Emails { get; } = new();
        public TestClock Clock { get; } = new();
        public LoginAttemptTracker Attempts { get; }
        public PasswordResetService Service { get; }
        public Organizer Organizer { get; }

        public Fixture(string? publicUrl = "https://site.example/")
        {
            Attempts = new LoginAttemptTracker(Clock);
            var configuration = new ConfigurationBuilder()
                .AddInMemoryCollection(publicUrl is null ? [] : [new("App:PublicUrl", publicUrl)])
                .Build();
            Service = new PasswordResetService(Db, Emails, configuration, Clock, hasher, Attempts);

            Organizer = new Organizer { Name = "Club", Email = Email, PasswordHash = "" };
            Organizer.PasswordHash = hasher.HashPassword(Organizer, OldPassword);
            Db.Organizers.Add(Organizer);
            Db.SaveChanges();
        }

        public bool PasswordIs(string password) =>
            hasher.VerifyHashedPassword(Organizer, Organizer.PasswordHash, password) != PasswordVerificationResult.Failed;

        public void Dispose() => Db.Dispose();
    }

    // The link is the only line that starts with the address of the site.
    private static string TokenIn(EmailMessage message)
    {
        var link = message.Body.Split('\n').Single(line => line.StartsWith(LinkStart, StringComparison.Ordinal));
        return link[LinkStart.Length..].Trim();
    }

    private static async Task<string> RequestLinkAsync(Fixture fixture)
    {
        await fixture.Service.IssueAsync(Email);
        return TokenIn(fixture.Emails.Sent.Last());
    }

    [Fact]
    public async Task A_known_address_gets_one_email_with_a_link()
    {
        using var fixture = new Fixture();

        await fixture.Service.IssueAsync(Email);

        var message = Assert.Single(fixture.Emails.Sent);
        Assert.Equal(Email, message.To);
        Assert.Equal(PasswordResetService.Subject, message.Subject);
        Assert.NotEmpty(TokenIn(message));
    }

    [Fact]
    public async Task Only_a_hash_of_the_token_is_stored()
    {
        using var fixture = new Fixture();

        var token = await RequestLinkAsync(fixture);

        var stored = await fixture.Db.PasswordResetTokens.SingleAsync();
        Assert.NotEqual(token, stored.TokenHash);
        Assert.Equal(PasswordResetService.Hash(token), stored.TokenHash);
        Assert.Equal(fixture.Organizer.Id, stored.OrganizerId);
        Assert.Equal(fixture.Clock.Now, stored.CreatedAt);
        Assert.Equal(fixture.Clock.Now + PasswordResetService.Lifetime, stored.ExpiresAt);
    }

    [Fact]
    public async Task Two_requests_give_two_different_tokens()
    {
        using var fixture = new Fixture();

        var first = await RequestLinkAsync(fixture);
        fixture.Clock.Now += PasswordResetService.MinTimeBetweenEmails + TimeSpan.FromSeconds(1);
        var second = await RequestLinkAsync(fixture);

        Assert.NotEqual(first, second);
    }

    [Fact]
    public async Task An_unknown_address_gets_no_email_and_leaves_nothing_behind()
    {
        using var fixture = new Fixture();

        await fixture.Service.IssueAsync("nobody@example.com");

        Assert.Empty(fixture.Emails.Sent);
        Assert.Empty(fixture.Db.PasswordResetTokens);
    }

    [Theory]
    [InlineData("")]
    [InlineData("   ")]
    public async Task An_empty_address_is_ignored(string address)
    {
        using var fixture = new Fixture();

        await fixture.Service.IssueAsync(address);

        Assert.Empty(fixture.Emails.Sent);
    }

    [Fact]
    public async Task An_address_that_is_far_too_long_is_ignored()
    {
        using var fixture = new Fixture();

        await fixture.Service.IssueAsync(new string('a', 5000) + "@example.com");

        Assert.Empty(fixture.Emails.Sent);
    }

    [Fact]
    public async Task The_address_is_matched_without_regard_to_case_and_spaces()
    {
        using var fixture = new Fixture();

        await fixture.Service.IssueAsync("  Anna@Example.COM ");

        // The email goes to the address as it is stored.
        Assert.Equal(Email, Assert.Single(fixture.Emails.Sent).To);
    }

    [Fact]
    public async Task A_second_request_within_the_minimum_time_sends_nothing()
    {
        using var fixture = new Fixture();
        await fixture.Service.IssueAsync(Email);

        fixture.Clock.Now += PasswordResetService.MinTimeBetweenEmails - TimeSpan.FromSeconds(1);
        await fixture.Service.IssueAsync(Email);

        Assert.Single(fixture.Emails.Sent);
        Assert.Single(fixture.Db.PasswordResetTokens);
    }

    [Fact]
    public async Task A_new_request_after_the_minimum_time_replaces_the_old_link()
    {
        using var fixture = new Fixture();
        var oldToken = await RequestLinkAsync(fixture);

        fixture.Clock.Now += PasswordResetService.MinTimeBetweenEmails + TimeSpan.FromSeconds(1);
        var newToken = await RequestLinkAsync(fixture);

        Assert.Equal(2, fixture.Emails.Sent.Count);
        Assert.Single(fixture.Db.PasswordResetTokens);
        Assert.Equal(ResetOutcome.InvalidLink, (await fixture.Service.ResetAsync(oldToken, NewPassword)).Outcome);
        Assert.Equal(ResetOutcome.Done, (await fixture.Service.ResetAsync(newToken, NewPassword)).Outcome);
    }

    [Fact]
    public async Task A_failed_send_leaves_no_token_so_that_the_next_try_goes_through()
    {
        using var fixture = new Fixture();
        fixture.Emails.Failure = new InvalidOperationException("The mail server is down.");

        await Assert.ThrowsAsync<InvalidOperationException>(() => fixture.Service.IssueAsync(Email));
        Assert.Empty(fixture.Db.PasswordResetTokens);

        fixture.Emails.Failure = null;
        await fixture.Service.IssueAsync(Email);
        Assert.Single(fixture.Emails.Sent);
    }

    [Fact]
    public async Task A_failed_send_keeps_the_link_that_was_valid_before()
    {
        using var fixture = new Fixture();
        var oldToken = await RequestLinkAsync(fixture);
        fixture.Clock.Now += PasswordResetService.MinTimeBetweenEmails + TimeSpan.FromSeconds(1);
        fixture.Emails.Failure = new InvalidOperationException("The mail server is down.");

        await Assert.ThrowsAsync<InvalidOperationException>(() => fixture.Service.IssueAsync(Email));

        // The person may still have the first email.
        Assert.Equal(ResetOutcome.Done, (await fixture.Service.ResetAsync(oldToken, NewPassword)).Outcome);
    }

    [Fact]
    public async Task Used_and_expired_links_of_any_account_are_removed_when_a_new_link_is_made()
    {
        using var fixture = new Fixture();
        var other = new Organizer { Name = "Other club", Email = "other@example.com", PasswordHash = "" };
        fixture.Db.Organizers.Add(other);
        var now = fixture.Clock.Now;
        fixture.Db.PasswordResetTokens.AddRange(
            new PasswordResetToken
            {
                OrganizerId = other.Id, TokenHash = "expired", CreatedAt = now.AddHours(-2), ExpiresAt = now.AddHours(-1),
            },
            new PasswordResetToken
            {
                OrganizerId = other.Id, TokenHash = "used", CreatedAt = now.AddMinutes(-10),
                ExpiresAt = now.AddMinutes(50), UsedAt = now.AddMinutes(-5),
            },
            new PasswordResetToken
            {
                OrganizerId = other.Id, TokenHash = "still-good", CreatedAt = now.AddMinutes(-10), ExpiresAt = now.AddMinutes(50),
            });
        await fixture.Db.SaveChangesAsync();

        await fixture.Service.IssueAsync(Email);

        var left = await fixture.Db.PasswordResetTokens.Select(t => t.TokenHash).ToListAsync();
        Assert.Equal(2, left.Count);
        Assert.Contains("still-good", left);
        Assert.DoesNotContain("expired", left);
        Assert.DoesNotContain("used", left);
    }

    [Fact]
    public async Task The_time_between_emails_is_counted_from_when_the_link_was_made()
    {
        using var fixture = new Fixture();
        var now = fixture.Clock.Now;

        // A link that was made a minute ago but lives for a day: its expiry says nothing about its age.
        fixture.Db.PasswordResetTokens.Add(new PasswordResetToken
        {
            OrganizerId = fixture.Organizer.Id, TokenHash = "recent", CreatedAt = now.AddMinutes(-1), ExpiresAt = now.AddDays(1),
        });
        await fixture.Db.SaveChangesAsync();

        await fixture.Service.IssueAsync(Email);

        Assert.Empty(fixture.Emails.Sent);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("not a url")]
    [InlineData("ftp://site.example")]
    public async Task Without_a_valid_site_address_no_link_is_made(string? publicUrl)
    {
        using var fixture = new Fixture(publicUrl);

        await Assert.ThrowsAsync<InvalidOperationException>(() => fixture.Service.IssueAsync(Email));

        Assert.Empty(fixture.Emails.Sent);
        Assert.Empty(fixture.Db.PasswordResetTokens);
    }

    [Fact]
    public async Task A_good_link_sets_the_new_password()
    {
        using var fixture = new Fixture();
        var token = await RequestLinkAsync(fixture);

        var result = await fixture.Service.ResetAsync(token, NewPassword);

        Assert.Equal(ResetOutcome.Done, result.Outcome);
        Assert.True(fixture.PasswordIs(NewPassword));
        Assert.False(fixture.PasswordIs(OldPassword));
    }

    [Fact]
    public async Task A_reset_ends_the_sessions_that_were_signed_in_before_it()
    {
        using var fixture = new Fixture();
        var stampBefore = fixture.Organizer.SecurityStamp;

        await fixture.Service.ResetAsync(await RequestLinkAsync(fixture), NewPassword);

        Assert.NotEqual(stampBefore, fixture.Organizer.SecurityStamp);
    }

    [Fact]
    public async Task A_link_works_once()
    {
        using var fixture = new Fixture();
        var token = await RequestLinkAsync(fixture);

        await fixture.Service.ResetAsync(token, NewPassword);
        var again = await fixture.Service.ResetAsync(token, "another-new-password-3");

        Assert.Equal(ResetOutcome.InvalidLink, again.Outcome);
        Assert.True(fixture.PasswordIs(NewPassword));
        Assert.NotNull((await fixture.Db.PasswordResetTokens.SingleAsync()).UsedAt);
    }

    [Fact]
    public async Task A_link_stops_working_when_its_time_is_up()
    {
        using var fixture = new Fixture();
        var token = await RequestLinkAsync(fixture);

        fixture.Clock.Now += PasswordResetService.Lifetime;
        var result = await fixture.Service.ResetAsync(token, NewPassword);

        Assert.Equal(ResetOutcome.InvalidLink, result.Outcome);
        Assert.True(fixture.PasswordIs(OldPassword));
    }

    [Fact]
    public async Task A_link_still_works_just_before_its_time_is_up()
    {
        using var fixture = new Fixture();
        var token = await RequestLinkAsync(fixture);

        fixture.Clock.Now += PasswordResetService.Lifetime - TimeSpan.FromSeconds(1);

        Assert.Equal(ResetOutcome.Done, (await fixture.Service.ResetAsync(token, NewPassword)).Outcome);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("a-token-that-was-never-issued")]
    public async Task An_unknown_token_is_refused(string? token)
    {
        using var fixture = new Fixture();
        await RequestLinkAsync(fixture);

        var result = await fixture.Service.ResetAsync(token, NewPassword);

        Assert.Equal(ResetOutcome.InvalidLink, result.Outcome);
        Assert.True(fixture.PasswordIs(OldPassword));
    }

    [Fact]
    public async Task A_token_that_is_far_too_long_is_refused()
    {
        using var fixture = new Fixture();

        var result = await fixture.Service.ResetAsync(new string('a', 100_000), NewPassword);

        Assert.Equal(ResetOutcome.InvalidLink, result.Outcome);
    }

    [Fact]
    public async Task The_stored_hash_is_not_accepted_as_a_token()
    {
        using var fixture = new Fixture();
        await RequestLinkAsync(fixture);
        var hash = (await fixture.Db.PasswordResetTokens.SingleAsync()).TokenHash;

        var result = await fixture.Service.ResetAsync(hash, NewPassword);

        Assert.Equal(ResetOutcome.InvalidLink, result.Outcome);
    }

    [Theory]
    [InlineData("short")]
    [InlineData("password123")]
    [InlineData(null)]
    public async Task A_password_that_breaks_the_rules_is_refused_and_the_link_is_kept(string? password)
    {
        using var fixture = new Fixture();
        var token = await RequestLinkAsync(fixture);

        var result = await fixture.Service.ResetAsync(token, password);

        Assert.Equal(ResetOutcome.InvalidPassword, result.Outcome);
        Assert.False(string.IsNullOrEmpty(result.PasswordError));
        Assert.True(fixture.PasswordIs(OldPassword));
        Assert.Equal(ResetOutcome.Done, (await fixture.Service.ResetAsync(token, NewPassword)).Outcome);
    }

    [Fact]
    public async Task The_new_password_may_not_be_the_email_address()
    {
        using var fixture = new Fixture();
        var token = await RequestLinkAsync(fixture);

        var result = await fixture.Service.ResetAsync(token, Email);

        Assert.Equal(ResetOutcome.InvalidPassword, result.Outcome);
    }

    [Fact]
    public async Task A_reset_lifts_a_block_from_failed_sign_ins()
    {
        using var fixture = new Fixture();
        for (var i = 0; i < LoginAttemptTracker.MaxAttempts; i++)
        {
            fixture.Attempts.TryRegister(Email, out _);
        }

        Assert.False(fixture.Attempts.TryRegister(Email, out _));

        await fixture.Service.ResetAsync(await RequestLinkAsync(fixture), NewPassword);

        Assert.True(fixture.Attempts.TryRegister(Email, out _));
    }
}
