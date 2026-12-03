using AgiPuls.Api.Data;
using AgiPuls.Api.Models;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;

namespace AgiPuls.Api.Tests;

public class DbSeederTests
{
    private static AgiPulsDbContext CreateContext() =>
        new(new DbContextOptionsBuilder<AgiPulsDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString())
            .Options);

    private static IConfiguration CreateConfiguration(Dictionary<string, string?>? overrides = null)
    {
        var values = new Dictionary<string, string?>
        {
            ["Seed:OrganizerName"] = "AgiPuls Dev Club",
            ["Seed:OrganizerEmail"] = "admin@example.com",
            ["Seed:OrganizerPassword"] = "ChangeMe123!",
            ["Seed:SecretaryUsername"] = "sekreterare",
            ["Seed:SecretaryPassword"] = "ChangeMe123!",
        };

        if (overrides is not null)
        {
            foreach (var (key, value) in overrides)
            {
                values[key] = value;
            }
        }

        return new ConfigurationBuilder().AddInMemoryCollection(values).Build();
    }

    [Fact]
    public void EnsureSeeded_OnEmptyDatabase_CreatesOrganizerAndSecretary()
    {
        using var db = CreateContext();
        var configuration = CreateConfiguration();

        DbSeeder.EnsureSeeded(db, configuration);

        var organizer = Assert.Single(db.Organizers);
        var secretary = Assert.Single(db.Secretaries);
        Assert.Equal("admin@example.com", organizer.Email);
        Assert.Equal("sekreterare", secretary.Username);
        Assert.Equal(organizer.Id, secretary.OrganizerId);
    }

    [Fact]
    public void EnsureSeeded_HashesThePasswordsRatherThanStoringThemInPlainText()
    {
        using var db = CreateContext();
        var configuration = CreateConfiguration();

        DbSeeder.EnsureSeeded(db, configuration);

        var organizer = Assert.Single(db.Organizers);
        var secretary = Assert.Single(db.Secretaries);
        Assert.NotEqual("ChangeMe123!", organizer.PasswordHash);
        Assert.NotEqual("ChangeMe123!", secretary.PasswordHash);
        Assert.Equal(
            PasswordVerificationResult.Success,
            new PasswordHasher<Organizer>().VerifyHashedPassword(organizer, organizer.PasswordHash, "ChangeMe123!"));
    }

    [Fact]
    public void EnsureSeeded_WhenAnOrganizerAlreadyExists_DoesNothing()
    {
        using var db = CreateContext();
        var configuration = CreateConfiguration();
        DbSeeder.EnsureSeeded(db, configuration);
        var organizerCountAfterFirstSeed = db.Organizers.Count();

        DbSeeder.EnsureSeeded(db, configuration);

        Assert.Equal(organizerCountAfterFirstSeed, db.Organizers.Count());
        Assert.Equal(1, db.Secretaries.Count());
    }

    [Theory]
    [InlineData("Seed:OrganizerName")]
    [InlineData("Seed:OrganizerEmail")]
    [InlineData("Seed:OrganizerPassword")]
    [InlineData("Seed:SecretaryUsername")]
    [InlineData("Seed:SecretaryPassword")]
    public void EnsureSeeded_WhenARequiredSettingIsMissing_Throws(string missingKey)
    {
        using var db = CreateContext();
        var configuration = CreateConfiguration(new() { [missingKey] = null });

        var exception = Assert.Throws<InvalidOperationException>(() => DbSeeder.EnsureSeeded(db, configuration));
        Assert.Contains(missingKey, exception.Message);
    }
}
