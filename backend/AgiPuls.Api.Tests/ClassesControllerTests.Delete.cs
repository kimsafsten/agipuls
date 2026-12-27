using AgiPuls.Api.Controllers;
using AgiPuls.Api.Data;
using AgiPuls.Api.Models;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace AgiPuls.Api.Tests;

// Deleting a class group, deleting a single size and adding a size back.
public partial class ClassesControllerTests
{
    private static async Task<Dog> AddEntryAsync(
        AgiPulsDbContext db, Guid classId, bool withResult = false, bool isStruck = false, int? startNumber = null, Dog? dog = null)
    {
        if (dog is null)
        {
            var handler = new Handler { Name = "Hanna", Email = "hanna@example.com" };
            dog = new Dog { Name = "Rex", Breed = "Border collie", HandlerId = handler.Id, Handler = handler };
            db.Dogs.Add(dog);
        }

        var entry = new Entry { DogId = dog.Id, ClassId = classId, IsStruck = isStruck, StartNumber = startNumber };
        if (withResult)
        {
            entry.Result = new Result { EntryId = entry.Id };
        }

        db.Entries.Add(entry);
        await db.SaveChangesAsync();
        return dog;
    }

    private static async Task<List<ClassesController.ClassDto>> CreateGroupAsync(
        ClassesController controller, Guid competitionId, Guid ruleSetId, ClassLevel level = ClassLevel.Hoppklass) =>
        (await controller.CreateGroup(competitionId, ValidRequest(ruleSetId) with { Level = level })).Value!.ToList();

    // ---- DELETE classes/{id} -------------------------------------------------------------------

    [Fact]
    public async Task Delete_OnlyRemovesThatSize()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var (competitionId, ruleSetId) = await SeedCompetitionAndRuleSetAsync(db, organizerId);
        var controller = CreateController(db, organizerId);
        var created = await CreateGroupAsync(controller, competitionId, ruleSetId);
        var xs = created.Single(c => c.SizeCategory == SizeCategory.XS);

        var result = await controller.Delete(xs.Id);

