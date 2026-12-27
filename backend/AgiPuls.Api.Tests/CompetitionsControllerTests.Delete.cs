using AgiPuls.Api.Controllers;
using AgiPuls.Api.Data;
using AgiPuls.Api.Models;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace AgiPuls.Api.Tests;

public partial class CompetitionsControllerTests
{
    private static async Task<Guid> CreateCompetitionAsync(CompetitionsController controller) =>
        GetCreatedDto(await controller.Create(ValidRequest())).Id;

    private static async Task<List<Class>> AddClassesAsync(AgiPulsDbContext db, Guid competitionId)
    {
        var ruleSet = new RuleSet { Name = "Official rules" };
        var classes = Enum.GetValues<SizeCategory>()
            .Select(size => new Class
            {
                CompetitionId = competitionId,
                RuleSetId = ruleSet.Id,
                Type = ClassType.A,
                Level = ClassLevel.Hoppklass,
                SizeCategory = size,
            })
            .ToList();

        db.RuleSets.Add(ruleSet);
        db.Classes.AddRange(classes);
        await db.SaveChangesAsync();

        return classes;
    }

    private static async Task<Dog> AddEntryAsync(
        AgiPulsDbContext db, Guid classId, bool withResult = false, bool isStruck = false, Dog? dog = null)
    {
        if (dog is null)
        {
            var handler = new Handler { Name = "Hanna", Email = "hanna@example.com" };
            dog = new Dog { Name = "Rex", Breed = "Border collie", HandlerId = handler.Id, Handler = handler };
            db.Dogs.Add(dog);
        }

        var entry = new Entry { DogId = dog.Id, ClassId = classId, IsStruck = isStruck };
        if (withResult)
        {
            entry.Result = new Result { EntryId = entry.Id };
        }

        db.Entries.Add(entry);
        await db.SaveChangesAsync();
        return dog;
    }

    [Fact]
    public async Task Delete_RemovesTheCompetitionAndItsClasses()
    {
        using var db = CreateDb();
        var controller = CreateController(db, Guid.NewGuid());
        var id = await CreateCompetitionAsync(controller);
        await AddClassesAsync(db, id);

        var result = await controller.Delete(id);

        Assert.IsType<NoContentResult>(result);
        Assert.Empty(await db.Competitions.ToListAsync());
        Assert.Empty(await db.Classes.ToListAsync());
    }

    [Fact]
    public async Task Delete_LeavesOtherCompetitionsAlone()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var controller = CreateController(db, organizerId);
        var doomed = await CreateCompetitionAsync(controller);
        var kept = await CreateCompetitionAsync(controller);
        await AddClassesAsync(db, doomed);
        await AddClassesAsync(db, kept);

        await controller.Delete(doomed);

