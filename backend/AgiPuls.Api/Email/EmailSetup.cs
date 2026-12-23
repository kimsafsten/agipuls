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
}
