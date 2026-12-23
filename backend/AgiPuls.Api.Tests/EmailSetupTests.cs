using AgiPuls.Api.Email;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using MimeKit;

namespace AgiPuls.Api.Tests;

public class EmailSetupTests
{
    private static ServiceProvider BuildServices(Dictionary<string, string?> settings)
    {
        var configuration = new ConfigurationBuilder().AddInMemoryCollection(settings).Build();
        var services = new ServiceCollection();
        services.AddLogging();
        services.AddEmail(configuration);
        return services.BuildServiceProvider();
    }

    [Fact]
    public void Without_a_host_no_email_is_sent()
    {
        using var services = BuildServices([]);

        Assert.IsType<NoopEmailSender>(services.GetRequiredService<IEmailSender>());
    }

    [Fact]
    public void A_blank_host_counts_as_no_host()
    {
        // docker compose passes an empty variable through as an empty string.
        using var services = BuildServices(new() { ["Smtp:Host"] = "", ["Smtp:From"] = "" });

        Assert.IsType<NoopEmailSender>(services.GetRequiredService<IEmailSender>());
    }

    [Fact]
    public void With_a_host_email_goes_through_smtp()
    {
        using var services = BuildServices(
            new() { ["Smtp:Host"] = "relay.example.com", ["Smtp:From"] = "no-reply@example.com" });

        Assert.IsType<SmtpEmailSender>(services.GetRequiredService<IEmailSender>());
    }

    [Fact]
    public void A_host_without_a_sender_address_stops_the_start()
    {
        var error = Assert.Throws<InvalidOperationException>(
            () => BuildServices(new() { ["Smtp:Host"] = "relay.example.com" }));

        Assert.Contains("Smtp:From", error.Message);
    }

    [Fact]
    public void The_relay_port_defaults_to_587()
    {
        Assert.Equal(587, new EmailOptions().Port);
    }

    [Fact]
    public async Task The_noop_sender_completes_without_throwing()
    {
        var sender = new NoopEmailSender(NullLogger<NoopEmailSender>.Instance);

        await sender.SendAsync(new EmailMessage("someone@example.com", "Subject", "Body"));
    }

    [Fact]
    public void The_message_has_sender_recipient_subject_and_plain_text_body()
    {
        var options = new EmailOptions { From = "no-reply@example.com", FromName = "AgiPuls" };

        var mime = SmtpEmailSender.BuildMessage(
            options, new EmailMessage("person@example.com", "Återställ lösenord", "Hej!"));

        Assert.Equal("no-reply@example.com", mime.From.Mailboxes.Single().Address);
        Assert.Equal("AgiPuls", mime.From.Mailboxes.Single().Name);
        Assert.Equal("person@example.com", mime.To.Mailboxes.Single().Address);
        Assert.Equal("Återställ lösenord", mime.Subject);
        var body = Assert.IsType<TextPart>(mime.Body);
        Assert.Equal("Hej!", body.Text);
        Assert.True(body.ContentType.IsMimeType("text", "plain"));
    }

    [Fact]
    public void An_address_that_is_not_an_email_is_refused_before_anything_is_sent()
    {
        var options = new EmailOptions { From = "no-reply@example.com" };

        Assert.Throws<ParseException>(
            () => SmtpEmailSender.BuildMessage(options, new EmailMessage("not an address", "S", "B")));
    }
}
