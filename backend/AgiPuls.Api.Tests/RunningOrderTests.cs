using System.Security.Claims;
using AgiPuls.Api.Controllers;
using AgiPuls.Api.Data;
using AgiPuls.Api.Models;
using AgiPuls.Api.Ordering;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;

namespace AgiPuls.Api.Tests;

public class RunningOrderTests
{
    private static AgiPulsDbContext CreateDb() => CreateDb(Guid.NewGuid().ToString());

    // Contexts created with the same name share one in-memory database, which lets a test
    // play the part of a second device.
    private static AgiPulsDbContext CreateDb(string name, params IInterceptor[] interceptors) =>
        new(new DbContextOptionsBuilder<AgiPulsDbContext>()
            .UseInMemoryDatabase(name)
            .AddInterceptors(interceptors)
            .Options);

    private static T WithUser<T>(T controller, string role, Guid organizerId) where T : ControllerBase
    {
        var user = new ClaimsPrincipal(new ClaimsIdentity(
        [
            new Claim(ClaimTypes.Role, role),
            new Claim("OrganizerId", organizerId.ToString()),
        ]));

        controller.ControllerContext = new ControllerContext
        {
            HttpContext = new DefaultHttpContext { User = user },
        };

        return controller;
    }

    private static StartListController AdminController(AgiPulsDbContext db, Guid organizerId) =>
        WithUser(new StartListController(db), "Admin", organizerId);

    private static RunningOrderController SecretaryController(AgiPulsDbContext db, Guid organizerId) =>
        WithUser(new RunningOrderController(db, TimeProvider.System), "Secretary", organizerId);

    // A class with the given dogs. Start numbers and running order both start out as 1..n in the
    // order given; a dog marked completed has a finished Result.
    private record Seeded(Guid OrganizerId, Guid ClassId, IReadOnlyDictionary<string, Guid> EntryIds);

    private static async Task<Seeded> SeedAsync(
        AgiPulsDbContext db, ClassStatus status, params (string Dog, bool Completed)[] dogs)
    {
        var organizerId = Guid.NewGuid();
        var competition = new Competition
        {
            OrganizerId = organizerId,
            Name = "Club Championship",
            Location = "Malmö",
            Date = new DateOnly(2027, 5, 1),
            ContactEmail = "admin@example.com",
        };
        var classEntity = new Class
        {
            CompetitionId = competition.Id,
            RuleSetId = Guid.NewGuid(),
            Type = ClassType.A,
            Level = ClassLevel.Blabar,
            SizeCategory = SizeCategory.M,
            Status = status,
        };
        db.Competitions.Add(competition);
        db.Classes.Add(classEntity);

        var handler = new Handler { Name = "Anna Andersson", Email = "anna@example.com" };
        db.Handlers.Add(handler);

        var entryIds = new Dictionary<string, Guid>();
        for (var i = 0; i < dogs.Length; i++)
        {
            var dog = new Dog
            {
                Name = dogs[i].Dog, Breed = "Border Collie", DateOfBirth = new DateOnly(2022, 6, 5), HandlerId = handler.Id,
            };
            var entry = new Entry { DogId = dog.Id, ClassId = classEntity.Id, StartNumber = i + 1, RunningOrder = i + 1 };
            db.Dogs.Add(dog);
            db.Entries.Add(entry);
            db.Results.Add(new Result { EntryId = entry.Id, IsCompleted = dogs[i].Completed });
            entryIds[dogs[i].Dog] = entry.Id;
        }

        await db.SaveChangesAsync();

        return new Seeded(organizerId, classEntity.Id, entryIds);
    }

    private static async Task<string[]> RunningOrderOfAsync(AgiPulsDbContext db, Guid classId) =>
        (await db.Entries
            .Where(e => e.ClassId == classId)
            .Include(e => e.Dog)
            .ToListAsync())
            .OrderBy(e => e.RunningOrder)
            .Select(e => e.Dog!.Name)
            .ToArray();

