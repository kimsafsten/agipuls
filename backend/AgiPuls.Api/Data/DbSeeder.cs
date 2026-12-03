using AgiPuls.Api.Models;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;

namespace AgiPuls.Api.Data;

public static class DbSeeder
{
    public static void EnsureSeeded(AgiPulsDbContext db, IConfiguration configuration)
    {
        if (db.Organizers.Any())
        {
            return;
        }

        var organizer = new Organizer
        {
            Name = configuration["Seed:OrganizerName"] ?? throw MissingSeedConfig("Seed:OrganizerName"),
            Email = configuration["Seed:OrganizerEmail"] ?? throw MissingSeedConfig("Seed:OrganizerEmail"),
            PasswordHash = ""
        };
        var organizerPassword = configuration["Seed:OrganizerPassword"] ?? throw MissingSeedConfig("Seed:OrganizerPassword");
        organizer.PasswordHash = new PasswordHasher<Organizer>().HashPassword(organizer, organizerPassword);

        var secretary = new Secretary
        {
            OrganizerId = organizer.Id,
            Username = configuration["Seed:SecretaryUsername"] ?? throw MissingSeedConfig("Seed:SecretaryUsername"),
            PasswordHash = ""
        };
        var secretaryPassword = configuration["Seed:SecretaryPassword"] ?? throw MissingSeedConfig("Seed:SecretaryPassword");
        secretary.PasswordHash = new PasswordHasher<Secretary>().HashPassword(secretary, secretaryPassword);

        db.Organizers.Add(organizer);
        db.Secretaries.Add(secretary);
        db.SaveChanges();
    }

    private static InvalidOperationException MissingSeedConfig(string key) =>
        new($"{key} must be configured to seed the initial Organizer/Secretary account.");
}
