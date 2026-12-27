using System.Security.Claims;
using AgiPuls.Api.Controllers;
using AgiPuls.Api.Data;
using AgiPuls.Api.Models;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace AgiPuls.Api.Tests;

public partial class ClassesControllerTests
{
    private static AgiPulsDbContext CreateDb() =>
        new(new DbContextOptionsBuilder<AgiPulsDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString())
            .Options);

    private static ClassesController CreateController(AgiPulsDbContext db, Guid organizerId)
    {
        var controller = new ClassesController(db);
        var user = new ClaimsPrincipal(new ClaimsIdentity(
        [
            new Claim(ClaimTypes.Role, "Admin"),
            new Claim("OrganizerId", organizerId.ToString()),
        ]));

        controller.ControllerContext = new ControllerContext
        {
            HttpContext = new DefaultHttpContext { User = user },
        };

        return controller;
    }

    private static async Task<(Guid CompetitionId, Guid RuleSetId)> SeedCompetitionAndRuleSetAsync(AgiPulsDbContext db, Guid organizerId)
    {
        var competition = new Competition
        {
            OrganizerId = organizerId,
            Name = "Club Championship",
            Location = "Malmö",
            Date = new DateOnly(2027, 5, 1),
            ContactEmail = "admin@example.com",
        };
        var ruleSet = new RuleSet { Name = "Official rules" };

        db.Competitions.Add(competition);
        db.RuleSets.Add(ruleSet);
        await db.SaveChangesAsync();

        return (competition.Id, ruleSet.Id);
    }

    private static ClassesController.CreateClassGroupRequest ValidRequest(Guid ruleSetId) =>
        new(ClassType.A, ClassLevel.Hoppklass, null, ruleSetId, "Jane Judge");

    [Fact]
    public async Task CreateGroup_WithValidRequest_CreatesOneClassPerSizeCategory()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var (competitionId, ruleSetId) = await SeedCompetitionAndRuleSetAsync(db, organizerId);
        var controller = CreateController(db, organizerId);

        var result = await controller.CreateGroup(competitionId, ValidRequest(ruleSetId));

        var created = result.Value!.ToList();
        Assert.Equal(5, created.Count);
        Assert.Equal(
            Enum.GetValues<SizeCategory>().OrderBy(s => s),
            created.Select(c => c.SizeCategory).OrderBy(s => s));
        Assert.All(created, c => Assert.Equal("Jane Judge", c.JudgeName));
    }

    [Fact]
    public async Task CreateGroup_ForAnotherOrganizersCompetition_ReturnsNotFound()
    {
        using var db = CreateDb();
        var owner = Guid.NewGuid();
        var (competitionId, ruleSetId) = await SeedCompetitionAndRuleSetAsync(db, owner);
        var intruder = CreateController(db, Guid.NewGuid());

        var result = await intruder.CreateGroup(competitionId, ValidRequest(ruleSetId));

        Assert.IsType<NotFoundResult>(result.Result);
    }

    [Fact]
    public async Task CreateGroup_WithAnnatAndNoCustomLevelName_ReturnsBadRequest()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var (competitionId, ruleSetId) = await SeedCompetitionAndRuleSetAsync(db, organizerId);
        var controller = CreateController(db, organizerId);

        var result = await controller.CreateGroup(
            competitionId,
            ValidRequest(ruleSetId) with { Level = ClassLevel.Annat, CustomLevelName = "  " });

        Assert.IsType<BadRequestObjectResult>(result.Result);
    }

    [Fact]
    public async Task CreateGroup_WithUnknownRuleSetId_ReturnsBadRequest()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var (competitionId, _) = await SeedCompetitionAndRuleSetAsync(db, organizerId);
        var controller = CreateController(db, organizerId);

        var result = await controller.CreateGroup(competitionId, ValidRequest(Guid.NewGuid()));

        Assert.IsType<BadRequestObjectResult>(result.Result);
    }

    [Fact]
    public async Task CreateGroup_Duplicate_ReturnsConflict()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var (competitionId, ruleSetId) = await SeedCompetitionAndRuleSetAsync(db, organizerId);
        var controller = CreateController(db, organizerId);
        await controller.CreateGroup(competitionId, ValidRequest(ruleSetId));

        var result = await controller.CreateGroup(competitionId, ValidRequest(ruleSetId));

        Assert.IsType<ConflictObjectResult>(result.Result);
    }

    [Fact]
    public async Task CreateGroup_DuplicateWithDifferentCustomLevelNameCasing_ReturnsConflict()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var (competitionId, ruleSetId) = await SeedCompetitionAndRuleSetAsync(db, organizerId);
        var controller = CreateController(db, organizerId);
        await controller.CreateGroup(
            competitionId,
            ValidRequest(ruleSetId) with { Level = ClassLevel.Annat, CustomLevelName = "Nybörjare" });

        var result = await controller.CreateGroup(
            competitionId,
            ValidRequest(ruleSetId) with { Level = ClassLevel.Annat, CustomLevelName = "nybörjare" });

        Assert.IsType<ConflictObjectResult>(result.Result);
    }

    [Fact]
    public async Task List_OnlyReturnsClassesForThatCompetition()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var (competitionId, ruleSetId) = await SeedCompetitionAndRuleSetAsync(db, organizerId);
        var (otherCompetitionId, _) = await SeedCompetitionAndRuleSetAsync(db, organizerId);
        var controller = CreateController(db, organizerId);
        await controller.CreateGroup(competitionId, ValidRequest(ruleSetId));
        await controller.CreateGroup(otherCompetitionId, ValidRequest(ruleSetId) with { Level = ClassLevel.Agilityklass });

        var result = await controller.List(competitionId);

        Assert.Equal(5, result.Value!.Count());
    }

    [Fact]
    public async Task List_CountsTheEntriesOfEachSize()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var (competitionId, ruleSetId) = await SeedCompetitionAndRuleSetAsync(db, organizerId);
        var controller = CreateController(db, organizerId);
        var created = await CreateGroupAsync(controller, competitionId, ruleSetId);
        var xs = created.Single(c => c.SizeCategory == SizeCategory.XS);
        await AddEntryAsync(db, xs.Id);
        await AddEntryAsync(db, xs.Id);

        var result = await controller.List(competitionId);

        var counts = result.Value!.ToDictionary(c => c.SizeCategory, c => c.EntryCount);
        Assert.Equal(2, counts[SizeCategory.XS]);
        Assert.All(counts.Where(c => c.Key != SizeCategory.XS), c => Assert.Equal(0, c.Value));
    }

    [Fact]
    public async Task List_DoesNotCountStruckEntries()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var (competitionId, ruleSetId) = await SeedCompetitionAndRuleSetAsync(db, organizerId);
        var controller = CreateController(db, organizerId);
        var created = await CreateGroupAsync(controller, competitionId, ruleSetId);
        var xs = created.Single(c => c.SizeCategory == SizeCategory.XS);
        await AddEntryAsync(db, xs.Id);
        await AddEntryAsync(db, xs.Id, isStruck: true);

        var result = await controller.List(competitionId);

        Assert.Equal(1, result.Value!.Single(c => c.SizeCategory == SizeCategory.XS).EntryCount);
    }

    [Fact]
    public async Task List_CountsTheStruckEntriesApart()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var (competitionId, ruleSetId) = await SeedCompetitionAndRuleSetAsync(db, organizerId);
        var controller = CreateController(db, organizerId);
        var created = await CreateGroupAsync(controller, competitionId, ruleSetId);
        var xs = created.Single(c => c.SizeCategory == SizeCategory.XS);
        await AddEntryAsync(db, xs.Id);
        await AddEntryAsync(db, xs.Id, isStruck: true);
        await AddEntryAsync(db, xs.Id, isStruck: true);

        var result = await controller.List(competitionId);

        var counts = result.Value!.ToDictionary(c => c.SizeCategory, c => c.StruckEntryCount);
        Assert.Equal(2, counts[SizeCategory.XS]);
        Assert.All(counts.Where(c => c.Key != SizeCategory.XS), c => Assert.Equal(0, c.Value));
    }

    [Fact]
    public async Task List_SaysWhichSizesHaveBeenDrawn_ThatIsHaveAnEntryWithAStartNumber()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var (competitionId, ruleSetId) = await SeedCompetitionAndRuleSetAsync(db, organizerId);
        var controller = CreateController(db, organizerId);
        var created = await CreateGroupAsync(controller, competitionId, ruleSetId);
        var xs = created.Single(c => c.SizeCategory == SizeCategory.XS);
        var s = created.Single(c => c.SizeCategory == SizeCategory.S);
        await AddEntryAsync(db, xs.Id, startNumber: 1);
        await AddEntryAsync(db, xs.Id, startNumber: 2);
        // Entered but not drawn, so a size with entries is not drawn by that alone.
        await AddEntryAsync(db, s.Id);

        var result = await controller.List(competitionId);

        var drawn = result.Value!.ToDictionary(c => c.SizeCategory, c => c.IsDrawn);
        Assert.True(drawn[SizeCategory.XS]);
        Assert.All(drawn.Where(c => c.Key != SizeCategory.XS), c => Assert.False(c.Value));
    }

    [Fact]
    public async Task List_DoesNotCountTheEntriesOfAnotherCompetition()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var (competitionId, ruleSetId) = await SeedCompetitionAndRuleSetAsync(db, organizerId);
        var (otherCompetitionId, _) = await SeedCompetitionAndRuleSetAsync(db, organizerId);
        var controller = CreateController(db, organizerId);
        await CreateGroupAsync(controller, competitionId, ruleSetId);
        var other = await CreateGroupAsync(controller, otherCompetitionId, ruleSetId);
        await AddEntryAsync(db, other.Single(c => c.SizeCategory == SizeCategory.XS).Id);

        var result = await controller.List(competitionId);

        Assert.All(result.Value!, c => Assert.Equal(0, c.EntryCount));
    }

    [Fact]
    public async Task List_ForAnotherOrganizersCompetition_ReturnsNotFound()
    {
        using var db = CreateDb();
        var owner = Guid.NewGuid();
        var (competitionId, _) = await SeedCompetitionAndRuleSetAsync(db, owner);
        var intruder = CreateController(db, Guid.NewGuid());

        var result = await intruder.List(competitionId);

        Assert.IsType<NotFoundResult>(result.Result);
    }

    [Fact]
    public async Task Update_ChangesJudgeNameAndRuleSet()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var (competitionId, ruleSetId) = await SeedCompetitionAndRuleSetAsync(db, organizerId);
        var controller = CreateController(db, organizerId);
        var created = (await controller.CreateGroup(competitionId, ValidRequest(ruleSetId))).Value!.First();

        var otherRuleSet = new RuleSet { Name = "Clear round" };
        db.RuleSets.Add(otherRuleSet);
        await db.SaveChangesAsync();

        var result = await controller.Update(created.Id, new ClassesController.UpdateClassRequest(otherRuleSet.Id, "New Judge", null));

        Assert.Equal("New Judge", result.Value!.JudgeName);
        Assert.Equal(otherRuleSet.Id, result.Value!.RuleSetId);
    }

    [Fact]
    public async Task Update_ForAnotherOrganizersClass_ReturnsNotFound()
    {
        using var db = CreateDb();
        var owner = Guid.NewGuid();
        var (competitionId, ruleSetId) = await SeedCompetitionAndRuleSetAsync(db, owner);
        var ownerController = CreateController(db, owner);
        var created = (await ownerController.CreateGroup(competitionId, ValidRequest(ruleSetId))).Value!.First();

        var intruder = CreateController(db, Guid.NewGuid());
        var result = await intruder.Update(created.Id, new ClassesController.UpdateClassRequest(ruleSetId, "Hijacked", null));

        Assert.IsType<NotFoundResult>(result.Result);
    }

    [Fact]
    public async Task Update_WithUnknownRuleSetId_ReturnsBadRequest()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var (competitionId, ruleSetId) = await SeedCompetitionAndRuleSetAsync(db, organizerId);
        var controller = CreateController(db, organizerId);
        var created = (await controller.CreateGroup(competitionId, ValidRequest(ruleSetId))).Value!.First();

        var result = await controller.Update(created.Id, new ClassesController.UpdateClassRequest(Guid.NewGuid(), "New Judge", null));

        Assert.IsType<BadRequestObjectResult>(result.Result);
    }

    [Fact]
    public async Task Update_AnnatWithBlankCustomLevelName_ReturnsBadRequest()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var (competitionId, ruleSetId) = await SeedCompetitionAndRuleSetAsync(db, organizerId);
        var controller = CreateController(db, organizerId);
        var created = (await controller.CreateGroup(
            competitionId,
            ValidRequest(ruleSetId) with { Level = ClassLevel.Annat, CustomLevelName = "Nybörjare" })).Value!.First();

        var result = await controller.Update(created.Id, new ClassesController.UpdateClassRequest(ruleSetId, "New Judge", "  "));

        Assert.IsType<BadRequestObjectResult>(result.Result);
    }

    [Fact]
    public async Task Update_RenamingCustomLevelNameToMatchAnotherGroup_ReturnsConflict()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var (competitionId, ruleSetId) = await SeedCompetitionAndRuleSetAsync(db, organizerId);
        var controller = CreateController(db, organizerId);
        await controller.CreateGroup(
            competitionId,
            ValidRequest(ruleSetId) with { Level = ClassLevel.Annat, CustomLevelName = "Nybörjare" });
        var other = (await controller.CreateGroup(
            competitionId,
            ValidRequest(ruleSetId) with { Level = ClassLevel.Annat, CustomLevelName = "Fortsättning" })).Value!.First();

        var result = await controller.Update(other.Id, new ClassesController.UpdateClassRequest(ruleSetId, "New Judge", "nybörjare"));

        Assert.IsType<ConflictObjectResult>(result.Result);
    }

    [Fact]
    public async Task UpdateGroup_UpdatesAllClassesInTheGroupAtomically()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var (competitionId, ruleSetId) = await SeedCompetitionAndRuleSetAsync(db, organizerId);
        var controller = CreateController(db, organizerId);
        var created = (await controller.CreateGroup(competitionId, ValidRequest(ruleSetId))).Value!.ToList();

        var otherRuleSet = new RuleSet { Name = "Clear round" };
        db.RuleSets.Add(otherRuleSet);
        await db.SaveChangesAsync();

        var request = new ClassesController.UpdateClassGroupRequest(
            created.Select(c => c.Id).ToList(), otherRuleSet.Id, "New Judge", null);

        var result = await controller.UpdateGroup(competitionId, request);

        var updated = result.Value!.ToList();
        Assert.Equal(5, updated.Count);
        Assert.All(updated, c => Assert.Equal("New Judge", c.JudgeName));
        Assert.All(updated, c => Assert.Equal(otherRuleSet.Id, c.RuleSetId));
    }

    [Fact]
    public async Task UpdateGroup_WithIdFromAnotherCompetition_ReturnsNotFound()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var (competitionId, ruleSetId) = await SeedCompetitionAndRuleSetAsync(db, organizerId);
        var (otherCompetitionId, _) = await SeedCompetitionAndRuleSetAsync(db, organizerId);
        var controller = CreateController(db, organizerId);
        var created = (await controller.CreateGroup(competitionId, ValidRequest(ruleSetId))).Value!.ToList();
        await controller.CreateGroup(otherCompetitionId, ValidRequest(ruleSetId) with { Level = ClassLevel.Agilityklass });

        var request = new ClassesController.UpdateClassGroupRequest(
            created.Select(c => c.Id).ToList(), ruleSetId, "New Judge", null);

        var result = await controller.UpdateGroup(otherCompetitionId, request);

        Assert.IsType<NotFoundResult>(result.Result);
    }

    [Fact]
    public async Task UpdateGroup_ForAnotherOrganizersCompetition_ReturnsNotFound()
    {
        using var db = CreateDb();
        var owner = Guid.NewGuid();
        var (competitionId, ruleSetId) = await SeedCompetitionAndRuleSetAsync(db, owner);
        var ownerController = CreateController(db, owner);
        var created = (await ownerController.CreateGroup(competitionId, ValidRequest(ruleSetId))).Value!.ToList();

        var intruder = CreateController(db, Guid.NewGuid());
        var request = new ClassesController.UpdateClassGroupRequest(
            created.Select(c => c.Id).ToList(), ruleSetId, "Hijacked", null);

        var result = await intruder.UpdateGroup(competitionId, request);

        Assert.IsType<NotFoundResult>(result.Result);
    }

    [Fact]
    public async Task UpdateGroup_WithUnknownRuleSetId_ReturnsBadRequest()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var (competitionId, ruleSetId) = await SeedCompetitionAndRuleSetAsync(db, organizerId);
        var controller = CreateController(db, organizerId);
        var created = (await controller.CreateGroup(competitionId, ValidRequest(ruleSetId))).Value!.ToList();

        var request = new ClassesController.UpdateClassGroupRequest(
            created.Select(c => c.Id).ToList(), Guid.NewGuid(), "New Judge", null);

        var result = await controller.UpdateGroup(competitionId, request);

        Assert.IsType<BadRequestObjectResult>(result.Result);
    }

    [Theory]
    [InlineData(7, 1)]
    [InlineData(0, 9)]
    public async Task CreateGroup_WithAnUndefinedTypeOrLevel_ReturnsBadRequestAndCreatesNothing(int type, int level)
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var (competitionId, ruleSetId) = await SeedCompetitionAndRuleSetAsync(db, organizerId);
        var controller = CreateController(db, organizerId);

        var result = await controller.CreateGroup(
            competitionId, ValidRequest(ruleSetId) with { Type = (ClassType)type, Level = (ClassLevel)level });

        Assert.IsType<BadRequestObjectResult>(result.Result);
        Assert.Equal(0, await db.Classes.CountAsync());
    }

    [Theory]
    [InlineData(50, true)]
    [InlineData(51, false)]
    public async Task CreateUpdateAndUpdateGroup_LimitTheCustomLevelName(int length, bool accepted)
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var (competitionId, ruleSetId) = await SeedCompetitionAndRuleSetAsync(db, organizerId);
        var controller = CreateController(db, organizerId);
        var group = (await controller.CreateGroup(
            competitionId,
            ValidRequest(ruleSetId) with { Level = ClassLevel.Annat, CustomLevelName = "Nybörjare" })).Value!.ToList();

        var created = await controller.CreateGroup(
            competitionId,
            ValidRequest(ruleSetId) with { Level = ClassLevel.Annat, CustomLevelName = new string('a', length) });
        var updated = await controller.Update(
            group[0].Id, new ClassesController.UpdateClassRequest(ruleSetId, "Jane Judge", new string('b', length)));
        var groupUpdated = await controller.UpdateGroup(
            competitionId,
            new ClassesController.UpdateClassGroupRequest(group.Select(c => c.Id).ToList(), ruleSetId, "Jane Judge", new string('c', length)));

        Assert.Equal(accepted, created.Result is null);
        Assert.Equal(accepted, updated.Result is null);
        Assert.Equal(accepted, groupUpdated.Result is null);
    }

    [Theory]
    [InlineData(100, true)]
    [InlineData(101, false)]
    public async Task CreateUpdateAndUpdateGroup_LimitTheJudgeName(int length, bool accepted)
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var (competitionId, ruleSetId) = await SeedCompetitionAndRuleSetAsync(db, organizerId);
        var controller = CreateController(db, organizerId);
        var group = (await controller.CreateGroup(competitionId, ValidRequest(ruleSetId))).Value!.ToList();

        var created = await controller.CreateGroup(
            competitionId, ValidRequest(ruleSetId) with { Type = ClassType.B, JudgeName = new string('a', length) });
        var updated = await controller.Update(
            group[0].Id, new ClassesController.UpdateClassRequest(ruleSetId, new string('b', length), null));
        var groupUpdated = await controller.UpdateGroup(
            competitionId,
            new ClassesController.UpdateClassGroupRequest(group.Select(c => c.Id).ToList(), ruleSetId, new string('c', length), null));

        Assert.Equal(accepted, created.Result is null);
        Assert.Equal(accepted, updated.Result is null);
        Assert.Equal(accepted, groupUpdated.Result is null);
    }
}
