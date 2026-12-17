using System.Threading.RateLimiting;
using Microsoft.AspNetCore.RateLimiting;

namespace AgiPuls.Api.Auth;

// Slows down guessing of the invite code and of passwords. Limits are per client IP address.
public static class RateLimitPolicies
{
    public const string Login = "login";
    public const string Register = "register";

    // Secretaries at a venue often share one IP address behind the same wifi, so login gets a
    // roomier limit than registration, which a legitimate user needs only once.
    private const int LoginPermitsPerMinute = 20;
    private const int RegisterPermitsPerMinute = 5;

    public static IServiceCollection AddAuthRateLimiting(this IServiceCollection services) =>
        services.AddRateLimiter(options =>
        {
            options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
            AddPerIpPolicy(options, Login, LoginPermitsPerMinute);
            AddPerIpPolicy(options, Register, RegisterPermitsPerMinute);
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
