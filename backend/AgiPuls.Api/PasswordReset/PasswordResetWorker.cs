namespace AgiPuls.Api.PasswordReset;

// Handles the requests in PasswordResetQueue one at a time.
public sealed class PasswordResetWorker(
    PasswordResetQueue queue, IServiceScopeFactory scopes, ILogger<PasswordResetWorker> logger)
    : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        await foreach (var address in queue.ReadAllAsync(stoppingToken))
        {
            try
            {
                using var scope = scopes.CreateScope();
                var service = scope.ServiceProvider.GetRequiredService<PasswordResetService>();
                await service.IssueAsync(address, stoppingToken);
            }
            catch (Exception exception) when (!stoppingToken.IsCancellationRequested)
            {
                // Only the kind of error: the message of a mail server can hold the address. An exception
                // that escapes here would stop the whole API.
                logger.LogError("A password reset email could not be sent ({ExceptionType}).", exception.GetType().Name);
            }
        }
    }
}
