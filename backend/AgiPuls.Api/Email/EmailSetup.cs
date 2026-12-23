namespace AgiPuls.Api.Email;

public static class EmailSetup
{
    // A host means a mail server is wanted, so a missing sender address is a mistake worth stopping
    // the start for, not an email that fails later when someone has forgotten their password.
    public static IServiceCollection AddEmail(this IServiceCollection services, IConfiguration configuration)
    {
        var section = configuration.GetSection(EmailOptions.SectionName);
        services.Configure<EmailOptions>(section);

        var options = section.Get<EmailOptions>() ?? new EmailOptions();
        if (string.IsNullOrWhiteSpace(options.Host))
        {
            return services.AddSingleton<IEmailSender, NoopEmailSender>();
        }

        if (string.IsNullOrWhiteSpace(options.From))
        {
            throw new InvalidOperationException("Smtp:From must be set when Smtp:Host is set.");
        }

        return services.AddSingleton<IEmailSender, SmtpEmailSender>();
    }

    // No host is right on a developer's machine. Anywhere else it means that "Glömt lösenord?" says an
    // email was sent when none was, so it is said once at the start.
    public static void WarnIfNoMailServer(IConfiguration configuration, IHostEnvironment environment, ILogger logger)
    {
        if (!environment.IsDevelopment() && string.IsNullOrWhiteSpace(configuration[$"{EmailOptions.SectionName}:Host"]))
        {
            logger.LogWarning("Smtp:Host is not set, so no email is sent. Password reset links will not arrive.");
        }
    }
}
