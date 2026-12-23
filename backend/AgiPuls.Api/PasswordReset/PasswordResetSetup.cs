namespace AgiPuls.Api.PasswordReset;

public static class PasswordResetSetup
{
    public static IServiceCollection AddPasswordReset(this IServiceCollection services) =>
        services
            .AddSingleton<PasswordResetQueue>()
            .AddScoped<PasswordResetService>()
            .AddHostedService<PasswordResetWorker>();
}