        Assert.IsType<NoContentResult>(result);
        var remaining = await db.Classes.Select(c => c.SizeCategory).ToListAsync();
        Assert.Equal(4, remaining.Count);
        Assert.DoesNotContain(SizeCategory.XS, remaining);
    }

    [Fact]
    public async Task Delete_TheLastSize_LeavesNoClassBehind()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var (competitionId, ruleSetId) = await SeedCompetitionAndRuleSetAsync(db, organizerId);
        var controller = CreateController(db, organizerId);
        var created = await CreateGroupAsync(controller, competitionId, ruleSetId);

        foreach (var c in created)
        {
            Assert.IsType<NoContentResult>(await controller.Delete(c.Id));
        }

        Assert.Empty(await db.Classes.ToListAsync());
    }

    [Fact]
    public async Task Delete_WithAnEntry_ReturnsConflictAndKeepsTheClass()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var (competitionId, ruleSetId) = await SeedCompetitionAndRuleSetAsync(db, organizerId);
        var controller = CreateController(db, organizerId);
        var created = await CreateGroupAsync(controller, competitionId, ruleSetId);
        var xs = created.Single(c => c.SizeCategory == SizeCategory.XS);
        await AddEntryAsync(db, xs.Id);

        var result = await controller.Delete(xs.Id);

        Assert.IsType<ConflictObjectResult>(result);
        Assert.Equal(5, await db.Classes.CountAsync());
        Assert.Equal(1, await db.Entries.CountAsync());
    }

    // The organizer confirms in the page that the fees are refunded, since the struck entries go with the class.
    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task Delete_WithOnlyStruckEntries_RemovesTheClassAndWhatTheyLeaveBehind(bool withResult)
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var (competitionId, ruleSetId) = await SeedCompetitionAndRuleSetAsync(db, organizerId);
        var controller = CreateController(db, organizerId);
        var created = await CreateGroupAsync(controller, competitionId, ruleSetId);
        var xs = created.Single(c => c.SizeCategory == SizeCategory.XS);
        await AddEntryAsync(db, xs.Id, withResult, isStruck: true);
        await AddEntryAsync(db, xs.Id, withResult, isStruck: true);

        var result = await controller.Delete(xs.Id);

        Assert.IsType<NoContentResult>(result);
        Assert.Equal(4, await db.Classes.CountAsync());
        Assert.Empty(await db.Entries.ToListAsync());
        Assert.Empty(await db.Results.ToListAsync());
        Assert.Empty(await db.Dogs.ToListAsync());
        Assert.Empty(await db.Handlers.ToListAsync());
    }

    [Fact]
    public async Task Delete_WithAStruckEntryAndAnActiveOne_ReturnsConflictAndKeepsEverything()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var (competitionId, ruleSetId) = await SeedCompetitionAndRuleSetAsync(db, organizerId);
        var controller = CreateController(db, organizerId);
        var created = await CreateGroupAsync(controller, competitionId, ruleSetId);
        var xs = created.Single(c => c.SizeCategory == SizeCategory.XS);
        await AddEntryAsync(db, xs.Id, isStruck: true);
        await AddEntryAsync(db, xs.Id);

        var result = await controller.Delete(xs.Id);

        Assert.IsType<ConflictObjectResult>(result);
        Assert.Equal(5, await db.Classes.CountAsync());
        Assert.Equal(2, await db.Entries.CountAsync());
        Assert.Equal(2, await db.Handlers.CountAsync());
    }

    // A handler's dog is often entered in several classes. Only the struck entry goes.
    [Fact]
    public async Task Delete_OfAStruckEntrysClass_KeepsTheDogAndHandlerOfAnotherEntry()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var (competitionId, ruleSetId) = await SeedCompetitionAndRuleSetAsync(db, organizerId);
        var controller = CreateController(db, organizerId);
        var created = await CreateGroupAsync(controller, competitionId, ruleSetId);
        var xs = created.Single(c => c.SizeCategory == SizeCategory.XS);
        var other = created.Single(c => c.SizeCategory == SizeCategory.S);
        var dog = await AddEntryAsync(db, xs.Id, isStruck: true);
        await AddEntryAsync(db, other.Id, withResult: true, dog: dog);

        var result = await controller.Delete(xs.Id);

        Assert.IsType<NoContentResult>(result);
        Assert.Equal(other.Id, (await db.Entries.SingleAsync()).ClassId);
        Assert.Equal(1, await db.Results.CountAsync());
        Assert.Equal(dog.Id, (await db.Dogs.SingleAsync()).Id);
        Assert.Equal(dog.HandlerId, (await db.Handlers.SingleAsync()).Id);
    }

    [Fact]
    public async Task Delete_WithAnEntryAndAResult_ReturnsConflictAndKeepsBoth()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var (competitionId, ruleSetId) = await SeedCompetitionAndRuleSetAsync(db, organizerId);
        var controller = CreateController(db, organizerId);
        var created = await CreateGroupAsync(controller, competitionId, ruleSetId);
        var xs = created.Single(c => c.SizeCategory == SizeCategory.XS);
        await AddEntryAsync(db, xs.Id, withResult: true);

        var result = await controller.Delete(xs.Id);

        Assert.IsType<ConflictObjectResult>(result);
        Assert.Equal(1, await db.Results.CountAsync());
    }

    [Fact]
    public async Task Delete_ForAnotherOrganizersClass_ReturnsNotFound()
    {
        using var db = CreateDb();
        var owner = Guid.NewGuid();
        var (competitionId, ruleSetId) = await SeedCompetitionAndRuleSetAsync(db, owner);
        var created = await CreateGroupAsync(CreateController(db, owner), competitionId, ruleSetId);

        var result = await CreateController(db, Guid.NewGuid()).Delete(created[0].Id);

        Assert.IsType<NotFoundResult>(result);
        Assert.Equal(5, await db.Classes.CountAsync());
    }

    [Fact]
    public async Task Delete_WithUnknownId_ReturnsNotFound()
    {
        using var db = CreateDb();
        var controller = CreateController(db, Guid.NewGuid());

        var result = await controller.Delete(Guid.NewGuid());

        Assert.IsType<NotFoundResult>(result);
    }

    [Fact]
    public async Task Delete_WhenAnEntryIsAddedWhileDeleting_ReturnsConflictAndKeepsTheClass()
    {
        var name = Guid.NewGuid().ToString();
        var organizerId = Guid.NewGuid();
        Guid classId;
        using (var setupDb = new AgiPulsDbContext(
            new DbContextOptionsBuilder<AgiPulsDbContext>().UseInMemoryDatabase(name).Options))
        {
            var (competitionId, ruleSetId) = await SeedCompetitionAndRuleSetAsync(setupDb, organizerId);
            var created = await CreateGroupAsync(CreateController(setupDb, organizerId), competitionId, ruleSetId);
            classId = created[0].Id;
        }

        // A second device adds an entry (which changes EntriesVersion) after the class has been loaded
        // but before it is deleted.
        var addEntryElsewhere = new BeforeFirstSaveInterceptor(async () =>
        {
            using var otherDb = new AgiPulsDbContext(
                new DbContextOptionsBuilder<AgiPulsDbContext>().UseInMemoryDatabase(name).Options);
            var other = await otherDb.Classes.SingleAsync(c => c.Id == classId);
            other.EntriesVersion = Guid.NewGuid();
            await otherDb.SaveChangesAsync();
        });

        using var db = new AgiPulsDbContext(
            new DbContextOptionsBuilder<AgiPulsDbContext>()
                .UseInMemoryDatabase(name)
                .AddInterceptors(addEntryElsewhere)
                .Options);

        var result = await CreateController(db, organizerId).Delete(classId);

        Assert.IsType<ConflictObjectResult>(result);
        using var checkDb = new AgiPulsDbContext(
            new DbContextOptionsBuilder<AgiPulsDbContext>().UseInMemoryDatabase(name).Options);
        Assert.Equal(5, await checkDb.Classes.CountAsync());
    }

    // ---- DELETE competitions/{id}/classes/group ------------------------------------------------

    [Fact]
    public async Task DeleteGroup_RemovesThatGroupAndKeepsTheOthers()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var (competitionId, ruleSetId) = await SeedCompetitionAndRuleSetAsync(db, organizerId);
        var controller = CreateController(db, organizerId);
        var doomed = await CreateGroupAsync(controller, competitionId, ruleSetId, ClassLevel.Hoppklass);
        var kept = await CreateGroupAsync(controller, competitionId, ruleSetId, ClassLevel.Agilityklass);

        var result = await controller.DeleteGroup(competitionId, doomed.Select(c => c.Id).ToArray());

        Assert.IsType<NoContentResult>(result);
        var remaining = await db.Classes.Select(c => c.Id).ToListAsync();
        Assert.Equal(kept.Select(c => c.Id).Order(), remaining.Order());
    }

    [Fact]
    public async Task DeleteGroup_WithAnEntryInOneSize_ReturnsConflictAndDeletesNothing()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var (competitionId, ruleSetId) = await SeedCompetitionAndRuleSetAsync(db, organizerId);
        var controller = CreateController(db, organizerId);
        var group = await CreateGroupAsync(controller, competitionId, ruleSetId);
        await AddEntryAsync(db, group.Single(c => c.SizeCategory == SizeCategory.L).Id);

        var result = await controller.DeleteGroup(competitionId, group.Select(c => c.Id).ToArray());

        Assert.IsType<ConflictObjectResult>(result);
        Assert.Equal(5, await db.Classes.CountAsync());
    }

    [Fact]
    public async Task DeleteGroup_WithStruckEntriesInSeveralSizes_RemovesThemWithTheGroup()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var (competitionId, ruleSetId) = await SeedCompetitionAndRuleSetAsync(db, organizerId);
        var controller = CreateController(db, organizerId);
        var group = await CreateGroupAsync(controller, competitionId, ruleSetId);
        await AddEntryAsync(db, group.Single(c => c.SizeCategory == SizeCategory.S).Id, isStruck: true);
        await AddEntryAsync(db, group.Single(c => c.SizeCategory == SizeCategory.L).Id, isStruck: true);

        var result = await controller.DeleteGroup(competitionId, group.Select(c => c.Id).ToArray());

        Assert.IsType<NoContentResult>(result);
        Assert.Empty(await db.Classes.ToListAsync());
        Assert.Empty(await db.Entries.ToListAsync());
        Assert.Empty(await db.Dogs.ToListAsync());
        Assert.Empty(await db.Handlers.ToListAsync());
    }

    [Fact]
    public async Task DeleteGroup_WithClassesFromDifferentGroups_ReturnsBadRequest()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var (competitionId, ruleSetId) = await SeedCompetitionAndRuleSetAsync(db, organizerId);
        var controller = CreateController(db, organizerId);
        var first = await CreateGroupAsync(controller, competitionId, ruleSetId, ClassLevel.Hoppklass);
        var second = await CreateGroupAsync(controller, competitionId, ruleSetId, ClassLevel.Agilityklass);

        var result = await controller.DeleteGroup(competitionId, [first[0].Id, second[0].Id]);

        Assert.IsType<BadRequestObjectResult>(result);
        Assert.Equal(10, await db.Classes.CountAsync());
    }

    [Fact]
    public async Task DeleteGroup_WithNoIds_ReturnsBadRequest()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var (competitionId, _) = await SeedCompetitionAndRuleSetAsync(db, organizerId);

        var result = await CreateController(db, organizerId).DeleteGroup(competitionId, []);

        Assert.IsType<BadRequestObjectResult>(result);
    }

    [Fact]
    public async Task DeleteGroup_WithAnIdFromAnotherCompetition_ReturnsNotFound()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var (competitionId, ruleSetId) = await SeedCompetitionAndRuleSetAsync(db, organizerId);
        var (otherCompetitionId, _) = await SeedCompetitionAndRuleSetAsync(db, organizerId);
        var controller = CreateController(db, organizerId);
        var group = await CreateGroupAsync(controller, competitionId, ruleSetId);

        var result = await controller.DeleteGroup(otherCompetitionId, group.Select(c => c.Id).ToArray());

        Assert.IsType<NotFoundResult>(result);
        Assert.Equal(5, await db.Classes.CountAsync());
    }

    [Fact]
    public async Task DeleteGroup_ForAnotherOrganizersCompetition_ReturnsNotFound()
    {
        using var db = CreateDb();
        var owner = Guid.NewGuid();
        var (competitionId, ruleSetId) = await SeedCompetitionAndRuleSetAsync(db, owner);
        var group = await CreateGroupAsync(CreateController(db, owner), competitionId, ruleSetId);

        var result = await CreateController(db, Guid.NewGuid())
            .DeleteGroup(competitionId, group.Select(c => c.Id).ToArray());

        Assert.IsType<NotFoundResult>(result);
        Assert.Equal(5, await db.Classes.CountAsync());
    }

    // ---- POST classes/{id}/sizes ---------------------------------------------------------------

    [Fact]
    public async Task AddSize_AfterADeletedSize_RestoresItWithTheGroupsSettings()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var (competitionId, ruleSetId) = await SeedCompetitionAndRuleSetAsync(db, organizerId);
        var controller = CreateController(db, organizerId);
        var created = await CreateGroupAsync(controller, competitionId, ruleSetId);
        await controller.Delete(created.Single(c => c.SizeCategory == SizeCategory.XL).Id);

        var result = await controller.AddSize(created[0].Id, new ClassesController.AddSizeRequest(SizeCategory.XL));

        var dto = Assert.IsType<ClassesController.ClassDto>(Assert.IsType<ObjectResult>(result.Result).Value);
        Assert.Equal(201, ((ObjectResult)result.Result!).StatusCode);
        Assert.Equal(SizeCategory.XL, dto.SizeCategory);
        Assert.Equal(ClassType.A, dto.Type);
        Assert.Equal(ClassLevel.Hoppklass, dto.Level);
        Assert.Equal(ruleSetId, dto.RuleSetId);
        Assert.Equal("Jane Judge", dto.JudgeName);
        Assert.Equal(ClassStatus.Draft, dto.Status);
        Assert.Equal(5, await db.Classes.CountAsync());
    }

    [Fact]
    public async Task AddSize_ForAnAnnatClass_KeepsTheCustomLevelName()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var (competitionId, ruleSetId) = await SeedCompetitionAndRuleSetAsync(db, organizerId);
        var controller = CreateController(db, organizerId);
        var created = (await controller.CreateGroup(
            competitionId, ValidRequest(ruleSetId) with { Level = ClassLevel.Annat, CustomLevelName = "Veteran" })).Value!.ToList();
        await controller.Delete(created.Single(c => c.SizeCategory == SizeCategory.S).Id);

        var result = await controller.AddSize(created[0].Id, new ClassesController.AddSizeRequest(SizeCategory.S));

        var dto = (ClassesController.ClassDto)((ObjectResult)result.Result!).Value!;
        Assert.Equal("Veteran", dto.CustomLevelName);
    }

    [Fact]
    public async Task AddSize_ThatAlreadyExists_ReturnsConflict()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var (competitionId, ruleSetId) = await SeedCompetitionAndRuleSetAsync(db, organizerId);
        var controller = CreateController(db, organizerId);
        var created = await CreateGroupAsync(controller, competitionId, ruleSetId);

        var result = await controller.AddSize(created[0].Id, new ClassesController.AddSizeRequest(SizeCategory.M));

        Assert.IsType<ConflictObjectResult>(result.Result);
        Assert.Equal(5, await db.Classes.CountAsync());
    }

    [Fact]
    public async Task AddSize_WithUnknownSize_ReturnsBadRequest()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var (competitionId, ruleSetId) = await SeedCompetitionAndRuleSetAsync(db, organizerId);
        var controller = CreateController(db, organizerId);
        var created = await CreateGroupAsync(controller, competitionId, ruleSetId);

        var result = await controller.AddSize(created[0].Id, new ClassesController.AddSizeRequest((SizeCategory)99));

        Assert.IsType<BadRequestObjectResult>(result.Result);
    }

    [Fact]
    public async Task AddSize_ForAnotherOrganizersClass_ReturnsNotFound()
    {
        using var db = CreateDb();
        var owner = Guid.NewGuid();
        var (competitionId, ruleSetId) = await SeedCompetitionAndRuleSetAsync(db, owner);
        var ownerController = CreateController(db, owner);
        var created = await CreateGroupAsync(ownerController, competitionId, ruleSetId);
        await ownerController.Delete(created.Single(c => c.SizeCategory == SizeCategory.XL).Id);

        var result = await CreateController(db, Guid.NewGuid())
            .AddSize(created[0].Id, new ClassesController.AddSizeRequest(SizeCategory.XL));

        Assert.IsType<NotFoundResult>(result.Result);
        Assert.Equal(4, await db.Classes.CountAsync());
    }
}
