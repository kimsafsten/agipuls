using System.Threading.RateLimiting;
using Microsoft.AspNetCore.RateLimiting;

namespace AgiPuls.Api.Auth;

// Slows down guessing of the invite code and of passwords, and keeps one client from draining the
// small server and database through the public pages. Limits are per client IP address.
public static class RateLimitPolicies
{
    public const string Login = "login";
    public const string Register = "register";
    public const string Public = "public";
    public const string PasswordReset = "password-reset";

    // Secretaries at a venue often share one IP address behind the same wifi, so login gets a
    // roomier limit than registration, which a legitimate user needs only once.
    private const int LoginPermitsPerMinute = 20;
    private const int RegisterPermitsPerMinute = 5;

    // Asking for a link and using it. The link is 256 random bits, so this is not about guessing it:
    // the cost of a request is an email, and one client should not be able to send many.
    // Public so the tests can send one request more.
    public const int PasswordResetPermitsPerMinute = 10;

    // Spectators at a venue share an address too, and an open results page asks every 15 seconds
    // (4 a minute), so this leaves room for about 150 open pages behind one address. An answer that
    // the response cache already holds is given before the limiter and is not counted: what counts
    // is what reaches the database. It only stops a single client that floods the API. Public so
    // the tests can send one request more.
    public const int PublicPermitsPerMinute = 600;

    public static IServiceCollection AddRateLimiting(this IServiceCollection services) =>
        services.AddRateLimiter(options =>
        {
            options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
            AddPerIpPolicy(options, Login, LoginPermitsPerMinute);
            AddPerIpPolicy(options, Register, RegisterPermitsPerMinute);
            AddPerIpPolicy(options, Public, PublicPermitsPerMinute);
            AddPerIpPolicy(options, PasswordReset, PasswordResetPermitsPerMinute);
        });

    private static void AddPerIpPolicy(RateLimiterOptions options, string name, int permitsPerMinute) =>
        options.AddPolicy(name, httpContext =>
            RateLimitPartition.GetFixedWindowLimiter(
                httpContext.Connection.RemoteIpAddress?.ToString() ?? "unknown",
                _ => new FixedWindowRateLimiterOptions
                {
                    PermitLimit = permitsPerMinute,
                    Window = TimeSpan.FromMinutes(1),
                    QueueLimit = 0,
                }));
}
