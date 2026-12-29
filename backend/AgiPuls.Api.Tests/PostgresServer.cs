using DotNet.Testcontainers.Configurations;
using Testcontainers.PostgreSql;

namespace AgiPuls.Api.Tests;

// The one PostgreSQL server that all the tests marked [PostgresFact] share. Each test makes its own
// database on it (see PostgresTestBase), so starting the server is the slow part and happens once.
//
// Where the server comes from:
// 1. The connection string in AGIPULS_TEST_POSTGRES, if set. CI uses it for a service container, and
//    it can point at a PostgreSQL you run yourself.
// 2. Otherwise a throwaway container started through Docker. Testcontainers removes it when the
//    test run ends.
internal static class PostgresServer
{
    public const string ConnectionStringVariable = "AGIPULS_TEST_POSTGRES";

    // The same image as the services in .github/workflows/ci.yml. The container gets its own port, so a
    // test never touches the PostgreSQL the developer runs the app against.
    private const string Image = "postgres:17-alpine";

    private static readonly PostgreSqlContainer? Container;

    private static readonly Lazy<Task<string>> ConnectionString = new(StartAsync);

    // Null when a server can be had. Otherwise why not, for the message of a skipped test.
    public static string? UnavailableReason { get; }

    static PostgresServer()
    {
        if (Environment.GetEnvironmentVariable(ConnectionStringVariable) is { Length: > 0 })
        {
            return;
        }

        try
        {
            // Building the container does not touch Docker, so ask Docker itself, at the address
            // Testcontainers found for it.
            using var docker = TestcontainersSettings.OS.DockerEndpointAuthConfig
                .GetDockerClientBuilder(Guid.NewGuid()).Build();
            using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(10));
            docker.System.PingAsync(timeout.Token)
                .GetAwaiter().GetResult();

            Container = new PostgreSqlBuilder(Image).Build();
        }
        catch (Exception ex)
        {
            UnavailableReason = $"No PostgreSQL for the test: Docker does not answer ({ex.GetType().Name}). " +
                $"Start Docker, or set {ConnectionStringVariable} to the connection string of a PostgreSQL server.";
        }
    }

    // Connects to a database that always exists, so the tests can create their own.
    public static Task<string> GetConnectionStringAsync() => ConnectionString.Value;

    private static async Task<string> StartAsync()
    {
        if (Environment.GetEnvironmentVariable(ConnectionStringVariable) is { Length: > 0 } fromEnvironment)
        {
            return fromEnvironment;
        }

        if (Container is null)
        {
            throw new InvalidOperationException(UnavailableReason);
        }

        await Container.StartAsync();
        return Container.GetConnectionString();
    }
}
