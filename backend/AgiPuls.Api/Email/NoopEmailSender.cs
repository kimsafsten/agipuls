namespace AgiPuls.Api.Email;

// Used when no mail server is configured, for example on a developer's machine. Logs that an email was
// left unsent, but not who it was for or what it said: the logs hold no personal data, and a reset
// email carries a working link.
public class NoopEmailSender(ILogger<NoopEmailSender> logger) : IEmailSender
{
    public Task SendAsync(EmailMessage message, CancellationToken cancellationToken = default)
    {
        logger.LogWarning("An email was not sent because Smtp:Host is not set.");
        return Task.CompletedTask;
    }
}
