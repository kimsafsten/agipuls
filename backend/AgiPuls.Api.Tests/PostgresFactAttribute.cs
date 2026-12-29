namespace AgiPuls.Api.Tests;

// A [Fact] that needs a real PostgreSQL. Without one it is skipped and says why, so that
// `dotnet test` still passes for someone without Docker.
//
// On GitHub Actions (CI=true) it is never skipped: a missing database must fail the run, or a broken
// service container would turn every one of these tests into a silent skip.
public sealed class PostgresFactAttribute : FactAttribute
{
    public PostgresFactAttribute()
    {
        var onCi = Environment.GetEnvironmentVariable("CI") == "true";
        if (!onCi && PostgresServer.UnavailableReason is { } reason)
        {
            Skip = reason;
        }
    }
}
