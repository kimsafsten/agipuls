using System.Security.Claims;
using AgiPuls.Api.Controllers;
using AgiPuls.Api.Data;
using AgiPuls.Api.Models;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace AgiPuls.Api.Tests;

public class SecretaryCatalogControllerTests
{
    private static AgiPulsDbContext CreateDb() =>
        new(new DbContextOptionsBuilder<AgiPulsDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString())
            .Options);

    private static SecretaryCatalogController CreateController(AgiPulsDbContext db, Guid organizerId)
    {
        var controller = new SecretaryCatalogController(db);
        var user = new ClaimsPrincipal(new ClaimsIdentity(
        [
            new Claim(ClaimTypes.Role, "Secretary"),
            new Claim("OrganizerId", organizerId.ToString()),
        ]));

        controller.ControllerContext = new ControllerContext
        {
            HttpContext = new DefaultHttpContext { User = user },
        };

        return controller;
    }

    private static async Task<Guid> SeedCompetitionAsync(
        AgiPulsDbContext db, Guid organizerId, string name, DateOnly date)
    {
        var competition = new Competition
        {
            OrganizerId = organizerId,
            Name = name,
            Location = "Malmö",
            Date = date,
            ContactEmail = "admin@example.com",
        };

        db.Competitions.Add(competition);
        await db.SaveChangesAsync();

        return competition.Id;
    }

    private static async Task SeedClassAsync(
        AgiPulsDbContext db, Guid competitionId, ClassType type, SizeCategory size)
    {
        db.Classes.Add(new Class
        {
            CompetitionId = competitionId,
            Type = type,
            Level = ClassLevel.Blabar,
            SizeCategory = size,
            RuleSetId = Guid.NewGuid(),
        });

        await db.SaveChangesAsync();
    }

    [Fact]
    public async Task ListCompetitions_ReturnsOnlyOwnOrganizersCompetitionsOrderedByDate()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        await SeedCompetitionAsync(db, organizerId, "Later", new DateOnly(2027, 6, 1));
        await SeedCompetitionAsync(db, organizerId, "Earlier", new DateOnly(2027, 5, 1));
        await SeedCompetitionAsync(db, Guid.NewGuid(), "Someone else's", new DateOnly(2027, 5, 15));

        var result = await CreateController(db, organizerId).ListCompetitions();

        var competitions = result.Value!.ToList();
        Assert.Equal(["Earlier", "Later"], competitions.Select(c => c.Name));
    }

    [Fact]
    public async Task ListClasses_ReturnsClassesOrderedByTypeThenSize()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var competitionId = await SeedCompetitionAsync(db, organizerId, "Club Championship", new DateOnly(2027, 5, 1));
        await SeedClassAsync(db, competitionId, ClassType.B, SizeCategory.S);
        await SeedClassAsync(db, competitionId, ClassType.A, SizeCategory.L);
        await SeedClassAsync(db, competitionId, ClassType.A, SizeCategory.XS);

        var result = await CreateController(db, organizerId).ListClasses(competitionId);

        var classes = result.Value!.ToList();
        Assert.Equal(
            [(ClassType.A, SizeCategory.XS), (ClassType.A, SizeCategory.L), (ClassType.B, SizeCategory.S)],
            classes.Select(c => (c.Type, c.SizeCategory)));
    }

    [Fact]
    public async Task ListClasses_ForAnotherOrganizersCompetition_ReturnsNotFound()
    {
        using var db = CreateDb();
        var competitionId = await SeedCompetitionAsync(db, Guid.NewGuid(), "Not mine", new DateOnly(2027, 5, 1));
        await SeedClassAsync(db, competitionId, ClassType.A, SizeCategory.M);

        var result = await CreateController(db, Guid.NewGuid()).ListClasses(competitionId);

        Assert.IsType<NotFoundResult>(result.Result);
    }

    [Fact]
    public async Task ListClasses_ForUnknownCompetition_ReturnsNotFound()
    {
        using var db = CreateDb();

        var result = await CreateController(db, Guid.NewGuid()).ListClasses(Guid.NewGuid());

        Assert.IsType<NotFoundResult>(result.Result);
    }
}
