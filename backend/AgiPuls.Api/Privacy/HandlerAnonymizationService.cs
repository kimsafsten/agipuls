using AgiPuls.Api.Data;

namespace AgiPuls.Api.Privacy;

// Runs HandlerAnonymizer when the API starts and then a few times a day. A run that finds nothing
// changes nothing, so it is safe to repeat, and it also catches up after a restored backup.
public sealed class HandlerAnonymizationService(
    IServiceScopeFactory scopes, TimeProvider clock, ILogger<HandlerAnonymizationService> logger)
    : BackgroundService
{
    private static readonly TimeSpan Interval = TimeSpan.FromHours(6);

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                using var scope = scopes.CreateScope();
                var db = scope.ServiceProvider.GetRequiredService<AgiPulsDbContext>();
                var count = await HandlerAnonymizer.AnonymizeExpiredAsync(db, clock, stoppingToken);

                // Only the number: no personal data goes in the log.
                if (count > 0)
                {
                    logger.LogInformation("Anonymized {Count} handlers", count);
                }
            }
            catch (Exception exception) when (!stoppingToken.IsCancellationRequested)
            {
                // Left to the next run: an exception that escapes here would stop the whole API.
                logger.LogError(exception, "Anonymizing handlers failed");
            }

            await Task.Delay(Interval, clock, stoppingToken);
        }
    }
}
