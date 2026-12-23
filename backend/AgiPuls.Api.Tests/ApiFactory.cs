using System.Collections.Concurrent;
using System.Net.Http.Json;
using AgiPuls.Api.Controllers;
using AgiPuls.Api.Data;
using AgiPuls.Api.Email;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;

namespace AgiPuls.Api.Tests;

// Starts the whole API in memory, with the real pipeline: routing, authentication and authorization.
// Only the database differs. The migrations are written for PostgreSQL, so an in-memory database
// stands in, and Program skips Migrate() for any provider but Npgsql.
public class ApiFactory : WebApplicationFactory<Program>
{
    public const string OrganizerEmail = "organizer@example.com";
    public const string SecretaryUsername = "secretary";

    // Used by no real account. Long enough for the password rules, which the seeder does not check anyway.
    public const string Password = "a-long-test-password-1";

    public const string PublicUrl = "https://test.example";

    public CapturingEmailSender Emails { get; } = new();

    private readonly string databaseName = Guid.NewGuid().ToString();
    private readonly ConcurrentDictionary<string, string> tokens = new();

    // Signs in once per account and reuses the token. Every client of this factory shares one
    // login rate-limit bucket (the test server has no client address), so repeated logins would
    // eventually be answered with 429.
    public async Task<string> TokenForAsync(string identifier)
    {
        if (tokens.TryGetValue(identifier, out var token))
        {
            return token;
        }

        var response = await CreateClient().PostAsJsonAsync(
            "/api/auth/login", new AuthController.LoginRequest(identifier, Password));
        response.EnsureSuccessStatusCode();

        var login = await response.Content.ReadFromJsonAsync<AuthController.LoginResponse>();
        return tokens.GetOrAdd(identifier, login!.Token);
    }

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        // Not Development: that environment loads the developer's user secrets, whose Jwt:Key would
        // then differ from the one set below. Program reads the key while it builds, so the settings
        // go in with UseSetting, which is applied before that.
        builder.UseEnvironment("Testing");
        builder.UseSetting("Jwt:Key", Convert.ToBase64String(new byte[32]));
        builder.UseSetting("Seed:OrganizerName", "Test organizer");
        builder.UseSetting("Seed:OrganizerEmail", OrganizerEmail);
        builder.UseSetting("Seed:OrganizerPassword", Password);
        builder.UseSetting("Seed:SecretaryUsername", SecretaryUsername);
        builder.UseSetting("Seed:SecretaryPassword", Password);
        builder.UseSetting("App:PublicUrl", PublicUrl);

        builder.ConfigureServices(services =>
        {
            // AddDbContext registers both the options and a callback that picks the provider. Both
            // must go, or EF finds two providers.
            services.RemoveAll<DbContextOptions<AgiPulsDbContext>>();
            services.RemoveAll<IDbContextOptionsConfiguration<AgiPulsDbContext>>();
            services.AddDbContext<AgiPulsDbContext>(options => options.UseInMemoryDatabase(databaseName));

            // No email leaves the test, and the test can read what would have been sent.
            services.RemoveAll<IEmailSender>();
            services.AddSingleton<IEmailSender>(Emails);

            // Controllers in this test project, with no attribute on purpose: see UnmarkedController.
            services.AddControllers().AddApplicationPart(typeof(UnmarkedController).Assembly);
        });
    }
}
