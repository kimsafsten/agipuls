using AgiPuls.Api.PasswordReset;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace AgiPuls.Api.Tests;

public class PasswordResetSetupTests
{
    private static IServiceCollection Register(Dictionary<string, string?> settings)
    {
        var configuration = new ConfigurationBuilder().AddInMemoryCollection(settings).Build();
        return new ServiceCollection().AddPasswordReset(configuration);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("not a url")]
    [InlineData("ftp://site.example")]
    public void Without_a_valid_site_address_the_start_is_stopped(string? publicUrl)
    {
        var error = Assert.Throws<InvalidOperationException>(
            () => Register(new() { ["App:PublicUrl"] = publicUrl }));

        Assert.Contains("App:PublicUrl", error.Message);
    }

    [Fact]
    public void With_a_site_address_the_service_is_registered()
    {
        var services = Register(new() { ["App:PublicUrl"] = "https://site.example" });

        Assert.Contains(services, d => d.ServiceType == typeof(PasswordResetService));
    }
}
