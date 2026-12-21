using System.Security.Claims;
using AgiPuls.Api.Controllers;
using AgiPuls.Api.Data;
using AgiPuls.Api.Models;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace AgiPuls.Api.Tests;

public class RuleSetsControllerTests
{
    private static RuleSetsController CreateController(AgiPulsDbContext db)
    {
        var controller = new RuleSetsController(db);
        var user = new ClaimsPrincipal(new ClaimsIdentity(
        [
            new Claim(ClaimTypes.Role, "Admin"),
            new Claim("OrganizerId", Guid.NewGuid().ToString()),
        ]));

        controller.ControllerContext = new ControllerContext
        {
            HttpContext = new DefaultHttpContext { User = user },
        };

        return controller;
    }

    [Fact]
    public async Task List_ReturnsAllFourSeededSystemRuleSets()
    {
        var db = new AgiPulsDbContext(new DbContextOptionsBuilder<AgiPulsDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString())
            .Options);
        db.Database.EnsureCreated();

        var controller = CreateController(db);

        var result = await controller.List();

        var names = result.Value!.Select(r => r.Name).ToList();
        Assert.Equal(4, names.Count);
        Assert.Contains("Officiella regler", names);
        Assert.Contains("Clear round", names);
        Assert.Contains("Vägringar räknas inte", names);
        Assert.Contains("5 vägringar", names);
    }

    [Fact]
    public async Task List_MarksOnlyTheOfficialRulesAsDefault()
    {
        using var db = new AgiPulsDbContext(new DbContextOptionsBuilder<AgiPulsDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString())
            .Options);
        db.Database.EnsureCreated();

        var result = await CreateController(db).List();

        var defaultRuleSet = Assert.Single(result.Value!, r => r.IsDefault);
        Assert.Equal("Officiella regler", defaultRuleSet.Name);
    }

    [Fact]
    public async Task SeededSystemRuleSets_HaveTheExpectedRefusalThresholds()
    {
        using var db = new AgiPulsDbContext(new DbContextOptionsBuilder<AgiPulsDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString())
            .Options);
        db.Database.EnsureCreated();

        var thresholds = await db.RuleSets.ToDictionaryAsync(r => r.Name, r => r.MaxRefusalsBeforeDQ);

        Assert.Equal(3, thresholds["Officiella regler"]);
        Assert.Equal(3, thresholds["Clear round"]);
        Assert.Equal(5, thresholds["5 vägringar"]);
        Assert.Null(thresholds["Vägringar räknas inte"]);
    }

    [Fact]
    public async Task SeededClearRound_CountsRefusalsAndDisqualifiesAtThree()
    {
        using var db = new AgiPulsDbContext(new DbContextOptionsBuilder<AgiPulsDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString())
            .Options);
        db.Database.EnsureCreated();

        var clearRound = await db.RuleSets.SingleAsync(r => r.Name == "Clear round");

        Assert.True(clearRound.RefusalCounts);
        Assert.Equal(3, clearRound.MaxRefusalsBeforeDQ);
    }

    [Fact]
    public async Task List_DoesNotReturnNonSystemRuleSets()
    {
        var db = new AgiPulsDbContext(new DbContextOptionsBuilder<AgiPulsDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString())
            .Options);
        db.Database.EnsureCreated();
        db.RuleSets.Add(new RuleSet { Name = "Custom club rules", IsSystem = false });
        await db.SaveChangesAsync();

        var controller = CreateController(db);

        var result = await controller.List();

        Assert.DoesNotContain("Custom club rules", result.Value!.Select(r => r.Name));
    }
}