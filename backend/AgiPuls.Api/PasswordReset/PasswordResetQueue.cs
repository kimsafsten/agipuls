using System.Threading.Channels;

namespace AgiPuls.Api.PasswordReset;

// Where requests for a reset link wait for PasswordResetWorker. The request is answered at once and
// all the work is done afterwards, so how long the answer takes does not tell whether the address has an
// account. Kept in memory: a request lost in a restart is asked for again by the person who wanted it.
public sealed class PasswordResetQueue
{
    // Requests are limited per client, so a full queue means a flood, and the surplus is dropped.
    private const int Capacity = 100;

    private readonly Channel<string> channel = Channel.CreateBounded<string>(
        new BoundedChannelOptions(Capacity) { FullMode = BoundedChannelFullMode.DropWrite, SingleReader = true });

    public void Enqueue(string address) => channel.Writer.TryWrite(address);

    public IAsyncEnumerable<string> ReadAllAsync(CancellationToken cancellationToken) =>
        channel.Reader.ReadAllAsync(cancellationToken);
}
