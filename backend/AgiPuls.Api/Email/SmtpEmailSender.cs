using MailKit;
using MailKit.Net.Smtp;
using MailKit.Security;
using Microsoft.Extensions.Options;
using MimeKit;

namespace AgiPuls.Api.Email;

public class SmtpEmailSender(IOptions<EmailOptions> options) : IEmailSender
{
    private static readonly TimeSpan Timeout = TimeSpan.FromSeconds(15);

    private readonly EmailOptions options = options.Value;

    public async Task SendAsync(EmailMessage message, CancellationToken cancellationToken = default)
    {
        // AddEmail only picks this sender when a host is set.
        ArgumentException.ThrowIfNullOrWhiteSpace(options.Host);
        var mime = BuildMessage(options, message);

        using var client = new SmtpClient { Timeout = (int)Timeout.TotalMilliseconds };

        // StartTls, not "when available": a relay that offers no TLS must make the send fail instead of
        // sending the email in the clear. No Authenticate call, the relay does not ask for one.
        await client.ConnectAsync(options.Host, options.Port, SecureSocketOptions.StartTls, cancellationToken);
        await client.SendAsync(mime, cancellationToken);
        await client.DisconnectAsync(quit: true, cancellationToken);
    }

    // Separate from SendAsync so the message can be checked without a mail server.
    public static MimeMessage BuildMessage(EmailOptions options, EmailMessage message)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(options.From);

        var mime = new MimeMessage();
        mime.From.Add(new MailboxAddress(options.FromName, options.From));
        mime.To.Add(MailboxAddress.Parse(message.To));
        mime.Subject = message.Subject;
        mime.Body = new TextPart("plain") { Text = message.Body };
        return mime;
    }
}
