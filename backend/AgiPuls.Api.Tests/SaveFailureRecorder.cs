using Microsoft.EntityFrameworkCore.Diagnostics;

namespace AgiPuls.Api.Tests;

// Remembers the exception of each failed save, so a test can show which constraint stopped it.
internal sealed class SaveFailureRecorder : SaveChangesInterceptor
{
    public List<Exception> Failures { get; } = [];

    public override Task SaveChangesFailedAsync(
        DbContextErrorEventData eventData, CancellationToken cancellationToken = default)
    {
        Failures.Add(eventData.Exception);
        return Task.CompletedTask;
    }
}
