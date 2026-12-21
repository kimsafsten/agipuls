using AgiPuls.Api.Data;
using AgiPuls.Api.Models;
using AgiPuls.Api.Privacy;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;

namespace AgiPuls.Api.Tests;

public class HandlerAnonymizationServiceTests
{
    // The service works on a thread of its own and writes to the log when it has done something,
    // so the first log entry is what a test waits for.
    private sealed class FirstEntryLogger : ILogger<HandlerAnonymizationService>
    {
        private readonly TaskCompletionSource<(LogLevel Level, string Message)> _first =
            new(TaskCreationOptions.RunContinuationsAsynchronously);

        public Task<(LogLevel Level, string Message)> FirstEntry => _first.Task.WaitAsync(TimeSpan.FromSeconds(10));

        public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;

        public bool IsEnabled(LogLevel logLevel) => true;

        public void Log<TState>(
            LogLevel logLevel, EventId eventId, TState state, Exception? exception,
            Func<TState, Exception?, string> formatter) =>
            _first.TrySetResult((logLevel, formatter(state, exception)));
    }

    private static HandlerAnonymizationService CreateService(
        ServiceProvider services, ILogger<HandlerAnonymizationService> logger) =>
        new(services.GetRequiredService<IServiceScopeFactory>(), new FixedClock(new DateOnly(2026, 12, 21)), logger);

    [Fact]
    public async Task It_anonymizes_when_it_starts_and_logs_only_the_number()
    {
        var databaseName = Guid.NewGuid().ToString();
        using var services = new ServiceCollection()
            .AddDbContext<AgiPulsDbContext>(options => options.UseInMemoryDatabase(databaseName))
            .BuildServiceProvider();
        using (var scope = services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AgiPulsDbContext>();
            db.Handlers.Add(new Handler { Name = "Anna Andersson", Email = "anna@example.com" });
            await db.SaveChangesAsync();
        }

        var logger = new FirstEntryLogger();
        using var service = CreateService(services, logger);

        await service.StartAsync(CancellationToken.None);
        var entry = await logger.FirstEntry;
        await service.StopAsync(CancellationToken.None);

        Assert.Equal((LogLevel.Information, "Anonymized 1 handlers"), entry);
        using var check = services.CreateScope();
        var handler = await check.ServiceProvider.GetRequiredService<AgiPulsDbContext>().Handlers.SingleAsync();
        Assert.Equal("A.A.", handler.Name);
    }

    [Fact]
    public async Task A_failed_run_is_logged_and_the_service_keeps_running()
    {
        // Without a database context the run throws.
        using var services = new ServiceCollection().BuildServiceProvider();
        var logger = new FirstEntryLogger();
        using var service = CreateService(services, logger);

        await service.StartAsync(CancellationToken.None);
        var entry = await logger.FirstEntry;

        Assert.Equal((LogLevel.Error, "Anonymizing handlers failed"), entry);
        Assert.False(service.ExecuteTask!.IsCompleted);
        await service.StopAsync(CancellationToken.None);
    }
}
