namespace AgiPuls.Api.PasswordReset;

public static class PasswordResetSetup
{
    // The links in the emails need the address of the site. A missing one stops the start: otherwise
    // every request would fail in the background while the person is told that a link was sent.
    public static IServiceCollection AddPasswordReset(this IServiceCollection services, IConfiguration configuration)
    {
        PasswordResetService.PublicUrlFrom(configuration);

        return services
            .AddSingleton<PasswordResetQueue>()
            .AddScoped<PasswordResetService>()
            .AddHostedService<PasswordResetWorker>();
    }
}