    private static (string Dog, bool Completed)[] Dogs(string names, int completed = 0) =>
        names.Split(' ').Select((name, i) => (name, i < completed)).ToArray();

    // --- RunningOrderMover ---

    private static List<Entry> Entries(int count, int completed = 0) =>
        Enumerable.Range(1, count)
            .Select(i => new Entry
            {
                StartNumber = i,
                RunningOrder = i,
                Result = new Result { IsCompleted = i <= completed },
            })
            .ToList();

    private static int[] Order(List<Entry> entries) =>
        entries.OrderBy(e => e.RunningOrder).Select(e => e.StartNumber!.Value).ToArray();

    [Theory]
    [InlineData(1, 3, new[] { 2, 3, 1, 4 })]
    [InlineData(4, 1, new[] { 4, 1, 2, 3 })]
    [InlineData(2, 3, new[] { 1, 3, 2, 4 })]
    [InlineData(3, 2, new[] { 1, 3, 2, 4 })]
    public void TryMove_PlacesTheEntryAtTheNewPosition(int fromStartNumber, int newPosition, int[] expected)
    {
        var entries = Entries(4);
        var moved = entries.Single(e => e.StartNumber == fromStartNumber);

        var outcome = RunningOrderMover.TryMove(entries, moved.Id, newPosition);

        Assert.Equal(MoveOutcome.Moved, outcome);
        Assert.Equal(expected, Order(entries));
    }

    [Fact]
    public void TryMove_RenumbersTheRunningOrderOneToNAndNeverChangesStartNumbers()
    {
        var entries = Entries(5);

        RunningOrderMover.TryMove(entries, entries[4].Id, 1);

        Assert.Equal([1, 2, 3, 4, 5], entries.Select(e => e.RunningOrder!.Value).Order());
        Assert.Equal([1, 2, 3, 4, 5], entries.Select(e => e.StartNumber!.Value));
    }

    [Fact]
    public void TryMove_ClosesGapsLeftByDeletedEntries()
    {
        var entries = Entries(3);
        entries[0].RunningOrder = 2;
        entries[1].RunningOrder = 5;
        entries[2].RunningOrder = 9;

        RunningOrderMover.TryMove(entries, entries[2].Id, 1);

        Assert.Equal([1, 2, 3], entries.Select(e => e.RunningOrder!.Value).Order());
        Assert.Equal([3, 1, 2], Order(entries));
    }

    [Theory]
    [InlineData(0)]
    [InlineData(5)]
    [InlineData(-1)]
    public void TryMove_WithAPositionOutsideTheClass_ChangesNothing(int newPosition)
    {
        var entries = Entries(4);

        var outcome = RunningOrderMover.TryMove(entries, entries[0].Id, newPosition);

        Assert.Equal(MoveOutcome.PositionOutOfRange, outcome);
        Assert.Equal([1, 2, 3, 4], Order(entries));
    }

    [Fact]
    public void TryMove_WithAnEntryThatIsNotInTheClass_ChangesNothing()
    {
        var entries = Entries(3);

        var outcome = RunningOrderMover.TryMove(entries, Guid.NewGuid(), 1);

        Assert.Equal(MoveOutcome.UnknownEntry, outcome);
        Assert.Equal([1, 2, 3], Order(entries));
    }

    [Fact]
    public void TryMove_AnEntryThatHasCompletedItsRunCannotBeMoved()
    {
        var entries = Entries(4, completed: 2);

        var outcome = RunningOrderMover.TryMove(entries, entries[0].Id, 4);

        Assert.Equal(MoveOutcome.EntryAlreadyRun, outcome);
        Assert.Equal([1, 2, 3, 4], Order(entries));
    }