        Assert.Equal(kept, (await db.Competitions.SingleAsync()).Id);
        Assert.Equal(5, await db.Classes.CountAsync(c => c.CompetitionId == kept));
        Assert.Equal(5, await db.Classes.CountAsync());
    }

    [Fact]
    public async Task Delete_WithoutClasses_Works()
    {
        using var db = CreateDb();
        var controller = CreateController(db, Guid.NewGuid());
        var id = await CreateCompetitionAsync(controller);

        var result = await controller.Delete(id);

        Assert.IsType<NoContentResult>(result);
        Assert.Empty(await db.Competitions.ToListAsync());
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task Delete_WithAnEntry_ReturnsConflictAndDeletesNothing(bool withResult)
    {
        using var db = CreateDb();
        var controller = CreateController(db, Guid.NewGuid());
        var id = await CreateCompetitionAsync(controller);
        var classes = await AddClassesAsync(db, id);
        await AddEntryAsync(db, classes[2].Id, withResult);

        var result = await controller.Delete(id);

        Assert.IsType<ConflictObjectResult>(result);
        Assert.Single(await db.Competitions.ToListAsync());
        Assert.Equal(5, await db.Classes.CountAsync());
        Assert.Single(await db.Entries.ToListAsync());
        Assert.Equal(withResult ? 1 : 0, await db.Results.CountAsync());
    }

    [Fact]
    public async Task Delete_WithAnActiveEntryAmongStruckOnes_ReturnsConflictAndDeletesNothing()
    {
        using var db = CreateDb();
        var controller = CreateController(db, Guid.NewGuid());
        var id = await CreateCompetitionAsync(controller);
        var classes = await AddClassesAsync(db, id);
        await AddEntryAsync(db, classes[0].Id, isStruck: true);
        await AddEntryAsync(db, classes[1].Id);

        var result = await controller.Delete(id);

        Assert.IsType<ConflictObjectResult>(result);
        Assert.Single(await db.Competitions.ToListAsync());
        Assert.Equal(2, await db.Entries.CountAsync());
        Assert.Equal(2, await db.Handlers.CountAsync());
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task Delete_WithOnlyStruckEntries_RemovesEverythingTheyLeaveBehind(bool withResult)
    {
        using var db = CreateDb();
        var controller = CreateController(db, Guid.NewGuid());
        var id = await CreateCompetitionAsync(controller);
        var classes = await AddClassesAsync(db, id);
        await AddEntryAsync(db, classes[0].Id, withResult, isStruck: true);
        await AddEntryAsync(db, classes[1].Id, withResult, isStruck: true);

        var result = await controller.Delete(id);

        Assert.IsType<NoContentResult>(result);
        Assert.Empty(await db.Competitions.ToListAsync());
        Assert.Empty(await db.Classes.ToListAsync());
        Assert.Empty(await db.Entries.ToListAsync());
        Assert.Empty(await db.Results.ToListAsync());
        Assert.Empty(await db.Dogs.ToListAsync());
        Assert.Empty(await db.Handlers.ToListAsync());
    }

    [Fact]
    public async Task Delete_WithOnlyStruckEntries_KeepsTheRowsOfOtherCompetitions()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var controller = CreateController(db, organizerId);
        var doomed = await CreateCompetitionAsync(controller);
        var kept = await CreateCompetitionAsync(controller);
        var doomedClasses = await AddClassesAsync(db, doomed);
        var keptClasses = await AddClassesAsync(db, kept);
        await AddEntryAsync(db, doomedClasses[0].Id, isStruck: true);
        var keptDog = await AddEntryAsync(db, keptClasses[0].Id, withResult: true);
        // The same dog is entered in both, which the app does not do on its own, so nothing that
        // the kept competition still uses may go.
        await AddEntryAsync(db, doomedClasses[1].Id, isStruck: true, dog: keptDog);

        var result = await controller.Delete(doomed);

        Assert.IsType<NoContentResult>(result);
        Assert.Equal(kept, (await db.Competitions.SingleAsync()).Id);
        Assert.Equal(5, await db.Classes.CountAsync());
        Assert.Equal(keptClasses[0].Id, (await db.Entries.SingleAsync()).ClassId);
        Assert.Equal(1, await db.Results.CountAsync());
        Assert.Equal(keptDog.Id, (await db.Dogs.SingleAsync()).Id);
        Assert.Equal(keptDog.HandlerId, (await db.Handlers.SingleAsync()).Id);
    }

    [Fact]
    public async Task Delete_ForAnotherOrganizersCompetition_ReturnsNotFound()
    {
        using var db = CreateDb();
        var owner = CreateController(db, Guid.NewGuid());
        var id = await CreateCompetitionAsync(owner);
        await AddClassesAsync(db, id);

        var result = await CreateController(db, Guid.NewGuid()).Delete(id);

        Assert.IsType<NotFoundResult>(result);
        Assert.Single(await db.Competitions.ToListAsync());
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
    public async Task Delete_WhenAnEntryIsAddedWhileDeleting_ReturnsConflictAndKeepsTheCompetition()
    {
        var name = Guid.NewGuid().ToString();
        var organizerId = Guid.NewGuid();
        Guid competitionId;
        Guid classId;
        using (var setupDb = new AgiPulsDbContext(
            new DbContextOptionsBuilder<AgiPulsDbContext>().UseInMemoryDatabase(name).Options))
        {
            competitionId = await CreateCompetitionAsync(CreateController(setupDb, organizerId));
            classId = (await AddClassesAsync(setupDb, competitionId))[0].Id;
        }

        // A second device adds an entry (which changes EntriesVersion) after the classes have been
        // loaded but before they are deleted.
        var addEntryElsewhere = new BeforeFirstSaveInterceptor(async () =>
        {
            using var otherDb = new AgiPulsDbContext(
                new DbContextOptionsBuilder<AgiPulsDbContext>().UseInMemoryDatabase(name).Options);
            (await otherDb.Classes.SingleAsync(c => c.Id == classId)).EntriesVersion = Guid.NewGuid();
            await otherDb.SaveChangesAsync();
        });

        using var db = new AgiPulsDbContext(
            new DbContextOptionsBuilder<AgiPulsDbContext>()
                .UseInMemoryDatabase(name)
                .AddInterceptors(addEntryElsewhere)
                .Options);

        var result = await CreateController(db, organizerId).Delete(competitionId);

        Assert.IsType<ConflictObjectResult>(result);
        using var checkDb = new AgiPulsDbContext(
            new DbContextOptionsBuilder<AgiPulsDbContext>().UseInMemoryDatabase(name).Options);
        Assert.Single(await checkDb.Competitions.ToListAsync());
        Assert.Equal(5, await checkDb.Classes.CountAsync());
    }
}
