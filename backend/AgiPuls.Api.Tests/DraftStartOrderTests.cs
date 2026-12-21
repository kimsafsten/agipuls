using System.Security.Claims;
using AgiPuls.Api.Controllers;
using AgiPuls.Api.Data;
using AgiPuls.Api.Models;
using AgiPuls.Api.Ordering;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;

namespace AgiPuls.Api.Tests;

// The start order of a class between the draw and publishing. Runs on SQLite, since the in-memory
// database does not enforce the unique index on (ClassId, StartNumber).
public sealed class DraftStartOrderTests : IDisposable
{
    private static readonly string[] FourDogs = ["Rex", "Buster", "Alfa", "Molly"];

    private readonly SqliteConnection _connection;
    private readonly Guid _organizerId = Guid.NewGuid();
    private readonly Guid _competitionId = Guid.NewGuid();

    public DraftStartOrderTests()
    {
        // Foreign keys are off so that the tests don't have to seed organizers and rule sets.
        _connection = new SqliteConnection("DataSource=:memory:;Foreign Keys=False");
        _connection.Open();

        using var db = CreateDb();
        db.Database.EnsureCreated();
        db.Competitions.Add(new Competition
        {
            Id = _competitionId,
            OrganizerId = _organizerId,
            Name = "Club Championship",
            Location = "Malmö",
            Date = new DateOnly(2027, 5, 1),
            ContactEmail = "admin@example.com",
        });
        db.SaveChanges();
    }

    public void Dispose() => _connection.Dispose();

    private AgiPulsDbContext CreateDb(params IInterceptor[] interceptors) =>
        new(new DbContextOptionsBuilder<AgiPulsDbContext>()
            .UseSqlite(_connection)
            .AddInterceptors(interceptors)
            .Options);