    [Fact]
    public void TryMove_NothingCanBePlacedBeforeAnEntryThatHasCompletedItsRun()
    {
        var entries = Entries(4, completed: 2);

        var outcome = RunningOrderMover.TryMove(entries, entries[3].Id, 2);

        Assert.Equal(MoveOutcome.BeforeCompletedEntry, outcome);
        Assert.Equal([1, 2, 3, 4], Order(entries));
    }

    [Fact]
    public void TryMove_CanBePlacedDirectlyAfterTheLastCompletedEntry()
    {
        var entries = Entries(4, completed: 2);

        var outcome = RunningOrderMover.TryMove(entries, entries[3].Id, 3);

        Assert.Equal(MoveOutcome.Moved, outcome);
        Assert.Equal([1, 2, 4, 3], Order(entries));
    }

    [Fact]
    public void TryMove_ADisqualifiedEntryCannotBeMoved()
    {
        var entries = Entries(4);
        entries[0].Result!.IsDisqualified = true;

        var outcome = RunningOrderMover.TryMove(entries, entries[0].Id, 4);

        Assert.Equal(MoveOutcome.EntryAlreadyRun, outcome);
        Assert.Equal([1, 2, 3, 4], Order(entries));
    }

    [Fact]
    public void TryMove_AnEntryCanBePlacedBeforeADisqualifiedOne()
    {
        // Dog 3 was disqualified before dog 2 ran. Dog 4 can still be moved up ahead of both.
        var entries = Entries(4);
        entries[2].Result!.IsDisqualified = true;

        var outcome = RunningOrderMover.TryMove(entries, entries[3].Id, 2);

        Assert.Equal(MoveOutcome.Moved, outcome);
        Assert.Equal([1, 4, 2, 3], Order(entries));
    }

    [Fact]
    public void TryMove_WhenTheDisqualificationIsRemoved_TheEntryCanBeMovedAgain()
    {
        var entries = Entries(4);
        entries[0].Result!.IsDisqualified = true;
        Assert.Equal(MoveOutcome.EntryAlreadyRun, RunningOrderMover.TryMove(entries, entries[0].Id, 3));

        entries[0].Result!.IsDisqualified = false;
        var outcome = RunningOrderMover.TryMove(entries, entries[0].Id, 3);

        Assert.Equal(MoveOutcome.Moved, outcome);
        Assert.Equal([2, 3, 1, 4], Order(entries));
    }

    [Fact]
    public void TryMove_ADisqualifiedEntryDoesNotSetTheLimitForAnEntryPlacedBeforeACompletedOne()
    {
        // Dog 1 has completed its run, dog 2 is disqualified. Dog 4 may go right after dog 1, i.e.
        // before the disqualified dog, but not before the dog that has run.
        var entries = Entries(4, completed: 1);
        entries[1].Result!.IsDisqualified = true;

        Assert.Equal(MoveOutcome.BeforeCompletedEntry, RunningOrderMover.TryMove(entries, entries[3].Id, 1));
        Assert.Equal(MoveOutcome.Moved, RunningOrderMover.TryMove(entries, entries[3].Id, 2));
        Assert.Equal([1, 4, 2, 3], Order(entries));
    }

    [Fact]
    public void TryMove_ADogThatSkippedItsTurnCanBeMovedPastTheOnesThatHaveRun()
    {
        // Dog 1 has not run although dog 2 and 3 have; it can still be moved to the end.
        var entries = Entries(4);
        entries[1].Result!.IsCompleted = true;
        entries[2].Result!.IsCompleted = true;

        var outcome = RunningOrderMover.TryMove(entries, entries[0].Id, 4);

        Assert.Equal(MoveOutcome.Moved, outcome);
        Assert.Equal([2, 3, 4, 1], Order(entries));
    }

    [Fact]
    public void TryMove_AnEntryWithoutAResultCountsAsNotRun()
    {
        var entries = Entries(3);
        foreach (var entry in entries)
        {
            entry.Result = null;
        }

        var outcome = RunningOrderMover.TryMove(entries, entries[2].Id, 1);

        Assert.Equal(MoveOutcome.Moved, outcome);
        Assert.Equal([3, 1, 2], Order(entries));
    }

