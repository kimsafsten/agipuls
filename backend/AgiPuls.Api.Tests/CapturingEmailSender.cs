using System.Collections.Concurrent;
using System.Threading.Channels;
using AgiPuls.Api.Email;

namespace AgiPuls.Api.Tests;

// Stands in for the mail server: keeps what would have been sent, and can fail on purpose.
public sealed class CapturingEmailSender : IEmailSender
{
    private readonly ConcurrentQueue<EmailMessage> sent = new();
    private readonly Channel<EmailMessage> unread = Channel.CreateUnbounded<EmailMessage>();

    public Exception? Failure { get; set; }

    public IReadOnlyCollection<EmailMessage> Sent => sent.ToArray();

    public Task SendAsync(EmailMessage message, CancellationToken cancellationToken = default)
    {
        if (Failure is not null)
        {
            throw Failure;
        }

        sent.Enqueue(message);
        unread.Writer.TryWrite(message);
        return Task.CompletedTask;
    }

    // For tests where the email is sent in the background: waits for the oldest email not yet read here.
    public async Task<EmailMessage> NextAsync()
    {
        using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(10));
        try
        {
            return await unread.Reader.ReadAsync(timeout.Token);
        }
        catch (OperationCanceledException)
        {
            throw new TimeoutException("No email was sent.");
        }
    }
}
