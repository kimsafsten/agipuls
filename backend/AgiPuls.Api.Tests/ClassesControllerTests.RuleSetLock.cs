using AgiPuls.Api.Controllers;
using AgiPuls.Api.Data;
using AgiPuls.Api.Models;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace AgiPuls.Api.Tests;

public partial class ClassesControllerTests
{
    // A group of five sizes where the first one has the given status, plus a second rule set to change to.
    private static async Task<(ClassesController Controller, Guid CompetitionId, List<Class> Classes, Guid RuleSetId, Guid OtherRuleSetId)>
        SeedGroupWithStatusAsync(AgiPulsDbContext db, ClassStatus status)
    {
        var organizerId = Guid.NewGuid();
        var (competitionId, ruleSetId) = await SeedCompetitionAndRuleSetAsync(db, organizerId);
        var controller = CreateController(db, organizerId);
        await controller.CreateGroup(
            competitionId,
            ValidRequest(ruleSetId) with { Level = ClassLevel.Annat, CustomLevelName = "Nybörjare" });

        var otherRuleSet = new RuleSet { Name = "Clear round" };
        db.RuleSets.Add(otherRuleSet);
        var classes = await db.Classes.ToListAsync();
        classes[0].Status = status;
        await db.SaveChangesAsync();

        return (controller, competitionId, classes, ruleSetId, otherRuleSet.Id);
    }

    [Theory]
    [InlineData(ClassStatus.Started)]
    [InlineData(ClassStatus.Finished)]
    public async Task Update_ChangingRuleSetOfStartedOrFinishedClass_ReturnsConflict(ClassStatus status)
    {
        using var db = CreateDb();
        var (controller, _, classes, ruleSetId, otherRuleSetId) = await SeedGroupWithStatusAsync(db, status);

        var result = await controller.Update(
            classes[0].Id, new ClassesController.UpdateClassRequest(otherRuleSetId, "New Judge", null));

        Assert.IsType<ConflictObjectResult>(result.Result);
        Assert.Equal(ruleSetId, (await db.Classes.AsNoTracking().SingleAsync(c => c.Id == classes[0].Id)).RuleSetId);
    }

    [Theory]
    [InlineData(ClassStatus.Started)]
    [InlineData(ClassStatus.Finished)]
    public async Task UpdateGroup_ChangingRuleSetWithOneStartedOrFinishedClass_ReturnsConflict(ClassStatus status)
    {
        using var db = CreateDb();
        var (controller, competitionId, classes, ruleSetId, otherRuleSetId) = await SeedGroupWithStatusAsync(db, status);

        var result = await controller.UpdateGroup(competitionId, new ClassesController.UpdateClassGroupRequest(
            classes.Select(c => c.Id).ToList(), otherRuleSetId, "New Judge", null));

        Assert.IsType<ConflictObjectResult>(result.Result);
        Assert.All(await db.Classes.AsNoTracking().ToListAsync(), c => Assert.Equal(ruleSetId, c.RuleSetId));
    }

    [Theory]
    [InlineData(ClassStatus.Started)]
    [InlineData(ClassStatus.Finished)]
    public async Task Update_KeepingRuleSetOfStartedOrFinishedClass_ChangesJudgeAndLevelName(ClassStatus status)
    {
        using var db = CreateDb();
        var (controller, _, classes, ruleSetId, _) = await SeedGroupWithStatusAsync(db, status);

        var result = await controller.Update(
            classes[0].Id, new ClassesController.UpdateClassRequest(ruleSetId, "New Judge", "Veteran"));

        Assert.Equal("New Judge", result.Value!.JudgeName);
        Assert.Equal("Veteran", result.Value!.CustomLevelName);
    }

    [Theory]
    [InlineData(ClassStatus.Started)]
    [InlineData(ClassStatus.Finished)]
    public async Task UpdateGroup_KeepingRuleSetWithStartedOrFinishedClass_ChangesJudgeAndLevelName(ClassStatus status)
    {
        using var db = CreateDb();
        var (controller, competitionId, classes, ruleSetId, _) = await SeedGroupWithStatusAsync(db, status);

        var result = await controller.UpdateGroup(competitionId, new ClassesController.UpdateClassGroupRequest(
            classes.Select(c => c.Id).ToList(), ruleSetId, "New Judge", "Veteran"));

        Assert.All(result.Value!, c => Assert.Equal("New Judge", c.JudgeName));
        Assert.All(result.Value!, c => Assert.Equal("Veteran", c.CustomLevelName));
    }

    [Fact]
    public async Task UpdateGroup_ChangingRuleSetAfterStartListPublished_IsAllowed()
    {
        using var db = CreateDb();
        var (controller, competitionId, classes, _, otherRuleSetId) =
            await SeedGroupWithStatusAsync(db, ClassStatus.StartListPublished);

        var result = await controller.UpdateGroup(competitionId, new ClassesController.UpdateClassGroupRequest(
            classes.Select(c => c.Id).ToList(), otherRuleSetId, "New Judge", null));

        Assert.All(result.Value!, c => Assert.Equal(otherRuleSetId, c.RuleSetId));
    }
}