    // --- Admin: StartListController.Move ---

    [Fact]
    public async Task AdminMove_WhenTheStartListIsPublished_MovesTheEntryAndKeepsTheStartNumbers()
    {
        using var db = CreateDb();
        var seeded = await SeedAsync(db, ClassStatus.StartListPublished, Dogs("Rex Buster Alfa"));

        var response = await AdminController(db, seeded.OrganizerId)
            .Move(seeded.ClassId, new MoveEntryRequest(seeded.EntryIds["Alfa"], 1));

        var dto = Assert.IsType<RunningOrderDto>(response.Value);
        Assert.Equal(
            [seeded.EntryIds["Alfa"], seeded.EntryIds["Rex"], seeded.EntryIds["Buster"]], dto.EntryIds);
        Assert.Equal(["Alfa", "Rex", "Buster"], await RunningOrderOfAsync(db, seeded.ClassId));
        Assert.Equal(
            [1, 2, 3],
            (await db.Entries.Where(e => e.ClassId == seeded.ClassId).OrderBy(e => e.StartNumber).ToListAsync())
                .Select(e => e.StartNumber!.Value));
        Assert.Equal(3, (await db.Entries.SingleAsync(e => e.Id == seeded.EntryIds["Alfa"])).StartNumber);
    }

    [Fact]
    public async Task AdminMove_IsReflectedInTheStartList()
    {
        using var db = CreateDb();
        var seeded = await SeedAsync(db, ClassStatus.StartListPublished, Dogs("Rex Buster Alfa"));
        var controller = AdminController(db, seeded.OrganizerId);

        await controller.Move(seeded.ClassId, new MoveEntryRequest(seeded.EntryIds["Alfa"], 1));
        var startList = Assert.IsType<StartListController.StartListDto>((await controller.Get(seeded.ClassId)).Value);

        Assert.Equal(["Alfa", "Rex", "Buster"], startList.Entries.Select(e => e.DogName));
        Assert.Equal([3, 1, 2], startList.Entries.Select(e => e.StartNumber));
    }

    [Theory]
    [InlineData(ClassStatus.Started)]
    [InlineData(ClassStatus.Finished)]
    public async Task AdminMove_OnceTheClassHasStarted_ReturnsConflict(ClassStatus status)
    {
        using var db = CreateDb();
        var seeded = await SeedAsync(db, status, Dogs("Rex Buster"));

        var response = await AdminController(db, seeded.OrganizerId)
            .Move(seeded.ClassId, new MoveEntryRequest(seeded.EntryIds["Buster"], 1));

        Assert.IsType<ConflictObjectResult>(response.Result);
        Assert.Equal(["Rex", "Buster"], await RunningOrderOfAsync(db, seeded.ClassId));
    }

    [Fact]
    public async Task AdminMove_WhenOrganizerDoesNotOwnTheCompetition_ReturnsNotFound()
    {
        using var db = CreateDb();
        var seeded = await SeedAsync(db, ClassStatus.StartListPublished, Dogs("Rex Buster"));

        var response = await AdminController(db, Guid.NewGuid())
            .Move(seeded.ClassId, new MoveEntryRequest(seeded.EntryIds["Buster"], 1));

        Assert.IsType<NotFoundResult>(response.Result);
        Assert.Equal(["Rex", "Buster"], await RunningOrderOfAsync(db, seeded.ClassId));
    }

    [Fact]
    public async Task AdminMove_WhenTheEntryIsInAnotherClass_ReturnsNotFound()
    {
        using var db = CreateDb();
        var seeded = await SeedAsync(db, ClassStatus.StartListPublished, Dogs("Rex Buster"));
        var other = await SeedAsync(db, ClassStatus.StartListPublished, Dogs("Fido"));

        var response = await AdminController(db, seeded.OrganizerId)
            .Move(seeded.ClassId, new MoveEntryRequest(other.EntryIds["Fido"], 1));

        Assert.IsType<NotFoundResult>(response.Result);
    }

