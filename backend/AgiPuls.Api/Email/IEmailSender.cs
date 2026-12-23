namespace AgiPuls.Api.Email;

public record EmailMessage(string To, string Subject, string Body);

public interface IEmailSender
{
    // Throws if the email could not be handed to the mail server.
    Task SendAsync(EmailMessage message, CancellationToken cancellationToken = default);
}
