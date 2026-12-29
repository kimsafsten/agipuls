using AgiPuls.Api.Controllers;
using AgiPuls.Api.Models;
using AgiPuls.Api.Ordering;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace AgiPuls.Api.Tests;

// What only a real PostgreSQL can show: the unique indexes and foreign keys of the migrations, and
// what the controllers do when the database refuses a save. The in-memory database enforces none of
// them and never throws a PostgresException. Needs Docker or AGIPULS_TEST_POSTGRES, see PostgresServer.
public sealed class PostgresConstraintTests : PostgresTestBase
{
    private static async Task<PostgresException> RefusedSaveAsync(Func<Task> save)
    {
        var ex = await Assert.ThrowsAsync<DbUpdateException>(save);
        return Assert.IsType<PostgresException>(ex.InnerException);
    }

    private static void AssertSaveFailedOnUniqueIndex(SaveFailureRecorder recorder) =>
        Assert.Contains(recorder.Failures, f =>
            f.InnerException is PostgresException { SqlState: PostgresErrorCodes.UniqueViolation });

    private async Task<Guid> AddLateEntryAsync(Guid classId, string dogName)
    {
        var request = new EntriesController.AddEntryRequest(
            "Bo Berg", $"{dogName}@example.com", dogName, "", new DateOnly(2022, 6, 5), [classId]);
        var result = await Controller(db => new EntriesController(db)).AddManual(CompetitionId, request);
        return Assert.Single(result.Value!).Id;
    }

    [PostgresFact]
    public async Task TheMigrations_MatchTheModel()
    {
        await using var db = CreateDb();

        Assert.False(db.Database.HasPendingModelChanges());
    }

    [PostgresFact]
    public async Task TwoEntriesWithTheSameStartNumberInAClass_AreRefused()
    {
        var classId = await SeedClassAsync();
        await SeedEntryAsync(classId, "Rex", number: 1);

        var refused = await RefusedSaveAsync(() => SeedEntryAsync(classId, "Buster", number: 1));

        Assert.Equal(PostgresErrorCodes.UniqueViolation, refused.SqlState);
    }

    // The index is on (ClassId, StartNumber), and PostgreSQL lets a column that is NULL repeat, so a
    // class that has not been drawn can hold any number of entries.
    [PostgresFact]
    public async Task EntriesWithoutStartNumbers_CanShareAClass()
    {
        var classId = await SeedClassAsync();

        await SeedEntryAsync(classId, "Rex");
        await SeedEntryAsync(classId, "Buster");

        Assert.Equal(2, (await NumbersAsync(classId)).Count);
    }

    [PostgresFact]
    public async Task AClassWithARuleSetThatDoesNotExist_IsRefused()
    {
        await using var db = CreateDb();
        db.Classes.Add(new Class
        {
            CompetitionId = CompetitionId,
            RuleSetId = Guid.NewGuid(),
            Type = ClassType.A,
            Level = ClassLevel.Blabar,
            SizeCategory = SizeCategory.M,
        });

        var refused = await RefusedSaveAsync(() => db.SaveChangesAsync());

        Assert.Equal(PostgresErrorCodes.ForeignKeyViolation, refused.SqlState);
    }

    // The check for an existing size and the save are not one step. Two requests can both pass the
    // check, and only the unique index on the class lets one of them through.
    [PostgresFact]
    public async Task AddSize_WhenTheSameSizeIsAddedMeanwhile_ReturnsConflict()
    {
        var small = await SeedClassAsync(size: SizeCategory.S);
        var recorder = new SaveFailureRecorder();
        var interceptor = new BeforeFirstSaveInterceptor(() => SeedClassAsync(size: SizeCategory.M));
        var controller = Controller(db => new ClassesController(db), interceptor, recorder);

        var result = await controller.AddSize(small, new ClassesController.AddSizeRequest(SizeCategory.M));

        Assert.IsType<ConflictObjectResult>(result.Result);
        AssertSaveFailedOnUniqueIndex(recorder);
        await using var db = CreateDb();
        Assert.Equal(1, await db.Classes.CountAsync(c => c.SizeCategory == SizeCategory.M));
    }

    // Two late entries are both numbered as the last one, 3. Whichever is saved second is refused, by
    // the unique index on the start number or by the class having changed, and the class never ends up
    // with two entries numbered 3.
    [PostgresFact]
    public async Task AddingALateEntry_WhenAnotherTakesTheNumberMeanwhile_ReturnsConflictAndKeepsNumbersUnique()
    {
        var classId = await SeedClassAsync();
        await SeedEntryAsync(classId, "Rex", number: 1);
        await SeedEntryAsync(classId, "Buster", number: 2);
        var interceptor = new BeforeFirstSaveInterceptor(() => AddLateEntryAsync(classId, "Alfa"));
        var controller = Controller(db => new EntriesController(db), interceptor);
        var request = new EntriesController.AddEntryRequest(
            "Bo Berg", "Molly@example.com", "Molly", "", new DateOnly(2022, 6, 5), [classId]);

        var result = await controller.AddManual(CompetitionId, request);

        Assert.IsType<ConflictObjectResult>(result.Result);
        Assert.Equal([("Rex", 1, 1), ("Buster", 2, 2), ("Alfa", 3, 3)], await NumbersAsync(classId));
    }

    [PostgresFact]
    public async Task Generate_WhenTheClassIsDrawnMeanwhile_ReturnsConflictAndKeepsTheOtherDraw()
    {
        var classId = await SeedClassAsync();
        await SeedEntryAsync(classId, "Rex");
        await SeedEntryAsync(classId, "Buster");
        await SeedEntryAsync(classId, "Alfa");
        List<(string, int?, int?)> otherDraw = [];
        var interceptor = new BeforeFirstSaveInterceptor(async () =>
        {
            await Controller(db => new StartListController(db)).Generate(classId);
            otherDraw = await NumbersAsync(classId);
        });
        var controller = Controller(db => new StartListController(db), interceptor);

        var result = await controller.Generate(classId);

        Assert.IsType<ConflictObjectResult>(result.Result);
        Assert.Equal([1, 2, 3], otherDraw.Select(n => n.Item2).Order());
        Assert.Equal(otherDraw, await NumbersAsync(classId));
    }

    // Moving renumbers the whole class. PostgreSQL checks a unique index after every row it changes,
    // so two entries swapping numbers would be refused if the moves were saved in one step.
    [PostgresFact]
    public async Task Move_RenumbersTheClassWithoutBreakingTheUniqueIndex()
    {
        var classId = await SeedClassAsync();
        await SeedEntryAsync(classId, "Rex", number: 1);
        await SeedEntryAsync(classId, "Buster", number: 2);
        var alfa = await SeedEntryAsync(classId, "Alfa", number: 3);

        var result = await Controller(db => new StartListController(db))
            .Move(classId, new MoveEntryRequest(alfa, 1));

        Assert.NotNull(result.Value);
        Assert.Equal([("Alfa", 1, 1), ("Rex", 2, 2), ("Buster", 3, 3)], await NumbersAsync(classId));
    }
}