    [Fact]
    public async Task AdminMove_WhenTheClassDoesNotExist_ReturnsNotFound()
    {
        using var db = CreateDb();

        var response = await AdminController(db, Guid.NewGuid())
            .Move(Guid.NewGuid(), new MoveEntryRequest(Guid.NewGuid(), 1));

        Assert.IsType<NotFoundResult>(response.Result);
    }

    [Fact]
    public async Task AdminMove_WithAPositionOutsideTheClass_ReturnsBadRequest()
    {
        using var db = CreateDb();
        var seeded = await SeedAsync(db, ClassStatus.StartListPublished, Dogs("Rex Buster"));

        var response = await AdminController(db, seeded.OrganizerId)
            .Move(seeded.ClassId, new MoveEntryRequest(seeded.EntryIds["Rex"], 3));

        Assert.IsType<BadRequestObjectResult>(response.Result);
    }

    [Fact]
    public async Task AdminMove_ToTheSamePosition_ChangesNothing()
    {
        using var db = CreateDb();
        var seeded = await SeedAsync(db, ClassStatus.StartListPublished, Dogs("Rex Buster"));
        var versionBefore = (await db.Classes.SingleAsync(c => c.Id == seeded.ClassId)).EntriesVersion;

        var response = await AdminController(db, seeded.OrganizerId)
            .Move(seeded.ClassId, new MoveEntryRequest(seeded.EntryIds["Rex"], 1));

        Assert.IsType<RunningOrderDto>(response.Value);
        Assert.Equal(versionBefore, (await db.Classes.SingleAsync(c => c.Id == seeded.ClassId)).EntriesVersion);
    }

    [Fact]
    public async Task AdminMove_ChangesTheEntriesVersionSoAConcurrentChangeIsDetected()
    {
        using var db = CreateDb();
        var seeded = await SeedAsync(db, ClassStatus.StartListPublished, Dogs("Rex Buster"));
        var versionBefore = (await db.Classes.SingleAsync(c => c.Id == seeded.ClassId)).EntriesVersion;

        await AdminController(db, seeded.OrganizerId)
            .Move(seeded.ClassId, new MoveEntryRequest(seeded.EntryIds["Buster"], 1));

        Assert.NotEqual(versionBefore, (await db.Classes.SingleAsync(c => c.Id == seeded.ClassId)).EntriesVersion);
    }

    [Fact]
    public async Task AdminMove_WhenTheClassStartsWhileMoving_ReturnsConflict()
    {
        var name = Guid.NewGuid().ToString();
        using var seedDb = CreateDb(name);
        var seeded = await SeedAsync(seedDb, ClassStatus.StartListPublished, Dogs("Rex Buster"));

        using var db = CreateDb(name, new BeforeFirstSaveInterceptor(async () =>
        {
            using var otherDevice = CreateDb(name);
            var classEntity = await otherDevice.Classes.SingleAsync(c => c.Id == seeded.ClassId);
            classEntity.Status = ClassStatus.Started;
            await otherDevice.SaveChangesAsync();
        }));

        var response = await AdminController(db, seeded.OrganizerId)
            .Move(seeded.ClassId, new MoveEntryRequest(seeded.EntryIds["Buster"], 1));

        Assert.IsType<ConflictObjectResult>(response.Result);
    }