    // Every request gets its own context, like in the app.
    private T Controller<T>(Func<AgiPulsDbContext, T> create) where T : ControllerBase
    {
        var controller = create(CreateDb());
        var user = new ClaimsPrincipal(new ClaimsIdentity(
        [
            new Claim(ClaimTypes.Role, "Admin"),
            new Claim("OrganizerId", _organizerId.ToString()),
        ]));
        controller.ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext { User = user } };
        return controller;
    }

    private StartListController StartLists() => Controller(db => new StartListController(db));

    private EntriesController Entries() => Controller(db => new EntriesController(db));

    private async Task<Guid> SeedClassAsync(ClassType type = ClassType.A)
    {
        using var db = CreateDb();
        var classEntity = new Class
        {
            CompetitionId = _competitionId,
            Type = type,
            Level = ClassLevel.Blabar,
            SizeCategory = SizeCategory.M,
            RuleSetId = Guid.NewGuid(),
        };
        db.Classes.Add(classEntity);
        await db.SaveChangesAsync();
        return classEntity.Id;
    }

    // Each dog gets its own handler unless an email is shared.
    private async Task<Guid> SeedEntryAsync(
        Guid classId, string dogName, int? number = null, string? email = null, bool struck = false)
    {
        using var db = CreateDb();
        var handler = new Handler { Name = "Anna Andersson", Email = email ?? $"{dogName}@example.com" };
        var dog = new Dog
        {
            Name = dogName,
            Breed = "Border Collie",
            DateOfBirth = new DateOnly(2022, 6, 5),
            HandlerId = handler.Id,
        };
        var entry = new Entry
        {
            DogId = dog.Id,
            ClassId = classId,
            StartNumber = number,
            RunningOrder = number,
            IsStruck = struck,
        };
        db.AddRange(handler, dog, entry);
        await db.SaveChangesAsync();
        return entry.Id;
    }

    private async Task<Guid> AddLateEntryAsync(Guid classId, string dogName)
    {
        var request = new EntriesController.AddEntryRequest(
            "Bo Berg", $"{dogName}@example.com", dogName, "", new DateOnly(2022, 6, 5), [classId]);
        var result = await Entries().AddManual(_competitionId, request);
        return Assert.Single(result.Value!).Id;
    }

    // Dog name, start number and running order, in running order.
    private async Task<List<(string, int?, int?)>> NumbersAsync(Guid classId)
    {
        using var db = CreateDb();
        var entries = await db.Entries.Where(e => e.ClassId == classId).Include(e => e.Dog).ToListAsync();
        return RunningOrderMover.InRunningOrder(entries)
            .Select(e => (e.Dog!.Name, e.StartNumber, e.RunningOrder))
            .ToList();
    }

    [Fact]
    public async Task Generate_ASecondTime_ReturnsConflictAndKeepsTheOrder()
    {
        var classId = await SeedClassAsync();
        await SeedEntryAsync(classId, "Rex");
        await SeedEntryAsync(classId, "Buster");
        await StartLists().Generate(classId);
        var drawn = await NumbersAsync(classId);

        var result = await StartLists().Generate(classId);

        Assert.IsType<ConflictObjectResult>(result.Result);
        Assert.Equal(drawn, await NumbersAsync(classId));
    }

    [Fact]
    public async Task Generate_WhenAnEntryIsAddedDuringTheDraw_ReturnsConflictAndNumbersNothing()
    {
        var classId = await SeedClassAsync();
        await SeedEntryAsync(classId, "Rex");
        var interceptor = new BeforeFirstSaveInterceptor(() => AddLateEntryAsync(classId, "Alfa"));
        var controller = Controller(_ => new StartListController(CreateDb(interceptor)));

        var result = await controller.Generate(classId);

        Assert.IsType<ConflictObjectResult>(result.Result);
        Assert.All(await NumbersAsync(classId), e => Assert.Null(e.Item2));
    }

    [Fact]
    public async Task AddingAnEntryAfterTheDraw_NumbersItLastAndLetsTheClassBePublished()
    {
        var classId = await SeedClassAsync();
        await SeedEntryAsync(classId, "Rex");
        await SeedEntryAsync(classId, "Buster");
        await StartLists().Generate(classId);

        await AddLateEntryAsync(classId, "Alfa");

        Assert.Equal(("Alfa", 3, 3), (await NumbersAsync(classId))[2]);
        Assert.IsType<StartListController.StartListDto>((await StartLists().Publish(classId)).Value);
    }

    [Fact]
    public async Task AddingAnEntryBeforeTheDraw_LeavesItWithoutNumbers()
    {
        var classId = await SeedClassAsync();

        await AddLateEntryAsync(classId, "Rex");

        Assert.Equal([("Rex", null, null)], await NumbersAsync(classId));
    }

    [Fact]
    public async Task Unstrike_AfterTheDraw_NumbersTheEntryLast()
    {
        var classId = await SeedClassAsync();
        await SeedEntryAsync(classId, "Rex", number: 1);
        var struckId = await SeedEntryAsync(classId, "Alfa", struck: true);

        await Entries().Unstrike(struckId);

        Assert.Equal([("Rex", 1, 1), ("Alfa", 2, 2)], await NumbersAsync(classId));
    }

    [Fact]
    public async Task Move_BeforePublishing_RenumbersTheStartNumbersWithTheOrder()
    {
        var classId = await SeedClassAsync();
        await SeedEntryAsync(classId, "Rex", number: 1);
        await SeedEntryAsync(classId, "Buster", number: 2);
        var alfa = await SeedEntryAsync(classId, "Alfa", number: 3);

        var result = await StartLists().Move(classId, new MoveEntryRequest(alfa, 1));

        Assert.NotNull(result.Value);
        Assert.Equal([("Alfa", 1, 1), ("Rex", 2, 2), ("Buster", 3, 3)], await NumbersAsync(classId));
    }

    // The first of the two saves has cleared the numbers, so without the transaction the class
    // would be left without them.
    [Fact]
    public async Task Move_WhenTheSecondSaveFails_KeepsTheOldNumbers()
    {
        var classId = await SeedClassAsync();
        await SeedEntryAsync(classId, "Rex", number: 1);
        var buster = await SeedEntryAsync(classId, "Buster", number: 2);
        var controller = Controller(_ => new StartListController(CreateDb(new FailSecondSaveInterceptor())));

        await Assert.ThrowsAsync<InvalidOperationException>(
            () => controller.Move(classId, new MoveEntryRequest(buster, 1)));

        Assert.Equal([("Rex", 1, 1), ("Buster", 2, 2)], await NumbersAsync(classId));
    }

    private sealed class FailSecondSaveInterceptor : SaveChangesInterceptor
    {
        private int _saves;

        public override ValueTask<InterceptionResult<int>> SavingChangesAsync(
            DbContextEventData eventData, InterceptionResult<int> result, CancellationToken cancellationToken = default) =>
            ++_saves == 2
                ? throw new InvalidOperationException("The second save fails.")
                : ValueTask.FromResult(result);
    }

    // Classes drawn before late entries were numbered can hold one without a number.
    [Fact]
    public async Task Move_WithAnUnnumberedEntryAfterTheDraw_NumbersEveryEntry()
    {
        var classId = await SeedClassAsync();
        var rex = await SeedEntryAsync(classId, "Rex", number: 1);
        await SeedEntryAsync(classId, "Buster", number: 2);
        await SeedEntryAsync(classId, "Alfa");

        await StartLists().Move(classId, new MoveEntryRequest(rex, 2));

        Assert.Equal([("Buster", 1, 1), ("Rex", 2, 2), ("Alfa", 3, 3)], await NumbersAsync(classId));
    }

    [Fact]
    public async Task Move_BeforeTheDraw_ReturnsConflict()
    {
        var classId = await SeedClassAsync();
        await SeedEntryAsync(classId, "Rex");
        var buster = await SeedEntryAsync(classId, "Buster");

        var result = await StartLists().Move(classId, new MoveEntryRequest(buster, 1));

        Assert.IsType<ConflictObjectResult>(result.Result);
        Assert.All(await NumbersAsync(classId), e => Assert.Null(e.Item2));
    }

    [Theory]
    [InlineData("Rex")]
    [InlineData("Buster")]
    public async Task MovingAnEntryToAnotherClass_ClosesTheGapItLeaves(string moved)
    {
        var classId = await SeedClassAsync();
        var target = await SeedClassAsync(ClassType.B);
        var ids = new Dictionary<string, Guid>
        {
            ["Rex"] = await SeedEntryAsync(classId, "Rex", number: 1),
            ["Buster"] = await SeedEntryAsync(classId, "Buster", number: 2),
            ["Alfa"] = await SeedEntryAsync(classId, "Alfa", number: 3),
            ["Molly"] = await SeedEntryAsync(classId, "Molly", number: 4),
        };

        var result = await Entries().Move(ids[moved], new EntriesController.MoveToClassRequest(target));

        Assert.NotNull(result.Value);
        var left = FourDogs.Where(name => name != moved);
        Assert.Equal(left.Select((name, i) => (name, (int?)(i + 1), (int?)(i + 1))), await NumbersAsync(classId));
    }
}