    [Fact]
    public async Task AdminMove_WhenAnotherMoveIsSavedFirst_ReturnsConflict()
    {
        var name = Guid.NewGuid().ToString();
        using var seedDb = CreateDb(name);
        var seeded = await SeedAsync(seedDb, ClassStatus.StartListPublished, Dogs("Rex Buster Alfa"));

        using var db = CreateDb(name, new BeforeFirstSaveInterceptor(async () =>
        {
            using var otherDevice = CreateDb(name);
            await AdminController(otherDevice, seeded.OrganizerId)
                .Move(seeded.ClassId, new MoveEntryRequest(seeded.EntryIds["Alfa"], 1));
        }));

        var response = await AdminController(db, seeded.OrganizerId)
            .Move(seeded.ClassId, new MoveEntryRequest(seeded.EntryIds["Buster"], 1));

        // Only the response is checked: the in-memory database has no transactions, so unlike
        // Postgres it keeps the part of the failed save that was written before the conflict.
        Assert.IsType<ConflictObjectResult>(response.Result);
    }

    // --- Secretary: RunningOrderController.Move ---

    [Fact]
    public async Task SecretaryMove_WhenTheClassIsStarted_MovesAnEntryThatHasNotRun()
    {
        using var db = CreateDb();
        var seeded = await SeedAsync(db, ClassStatus.Started, Dogs("Rex Buster Alfa Fido", completed: 1));

        var response = await SecretaryController(db, seeded.OrganizerId)
            .Move(seeded.ClassId, new MoveEntryRequest(seeded.EntryIds["Fido"], 2));

        Assert.IsType<RunningOrderDto>(response.Value);
        Assert.Equal(["Rex", "Fido", "Buster", "Alfa"], await RunningOrderOfAsync(db, seeded.ClassId));
    }

    [Theory]
    [InlineData(ClassStatus.Draft)]
    [InlineData(ClassStatus.StartListPublished)]
    [InlineData(ClassStatus.Finished)]
    public async Task SecretaryMove_WhenTheClassIsNotStarted_ReturnsConflict(ClassStatus status)
    {
        using var db = CreateDb();
        var seeded = await SeedAsync(db, status, Dogs("Rex Buster"));

        var response = await SecretaryController(db, seeded.OrganizerId)
            .Move(seeded.ClassId, new MoveEntryRequest(seeded.EntryIds["Buster"], 1));

        Assert.IsType<ConflictObjectResult>(response.Result);
        Assert.Equal(["Rex", "Buster"], await RunningOrderOfAsync(db, seeded.ClassId));
    }

    [Fact]
    public async Task SecretaryMove_OfAnEntryThatHasCompletedItsRun_ReturnsConflict()
    {
        using var db = CreateDb();
        var seeded = await SeedAsync(db, ClassStatus.Started, Dogs("Rex Buster Alfa", completed: 1));

        var response = await SecretaryController(db, seeded.OrganizerId)
            .Move(seeded.ClassId, new MoveEntryRequest(seeded.EntryIds["Rex"], 3));

        Assert.IsType<ConflictObjectResult>(response.Result);
        Assert.Equal(["Rex", "Buster", "Alfa"], await RunningOrderOfAsync(db, seeded.ClassId));
    }

    [Fact]
    public async Task SecretaryMove_BeforeAnEntryThatHasCompletedItsRun_ReturnsConflict()
    {
        using var db = CreateDb();
        var seeded = await SeedAsync(db, ClassStatus.Started, Dogs("Rex Buster Alfa", completed: 1));

        var response = await SecretaryController(db, seeded.OrganizerId)
            .Move(seeded.ClassId, new MoveEntryRequest(seeded.EntryIds["Alfa"], 1));

        Assert.IsType<ConflictObjectResult>(response.Result);
        Assert.Equal(["Rex", "Buster", "Alfa"], await RunningOrderOfAsync(db, seeded.ClassId));
    }

    [Fact]
    public async Task SecretaryMove_OfADisqualifiedEntry_ReturnsConflict()
    {
        using var db = CreateDb();
        var seeded = await SeedAsync(db, ClassStatus.Started, Dogs("Rex Buster Alfa"));
        var result = await db.Results.SingleAsync(r => r.EntryId == seeded.EntryIds["Rex"]);
        result.IsDisqualified = true;
        await db.SaveChangesAsync();

        var response = await SecretaryController(db, seeded.OrganizerId)
            .Move(seeded.ClassId, new MoveEntryRequest(seeded.EntryIds["Rex"], 3));

        Assert.IsType<ConflictObjectResult>(response.Result);
        Assert.Equal(["Rex", "Buster", "Alfa"], await RunningOrderOfAsync(db, seeded.ClassId));
    }

    [Fact]
    public async Task SecretaryMove_BeforeADisqualifiedEntry_MovesTheEntry()
    {
        using var db = CreateDb();
        var seeded = await SeedAsync(db, ClassStatus.Started, Dogs("Rex Buster Alfa"));
        var result = await db.Results.SingleAsync(r => r.EntryId == seeded.EntryIds["Buster"]);
        result.IsDisqualified = true;
        await db.SaveChangesAsync();

        var response = await SecretaryController(db, seeded.OrganizerId)
            .Move(seeded.ClassId, new MoveEntryRequest(seeded.EntryIds["Alfa"], 1));

        Assert.IsType<RunningOrderDto>(response.Value);
        Assert.Equal(["Alfa", "Rex", "Buster"], await RunningOrderOfAsync(db, seeded.ClassId));
    }

    [Fact]
    public async Task SecretaryMove_WhenOrganizerDoesNotOwnTheCompetition_ReturnsNotFound()
    {
        using var db = CreateDb();
        var seeded = await SeedAsync(db, ClassStatus.Started, Dogs("Rex Buster"));

        var response = await SecretaryController(db, Guid.NewGuid())
            .Move(seeded.ClassId, new MoveEntryRequest(seeded.EntryIds["Buster"], 1));

        Assert.IsType<NotFoundResult>(response.Result);
    }

    [Fact]
    public async Task SecretaryMove_WhenTheClassIsFinishedWhileMoving_ReturnsConflict()
    {
        var name = Guid.NewGuid().ToString();
        using var seedDb = CreateDb(name);
        var seeded = await SeedAsync(seedDb, ClassStatus.Started, Dogs("Rex Buster"));

        using var db = CreateDb(name, new BeforeFirstSaveInterceptor(async () =>
        {
            using var otherDevice = CreateDb(name);
            var classEntity = await otherDevice.Classes.SingleAsync(c => c.Id == seeded.ClassId);
            classEntity.Status = ClassStatus.Finished;
            await otherDevice.SaveChangesAsync();
        }));

        var response = await SecretaryController(db, seeded.OrganizerId)
            .Move(seeded.ClassId, new MoveEntryRequest(seeded.EntryIds["Buster"], 1));

        Assert.IsType<ConflictObjectResult>(response.Result);
    }

    // --- The results screen follows the running order, scores don't ---

    [Fact]
    public async Task GetClassResults_ListsEntriesInRunningOrderWithTheirOriginalStartNumbers()
    {
        using var db = CreateDb();
        var seeded = await SeedAsync(db, ClassStatus.Started, Dogs("Rex Buster Alfa"));
        // The Result seeded above belongs to a class with no RuleSet row; give it one.
        var ruleSet = new RuleSet { Name = "Test rules", AllowNoTimeResults = true };
        db.RuleSets.Add(ruleSet);
        (await db.Classes.SingleAsync(c => c.Id == seeded.ClassId)).RuleSetId = ruleSet.Id;
        await db.SaveChangesAsync();

        await SecretaryController(db, seeded.OrganizerId)
            .Move(seeded.ClassId, new MoveEntryRequest(seeded.EntryIds["Alfa"], 1));

        var results = WithUser(new ResultsController(db, TimeProvider.System), "Secretary", seeded.OrganizerId);
        var dto = Assert.IsType<ResultsController.ClassResultsDto>((await results.GetClassResults(seeded.ClassId)).Value);

        Assert.Equal(["Alfa", "Rex", "Buster"], dto.Entries.Select(e => e.DogName));
        Assert.Equal([3, 1, 2], dto.Entries.Select(e => e.StartNumber));
    }
}
