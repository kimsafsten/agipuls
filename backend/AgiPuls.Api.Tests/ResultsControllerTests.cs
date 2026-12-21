using System.Security.Claims;
using AgiPuls.Api.Controllers;
using AgiPuls.Api.Data;
using AgiPuls.Api.Models;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;

namespace AgiPuls.Api.Tests;

public class ResultsControllerTests
{
    private static AgiPulsDbContext CreateDb() => CreateDb(Guid.NewGuid().ToString());

    // Contexts created with the same name share one in-memory database, which lets a test
    // play the part of a second device.
    private static AgiPulsDbContext CreateDb(string name, params IInterceptor[] interceptors) =>
        new(new DbContextOptionsBuilder<AgiPulsDbContext>()
            .UseInMemoryDatabase(name)
            .AddInterceptors(interceptors)
            .Options);

    private static ResultsController CreateController(
        AgiPulsDbContext db, Guid organizerId, string role = "Secretary")
    {
        var controller = new ResultsController(db, TimeProvider.System);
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

    // Seeds a competition, a class (with its own RuleSet) and one entry with a Result.
    private record Seeded(Guid OrganizerId, Guid ClassId, Guid EntryId);

    private static async Task<Seeded> SeedAsync(
        AgiPulsDbContext db,
        ClassStatus status = ClassStatus.Started,
        bool refusalCounts = true,
        int? maxRefusalsBeforeDq = 3,
        bool withResult = true,
        bool allowNoTimeResults = false)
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
        var ruleSet = new RuleSet
        {
            Name = "Test rules",
            RefusalCounts = refusalCounts,
            MaxRefusalsBeforeDQ = maxRefusalsBeforeDq,
            AllowNoTimeResults = allowNoTimeResults,
        };
        var classEntity = new Class
        {
            CompetitionId = competition.Id,
            RuleSetId = ruleSet.Id,
            Type = ClassType.A,
            Level = ClassLevel.Blabar,
            SizeCategory = SizeCategory.M,
            Status = status,
            CourseLength = 120,
            ReferenceTime = 35.5m,
        };
        var handler = new Handler { Name = "Anna Andersson", Email = "anna@example.com" };
        var dog = new Dog
        {
            Name = "Rex", Breed = "Border Collie", DateOfBirth = new DateOnly(2022, 6, 5), HandlerId = handler.Id,
        };
        var entry = new Entry { DogId = dog.Id, ClassId = classEntity.Id, StartNumber = 1, RunningOrder = 1 };

        db.Competitions.Add(competition);
        db.RuleSets.Add(ruleSet);
        db.Classes.Add(classEntity);
        db.Handlers.Add(handler);
        db.Dogs.Add(dog);
        db.Entries.Add(entry);
        if (withResult)
        {
            db.Results.Add(new Result { EntryId = entry.Id });
        }

        await db.SaveChangesAsync();

        return new Seeded(organizerId, classEntity.Id, entry.Id);
    }

    private static async Task<string> RowVersionAsync(AgiPulsDbContext db, Guid entryId) =>
        Convert.ToBase64String((await db.Results.AsNoTracking().SingleAsync(r => r.EntryId == entryId)).RowVersion);

    // --- GetClassResults ---

    [Fact]
    public async Task GetClassResults_ReturnsClassInfoRuleSetFlagsAndEntriesInStartOrder()
    {
        using var db = CreateDb();
        var seeded = await SeedAsync(db, refusalCounts: false, maxRefusalsBeforeDq: null);

        var result = await CreateController(db, seeded.OrganizerId).GetClassResults(seeded.ClassId);

        var dto = Assert.IsType<ResultsController.ClassResultsDto>(result.Value);
        Assert.Equal(ClassStatus.Started, dto.ClassInfo.Status);
        Assert.Equal("Club Championship", dto.ClassInfo.CompetitionName);
        Assert.False(dto.ClassInfo.RefusalCounts);
        Assert.Null(dto.ClassInfo.MaxRefusalsBeforeDQ);
        var entry = Assert.Single(dto.Entries);
        Assert.Equal("Rex", entry.DogName);
        Assert.Equal("Anna Andersson", entry.HandlerName);
        Assert.NotNull(entry.Result);
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task GetClassResults_ReturnsWhetherTheRuleSetAllowsResultsWithoutTime(bool allowNoTimeResults)
    {
        using var db = CreateDb();
        var seeded = await SeedAsync(db, allowNoTimeResults: allowNoTimeResults);

        var result = await CreateController(db, seeded.OrganizerId).GetClassResults(seeded.ClassId);

        var dto = Assert.IsType<ResultsController.ClassResultsDto>(result.Value);
        Assert.Equal(allowNoTimeResults, dto.ClassInfo.AllowNoTimeResults);
    }

    [Fact]
    public async Task GetClassResults_ReturnsTheScoreCalculatedFromTheRuleSet()
    {
        using var db = CreateDb();
        var seeded = await SeedAsync(db);
        var ruleSet = await db.RuleSets.SingleAsync();
        ruleSet.TimeFaultsEnabled = true;
        ruleSet.RefusalPenaltyValue = 5;
        ruleSet.CourseFaultPenaltyValue = 5;
        var result = await db.Results.SingleAsync();
        result.Refusals = 1;
        result.CourseFaults = 2;
        result.TimeSeconds = 39.62m; // 4.12 over the reference time of 35.5
        result.IsCompleted = true;
        await db.SaveChangesAsync();

        var response = await CreateController(db, seeded.OrganizerId).GetClassResults(seeded.ClassId);

        var score = Assert.Single(response.Value!.Entries).Score;
        Assert.NotNull(score);
        Assert.Equal(15m, score.CourseFaultPoints);
        Assert.Equal(4.12m, score.TimeFaults);
        Assert.Equal(19.12m, score.TotalFaults);
        Assert.Equal(1, score.Placement);
        Assert.Equal(Scoring.ScoreState.Ranked, score.State);
    }

    [Fact]
    public async Task GetClassResults_BeforeStart_ReturnsEntriesWithoutResult()
    {
        using var db = CreateDb();
        var seeded = await SeedAsync(db, status: ClassStatus.StartListPublished, withResult: false);

        var result = await CreateController(db, seeded.OrganizerId).GetClassResults(seeded.ClassId);

        var dto = Assert.IsType<ResultsController.ClassResultsDto>(result.Value);
        Assert.Null(Assert.Single(dto.Entries).Result);
    }

    [Fact]
    public async Task GetClassResults_ForAnotherOrganizersClass_ReturnsNotFound()
    {
        using var db = CreateDb();
        var seeded = await SeedAsync(db);

        var result = await CreateController(db, Guid.NewGuid()).GetClassResults(seeded.ClassId);

        Assert.IsType<NotFoundResult>(result.Result);
    }

    // Marks the seeded entry (Rex) as not arrived and adds a second entry (Buster) that is present.
    private static async Task AddNotArrivedRexAndPresentBusterAsync(AgiPulsDbContext db, Seeded seeded)
    {
        (await db.Results.SingleAsync(r => r.EntryId == seeded.EntryId)).AttendanceStatus = AttendanceStatus.NotArrived;

        var handler = new Handler { Name = "Erik Eriksson", Email = "erik@example.com" };
        var dog = new Dog
        {
            Name = "Buster", Breed = "Shetland Sheepdog", DateOfBirth = new DateOnly(2021, 3, 2), HandlerId = handler.Id,
        };
        var entry = new Entry { DogId = dog.Id, ClassId = seeded.ClassId, StartNumber = 2, RunningOrder = 2 };

        db.Handlers.Add(handler);
        db.Dogs.Add(dog);
        db.Entries.Add(entry);
        db.Results.Add(new Result { EntryId = entry.Id });
        await db.SaveChangesAsync();
    }

    [Fact]
    public async Task GetClassResults_WhenClassIsFinished_OmitsNotArrivedEntries()
    {
        using var db = CreateDb();
        var seeded = await SeedAsync(db, status: ClassStatus.Finished);
        await AddNotArrivedRexAndPresentBusterAsync(db, seeded);

        var result = await CreateController(db, seeded.OrganizerId).GetClassResults(seeded.ClassId);

        var dto = Assert.IsType<ResultsController.ClassResultsDto>(result.Value);
        Assert.Equal("Buster", Assert.Single(dto.Entries).DogName);
    }

    [Fact]
    public async Task GetClassResults_WhenClassIsStarted_StillListsNotArrivedEntries()
    {
        using var db = CreateDb();
        var seeded = await SeedAsync(db, status: ClassStatus.Started);
        await AddNotArrivedRexAndPresentBusterAsync(db, seeded);

        var result = await CreateController(db, seeded.OrganizerId).GetClassResults(seeded.ClassId);

        var dto = Assert.IsType<ResultsController.ClassResultsDto>(result.Value);
        Assert.Equal(["Rex", "Buster"], dto.Entries.Select(e => e.DogName));
    }

    [Fact]
    public async Task GetClassResults_WhenClassIsFinished_KeepsNotArrivedRowsInDatabase()
    {
        using var db = CreateDb();
        var seeded = await SeedAsync(db, status: ClassStatus.Finished);
        await AddNotArrivedRexAndPresentBusterAsync(db, seeded);

        await CreateController(db, seeded.OrganizerId).GetClassResults(seeded.ClassId);

        Assert.Equal(2, await db.Entries.CountAsync(e => e.ClassId == seeded.ClassId));
        Assert.Equal(2, await db.Results.CountAsync());
        Assert.Equal(1, await db.Results.CountAsync(r => r.AttendanceStatus == AttendanceStatus.NotArrived));
    }

    [Fact]
    public async Task GetClassResults_WhenClassIsFinished_ListsNotArrivedEntriesForTheAdmin()
    {
        using var db = CreateDb();
        var seeded = await SeedAsync(db, status: ClassStatus.Finished);
        await AddNotArrivedRexAndPresentBusterAsync(db, seeded);

        var result = await CreateController(db, seeded.OrganizerId, "Admin").GetClassResults(seeded.ClassId);

        var dto = Assert.IsType<ResultsController.ClassResultsDto>(result.Value);
        Assert.Equal(["Rex", "Buster"], dto.Entries.Select(e => e.DogName));
    }

    // --- Counters (refusals and 5-fel / course faults) ---

    [Fact]
    public async Task AdjustRefusals_IncrementsAndDecrements()
    {
        using var db = CreateDb();
        var seeded = await SeedAsync(db);
        var controller = CreateController(db, seeded.OrganizerId);

        await controller.AdjustRefusals(seeded.EntryId, new ResultsController.DeltaRequest(1));
        var second = await controller.AdjustRefusals(seeded.EntryId, new ResultsController.DeltaRequest(1));
        Assert.Equal(2, second.Value!.Refusals);

        var third = await controller.AdjustRefusals(seeded.EntryId, new ResultsController.DeltaRequest(-1));
        Assert.Equal(1, third.Value!.Refusals);
        Assert.Equal(1, (await db.Results.SingleAsync()).Refusals);
    }

    [Fact]
    public async Task EditingAStruckEntrysResult_ReturnsConflictAndChangesNothing()
    {
        using var db = CreateDb();
        var seeded = await SeedAsync(db);
        (await db.Entries.SingleAsync()).IsStruck = true;
        await db.SaveChangesAsync();

        var response = await CreateController(db, seeded.OrganizerId)
            .AdjustRefusals(seeded.EntryId, new ResultsController.DeltaRequest(1));

        Assert.IsType<ConflictObjectResult>(response.Result);
        Assert.Equal(0, (await db.Results.SingleAsync()).Refusals);
    }

    [Fact]
    public async Task GetClassResults_MarksAStruckEntryAndGivesItNoScore()
    {
        using var db = CreateDb();
        var seeded = await SeedAsync(db);
        (await db.Entries.SingleAsync()).IsStruck = true;
        await db.SaveChangesAsync();

        var response = await CreateController(db, seeded.OrganizerId).GetClassResults(seeded.ClassId);

        var entry = Assert.Single(response.Value!.Entries);
        Assert.True(entry.IsStruck);
        Assert.Null(entry.Score);
    }

    [Fact]
    public async Task AdjustCourseFaults_IncrementsWithoutTouchingRefusals()
    {
        using var db = CreateDb();
        var seeded = await SeedAsync(db);

        var result = await CreateController(db, seeded.OrganizerId)
            .AdjustCourseFaults(seeded.EntryId, new ResultsController.DeltaRequest(1));

        Assert.Equal(1, result.Value!.CourseFaults);
        Assert.Equal(0, result.Value.Refusals);
    }

    [Fact]
    public async Task AdjustRefusals_BelowZero_ReturnsConflictAndLeavesCountUnchanged()
    {
        using var db = CreateDb();
        var seeded = await SeedAsync(db);

        var result = await CreateController(db, seeded.OrganizerId)
            .AdjustRefusals(seeded.EntryId, new ResultsController.DeltaRequest(-1));

        Assert.IsType<ConflictObjectResult>(result.Result);
        Assert.Equal(0, (await db.Results.SingleAsync()).Refusals);
    }

    [Theory]
    [InlineData(0)]
    [InlineData(2)]
    [InlineData(-5)]
    public async Task AdjustRefusals_WithDeltaOtherThanPlusMinusOne_ReturnsBadRequest(int delta)
    {
        using var db = CreateDb();
        var seeded = await SeedAsync(db);

        var result = await CreateController(db, seeded.OrganizerId)
            .AdjustRefusals(seeded.EntryId, new ResultsController.DeltaRequest(delta));

        Assert.IsType<BadRequestObjectResult>(result.Result);
    }

    // --- Auto-disqualification (RuleSet.MaxRefusalsBeforeDQ) ---

    private static async Task<ResultsController.ResultDto> TapRefusalsAsync(
        ResultsController controller, Guid entryId, int taps, int delta = 1)
    {
        ResultsController.ResultDto? last = null;
        for (var i = 0; i < taps; i++)
        {
            last = (await controller.AdjustRefusals(entryId, new ResultsController.DeltaRequest(delta))).Value;
        }

        return last!;
    }

    [Theory]
    [InlineData(3)]
    [InlineData(5)]
    public async Task AdjustRefusals_DisqualifiesExactlyWhenReachingTheRuleSetThreshold(int threshold)
    {
        using var db = CreateDb();
        var seeded = await SeedAsync(db, maxRefusalsBeforeDq: threshold);
        var controller = CreateController(db, seeded.OrganizerId);

        var below = await TapRefusalsAsync(controller, seeded.EntryId, threshold - 1);
        Assert.False(below.IsDisqualified);

        var atThreshold = await TapRefusalsAsync(controller, seeded.EntryId, 1);
        Assert.Equal(threshold, atThreshold.Refusals);
        Assert.True(atThreshold.IsDisqualified);
        Assert.True((await db.Results.AsNoTracking().SingleAsync()).IsDisqualified);
    }

    [Fact]
    public async Task AdjustRefusals_WithNoThreshold_NeverDisqualifies()
    {
        using var db = CreateDb();
        var seeded = await SeedAsync(db, maxRefusalsBeforeDq: null);
        var controller = CreateController(db, seeded.OrganizerId);

        var result = await TapRefusalsAsync(controller, seeded.EntryId, 10);

        Assert.Equal(10, result.Refusals);
        Assert.False(result.IsDisqualified);
    }

    [Fact]
    public async Task AdjustRefusals_DisqualifiesEvenWhenRefusalsDoNotCountAsFaults()
    {
        using var db = CreateDb();
        var seeded = await SeedAsync(db, refusalCounts: false, maxRefusalsBeforeDq: 3);
        var controller = CreateController(db, seeded.OrganizerId);

        var result = await TapRefusalsAsync(controller, seeded.EntryId, 3);

        Assert.True(result.IsDisqualified);
    }

    [Fact]
    public async Task AdjustRefusals_DroppingBackBelowTheThreshold_ClearsTheDisqualification()
    {
        using var db = CreateDb();
        var seeded = await SeedAsync(db, maxRefusalsBeforeDq: 3);
        var controller = CreateController(db, seeded.OrganizerId);
        await TapRefusalsAsync(controller, seeded.EntryId, 3);

        var undone = await TapRefusalsAsync(controller, seeded.EntryId, 1, delta: -1);

        Assert.Equal(2, undone.Refusals);
        Assert.False(undone.IsDisqualified);
    }

    [Fact]
    public async Task AdjustRefusals_BelowThreshold_LeavesAManualDisqualificationAlone()
    {
        using var db = CreateDb();
        var seeded = await SeedAsync(db, maxRefusalsBeforeDq: 3);
        var controller = CreateController(db, seeded.OrganizerId);
        await controller.SetDisqualified(seeded.EntryId,
            new ResultsController.SetDisqualifiedRequest(true, await RowVersionAsync(db, seeded.EntryId)));

        var result = await TapRefusalsAsync(controller, seeded.EntryId, 1);

        Assert.Equal(1, result.Refusals);
        Assert.True(result.IsDisqualified);
    }

    [Fact]
    public async Task AdjustRefusals_AboveThreshold_StaysDisqualifiedWhileStillAtOrOverIt()
    {
        using var db = CreateDb();
        var seeded = await SeedAsync(db, maxRefusalsBeforeDq: 3);
        var controller = CreateController(db, seeded.OrganizerId);
        await TapRefusalsAsync(controller, seeded.EntryId, 4);

        var result = await TapRefusalsAsync(controller, seeded.EntryId, 1, delta: -1);

        Assert.Equal(3, result.Refusals);
        Assert.True(result.IsDisqualified);
    }

    [Fact]
    public async Task AdjustCourseFaults_NeverDisqualifies()
    {
        using var db = CreateDb();
        var seeded = await SeedAsync(db, maxRefusalsBeforeDq: 3);
        var controller = CreateController(db, seeded.OrganizerId);

        ResultsController.ResultDto? result = null;
        for (var i = 0; i < 5; i++)
        {
            result = (await controller.AdjustCourseFaults(seeded.EntryId, new ResultsController.DeltaRequest(1))).Value;
        }

        Assert.Equal(5, result!.CourseFaults);
        Assert.False(result.IsDisqualified);
    }

    [Fact]
    public async Task AdjustRefusals_WhenAnotherDeviceTapsAtTheSameTime_StillDisqualifiesAtTheThreshold()
    {
        var name = Guid.NewGuid().ToString();
        using var seedDb = CreateDb(name);
        var seeded = await SeedAsync(seedDb, maxRefusalsBeforeDq: 3);
        await TapRefusalsAsync(CreateController(seedDb, seeded.OrganizerId), seeded.EntryId, 1);

        // Two devices both tap "+" from 1 refusal: the retried request must see 3, not 2.
        using var otherDb = CreateDb(name);
        var otherDevice = new BeforeFirstSaveInterceptor(async () =>
            await CreateController(otherDb, seeded.OrganizerId)
                .AdjustRefusals(seeded.EntryId, new ResultsController.DeltaRequest(1)));

        using var db = CreateDb(name, otherDevice);
        var result = await CreateController(db, seeded.OrganizerId)
            .AdjustRefusals(seeded.EntryId, new ResultsController.DeltaRequest(1));

        Assert.Equal(3, result.Value!.Refusals);
        Assert.True(result.Value.IsDisqualified);
    }

    // --- Disqualified / time / attendance ---

    [Fact]
    public async Task SetDisqualified_SetsAndUnsets()
    {
        using var db = CreateDb();
        var seeded = await SeedAsync(db);
        var controller = CreateController(db, seeded.OrganizerId);

        var set = await controller.SetDisqualified(seeded.EntryId,
            new ResultsController.SetDisqualifiedRequest(true, await RowVersionAsync(db, seeded.EntryId)));
        Assert.True(set.Value!.IsDisqualified);

        var unset = await controller.SetDisqualified(seeded.EntryId,
            new ResultsController.SetDisqualifiedRequest(false, set.Value.RowVersion));
        Assert.False(unset.Value!.IsDisqualified);
    }

    [Theory]
    [InlineData(3)]
    [InlineData(4)]
    public async Task SetDisqualified_RemovingItAtTheRefusalLimit_ReturnsConflictAndKeepsIt(int refusals)
    {
        using var db = CreateDb();
        var seeded = await SeedAsync(db, maxRefusalsBeforeDq: 3);
        var controller = CreateController(db, seeded.OrganizerId);
        await TapRefusalsAsync(controller, seeded.EntryId, refusals);

        var result = await controller.SetDisqualified(seeded.EntryId,
            new ResultsController.SetDisqualifiedRequest(false, await RowVersionAsync(db, seeded.EntryId)));

        Assert.IsType<ConflictObjectResult>(result.Result);
        Assert.True((await db.Results.AsNoTracking().SingleAsync()).IsDisqualified);
    }

    [Theory]
    [InlineData(3, 2)]
    [InlineData(null, 5)]
    public async Task SetDisqualified_CanBeRemovedWhenTheRefusalsDoNotCauseIt(int? limit, int refusals)
    {
        using var db = CreateDb();
        var seeded = await SeedAsync(db, maxRefusalsBeforeDq: limit);
        var controller = CreateController(db, seeded.OrganizerId);
        await TapRefusalsAsync(controller, seeded.EntryId, refusals);
        var set = await controller.SetDisqualified(seeded.EntryId,
            new ResultsController.SetDisqualifiedRequest(true, await RowVersionAsync(db, seeded.EntryId)));

        var unset = await controller.SetDisqualified(seeded.EntryId,
            new ResultsController.SetDisqualifiedRequest(false, set.Value!.RowVersion));

        Assert.False(unset.Value!.IsDisqualified);
    }

    [Fact]
    public async Task SetTime_StoresTimeAndNullClearsIt()
    {
        using var db = CreateDb();
        var seeded = await SeedAsync(db);
        var controller = CreateController(db, seeded.OrganizerId);

        var set = await controller.SetTime(seeded.EntryId,
            new ResultsController.SetTimeRequest(32.45m, await RowVersionAsync(db, seeded.EntryId)));
        Assert.Equal(32.45m, set.Value!.TimeSeconds);

        var cleared = await controller.SetTime(seeded.EntryId,
            new ResultsController.SetTimeRequest(null, set.Value.RowVersion));
        Assert.Null(cleared.Value!.TimeSeconds);
    }

    [Fact]
    public async Task SetTime_AtTheMaximum_IsSaved()
    {
        using var db = CreateDb();
        var seeded = await SeedAsync(db);

        var result = await CreateController(db, seeded.OrganizerId).SetTime(seeded.EntryId,
            new ResultsController.SetTimeRequest(999.99m, await RowVersionAsync(db, seeded.EntryId)));

        Assert.Equal(999.99m, result.Value!.TimeSeconds);
    }

    [Theory]
    [InlineData(0)]
    [InlineData(-1.5)]
    [InlineData(1000)]
    [InlineData(32.456)]
    public async Task SetTime_WithInvalidValue_ReturnsBadRequest(double seconds)
    {
        using var db = CreateDb();
        var seeded = await SeedAsync(db);

        var result = await CreateController(db, seeded.OrganizerId).SetTime(seeded.EntryId,
            new ResultsController.SetTimeRequest((decimal)seconds, await RowVersionAsync(db, seeded.EntryId)));

        Assert.IsType<BadRequestObjectResult>(result.Result);
        Assert.Null((await db.Results.SingleAsync()).TimeSeconds);
    }

    [Fact]
    public async Task SetTime_MarksTheRunCompletedAndClearingItReopensTheRun()
    {
        using var db = CreateDb();
        var seeded = await SeedAsync(db);
        var controller = CreateController(db, seeded.OrganizerId);

        var set = await controller.SetTime(seeded.EntryId,
            new ResultsController.SetTimeRequest(32.45m, await RowVersionAsync(db, seeded.EntryId)));
        Assert.True(set.Value!.IsCompleted);

        var cleared = await controller.SetTime(seeded.EntryId,
            new ResultsController.SetTimeRequest(null, set.Value.RowVersion));
        Assert.False(cleared.Value!.IsCompleted);
    }

    [Fact]
    public async Task SetTime_WhenTheRuleSetTakesNoTime_DoesNotChangeCompleted()
    {
        using var db = CreateDb();
        var seeded = await SeedAsync(db, allowNoTimeResults: true);
        var controller = CreateController(db, seeded.OrganizerId);

        var set = await controller.SetTime(seeded.EntryId,
            new ResultsController.SetTimeRequest(32.45m, await RowVersionAsync(db, seeded.EntryId)));
        Assert.False(set.Value!.IsCompleted);

        var completed = await controller.SetCompleted(seeded.EntryId,
            new ResultsController.SetCompletedRequest(true, set.Value.RowVersion));
        var cleared = await controller.SetTime(seeded.EntryId,
            new ResultsController.SetTimeRequest(null, completed.Value!.RowVersion));
        Assert.True(cleared.Value!.IsCompleted);
    }

    [Fact]
    public async Task SetCompleted_SetsAndUnsets()
    {
        using var db = CreateDb();
        var seeded = await SeedAsync(db, allowNoTimeResults: true);
        var controller = CreateController(db, seeded.OrganizerId);

        var set = await controller.SetCompleted(seeded.EntryId,
            new ResultsController.SetCompletedRequest(true, await RowVersionAsync(db, seeded.EntryId)));
        Assert.True(set.Value!.IsCompleted);

        var unset = await controller.SetCompleted(seeded.EntryId,
            new ResultsController.SetCompletedRequest(false, set.Value.RowVersion));
        Assert.False(unset.Value!.IsCompleted);
    }

    [Fact]
    public async Task SetCompleted_WhenTheRuleSetRequiresATime_ReturnsBadRequestAndLeavesResultUnchanged()
    {
        using var db = CreateDb();
        var seeded = await SeedAsync(db, allowNoTimeResults: false);

        var result = await CreateController(db, seeded.OrganizerId).SetCompleted(seeded.EntryId,
            new ResultsController.SetCompletedRequest(true, await RowVersionAsync(db, seeded.EntryId)));

        Assert.IsType<BadRequestObjectResult>(result.Result);
        Assert.False((await db.Results.SingleAsync()).IsCompleted);
    }

    [Fact]
    public async Task SetCompleted_WithStaleRowVersion_ReturnsConflictAndLeavesResultUnchanged()
    {
        using var db = CreateDb();
        var seeded = await SeedAsync(db, allowNoTimeResults: true);
        var controller = CreateController(db, seeded.OrganizerId);
        var staleVersion = await RowVersionAsync(db, seeded.EntryId);
        await controller.AdjustCourseFaults(seeded.EntryId, new ResultsController.DeltaRequest(1));

        var result = await controller.SetCompleted(seeded.EntryId,
            new ResultsController.SetCompletedRequest(true, staleVersion));

        Assert.IsType<ConflictObjectResult>(result.Result);
        Assert.False((await db.Results.SingleAsync()).IsCompleted);
    }

    [Fact]
    public async Task SetCompleted_WhenClassIsFinished_ReturnsConflict()
    {
        using var db = CreateDb();
        var seeded = await SeedAsync(db, status: ClassStatus.Finished);

        var result = await CreateController(db, seeded.OrganizerId).SetCompleted(seeded.EntryId,
            new ResultsController.SetCompletedRequest(true, await RowVersionAsync(db, seeded.EntryId)));

        Assert.IsType<ConflictObjectResult>(result.Result);
        Assert.False((await db.Results.SingleAsync()).IsCompleted);
    }

    [Fact]
    public async Task SetAttendance_MarksNotArrivedAndBack()
    {
        using var db = CreateDb();
        var seeded = await SeedAsync(db);
        var controller = CreateController(db, seeded.OrganizerId);

        var notArrived = await controller.SetAttendance(seeded.EntryId,
            new ResultsController.SetAttendanceRequest(
                AttendanceStatus.NotArrived, await RowVersionAsync(db, seeded.EntryId)));
        Assert.Equal(AttendanceStatus.NotArrived, notArrived.Value!.AttendanceStatus);

        var present = await controller.SetAttendance(seeded.EntryId,
            new ResultsController.SetAttendanceRequest(AttendanceStatus.Present, notArrived.Value.RowVersion));
        Assert.Equal(AttendanceStatus.Present, present.Value!.AttendanceStatus);
    }

    [Fact]
    public async Task SetAttendance_WithUndefinedValue_ReturnsBadRequest()
    {
        using var db = CreateDb();
        var seeded = await SeedAsync(db);

        var result = await CreateController(db, seeded.OrganizerId).SetAttendance(seeded.EntryId,
            new ResultsController.SetAttendanceRequest(
                (AttendanceStatus)99, await RowVersionAsync(db, seeded.EntryId)));

        Assert.IsType<BadRequestObjectResult>(result.Result);
    }

    private static async Task SetResultAsync(AgiPulsDbContext db, Action<Result> change)
    {
        change(await db.Results.SingleAsync());
        await db.SaveChangesAsync();
    }

    [Theory]
    [InlineData(true, false)]
    [InlineData(false, true)]
    public async Task SetAttendance_NotArrivedOnARunWithAResult_ReturnsConflict(bool completed, bool disqualified)
    {
        using var db = CreateDb();
        var seeded = await SeedAsync(db);
        await SetResultAsync(db, r =>
        {
            r.IsCompleted = completed;
            r.IsDisqualified = disqualified;
        });

        var result = await CreateController(db, seeded.OrganizerId).SetAttendance(seeded.EntryId,
            new ResultsController.SetAttendanceRequest(
                AttendanceStatus.NotArrived, await RowVersionAsync(db, seeded.EntryId)));

        Assert.IsType<ConflictObjectResult>(result.Result);
        Assert.Equal(AttendanceStatus.Present, (await db.Results.AsNoTracking().SingleAsync()).AttendanceStatus);
    }

    [Theory]
    [InlineData("time")]
    [InlineData("completed")]
    [InlineData("disqualified")]
    [InlineData("refusals")]
    [InlineData("courseFaults")]
    public async Task AddingToTheResultOfADogThatHasNotArrived_ReturnsConflictAndChangesNothing(string action)
    {
        using var db = CreateDb();
        var seeded = await SeedAsync(db, allowNoTimeResults: action == "completed");
        await SetResultAsync(db, r => r.AttendanceStatus = AttendanceStatus.NotArrived);
        var controller = CreateController(db, seeded.OrganizerId);
        var rowVersion = await RowVersionAsync(db, seeded.EntryId);

        var response = action switch
        {
            "time" => (await controller.SetTime(seeded.EntryId, new(32.5m, rowVersion))).Result,
            "completed" => (await controller.SetCompleted(seeded.EntryId, new(true, rowVersion))).Result,
            "disqualified" => (await controller.SetDisqualified(seeded.EntryId, new(true, rowVersion))).Result,
            "refusals" => (await controller.AdjustRefusals(seeded.EntryId, new(1))).Result,
            _ => (await controller.AdjustCourseFaults(seeded.EntryId, new(1))).Result,
        };

        Assert.IsType<ConflictObjectResult>(response);
        Assert.Equal(rowVersion, await RowVersionAsync(db, seeded.EntryId));
    }

    // Rows saved before the check above can have both, and have to be fixable.
    [Fact]
    public async Task UndoingOnTheResultOfADogThatHasNotArrived_IsStillAllowed()
    {
        using var db = CreateDb();
        var seeded = await SeedAsync(db);
        await SetResultAsync(db, r =>
        {
            r.AttendanceStatus = AttendanceStatus.NotArrived;
            r.TimeSeconds = 32.5m;
            r.IsCompleted = true;
            r.IsDisqualified = true;
            r.CourseFaults = 1;
        });
        var controller = CreateController(db, seeded.OrganizerId);

        await controller.AdjustCourseFaults(seeded.EntryId, new(-1));
        await controller.SetDisqualified(seeded.EntryId,
            new(false, await RowVersionAsync(db, seeded.EntryId)));
        await controller.SetTime(seeded.EntryId, new(null, await RowVersionAsync(db, seeded.EntryId)));

        var saved = await db.Results.AsNoTracking().SingleAsync();
        Assert.Equal(0, saved.CourseFaults);
        Assert.False(saved.IsDisqualified);
        Assert.Null(saved.TimeSeconds);
        Assert.False(saved.IsCompleted);
    }

    // --- RowVersion ---

    [Fact]
    public async Task Setters_WithStaleRowVersion_ReturnConflictAndLeaveResultUnchanged()
    {
        using var db = CreateDb();
        var seeded = await SeedAsync(db);
        var controller = CreateController(db, seeded.OrganizerId);
        var staleVersion = await RowVersionAsync(db, seeded.EntryId);

        // Another tab changes the result first, which regenerates RowVersion.
        await controller.AdjustCourseFaults(seeded.EntryId, new ResultsController.DeltaRequest(1));

        var result = await controller.SetDisqualified(seeded.EntryId,
            new ResultsController.SetDisqualifiedRequest(true, staleVersion));

        Assert.IsType<ConflictObjectResult>(result.Result);
        Assert.False((await db.Results.SingleAsync()).IsDisqualified);
    }

    [Fact]
    public async Task Counters_WhenAnotherRequestSavesFirst_RetryAndBothTapsCount()
    {
        var name = Guid.NewGuid().ToString();
        using var seedDb = CreateDb(name);
        var seeded = await SeedAsync(seedDb);

        // A second device taps "+" after our request has loaded the result but before it saves.
        using var otherDb = CreateDb(name);
        var otherDevice = new BeforeFirstSaveInterceptor(async () =>
            await CreateController(otherDb, seeded.OrganizerId)
                .AdjustRefusals(seeded.EntryId, new ResultsController.DeltaRequest(1)));

        using var db = CreateDb(name, otherDevice);
        var result = await CreateController(db, seeded.OrganizerId)
            .AdjustRefusals(seeded.EntryId, new ResultsController.DeltaRequest(1));

        Assert.Equal(2, result.Value!.Refusals);
        Assert.Equal(2, (await seedDb.Results.AsNoTracking().SingleAsync()).Refusals);
    }

    [Fact]
    public async Task Actions_WhenClassIsFinishedBetweenLoadAndSave_ReturnConflictAndSaveNothing()
    {
        var name = Guid.NewGuid().ToString();
        using var seedDb = CreateDb(name);
        var seeded = await SeedAsync(seedDb);

        using var otherDb = CreateDb(name);
        var finishClass = new BeforeFirstSaveInterceptor(async () =>
        {
            (await otherDb.Classes.SingleAsync()).Status = ClassStatus.Finished;
            await otherDb.SaveChangesAsync();
        });

        using var db = CreateDb(name, finishClass);
        var result = await CreateController(db, seeded.OrganizerId)
            .AdjustRefusals(seeded.EntryId, new ResultsController.DeltaRequest(1));

        Assert.IsType<ConflictObjectResult>(result.Result);
        Assert.Equal(0, (await seedDb.Results.AsNoTracking().SingleAsync()).Refusals);
    }

    [Fact]
    public async Task Setters_WhenClassIsFinishedBetweenLoadAndSave_ReturnConflictAndSaveNothing()
    {
        var name = Guid.NewGuid().ToString();
        using var seedDb = CreateDb(name);
        var seeded = await SeedAsync(seedDb);
        var rowVersion = await RowVersionAsync(seedDb, seeded.EntryId);

        using var otherDb = CreateDb(name);
        var finishClass = new BeforeFirstSaveInterceptor(async () =>
        {
            (await otherDb.Classes.SingleAsync()).Status = ClassStatus.Finished;
            await otherDb.SaveChangesAsync();
        });

        using var db = CreateDb(name, finishClass);
        var result = await CreateController(db, seeded.OrganizerId)
            .SetDisqualified(seeded.EntryId, new ResultsController.SetDisqualifiedRequest(true, rowVersion));

        Assert.IsType<ConflictObjectResult>(result.Result);
        Assert.False((await seedDb.Results.AsNoTracking().SingleAsync()).IsDisqualified);
    }

    [Fact]
    public async Task Setters_WithMalformedRowVersion_ReturnBadRequest()
    {
        using var db = CreateDb();
        var seeded = await SeedAsync(db);

        var result = await CreateController(db, seeded.OrganizerId).SetDisqualified(seeded.EntryId,
            new ResultsController.SetDisqualifiedRequest(true, "not base64!"));

        Assert.IsType<BadRequestObjectResult>(result.Result);
    }

    // --- Guards shared by every action ---

    [Theory]
    [InlineData("Secretary", ClassStatus.Draft, false)]
    [InlineData("Secretary", ClassStatus.StartListPublished, false)]
    [InlineData("Secretary", ClassStatus.Started, true)]
    [InlineData("Secretary", ClassStatus.Finished, false)]
    [InlineData("Admin", ClassStatus.Draft, false)]
    [InlineData("Admin", ClassStatus.StartListPublished, false)]
    [InlineData("Admin", ClassStatus.Started, false)]
    [InlineData("Admin", ClassStatus.Finished, true)]
    public async Task Actions_AreAllowedByRoleAndClassStatus(string role, ClassStatus status, bool allowed)
    {
        using var db = CreateDb();
        var seeded = await SeedAsync(db, status: status);
        var controller = CreateController(db, seeded.OrganizerId, role);

        var result = await controller.AdjustRefusals(seeded.EntryId, new ResultsController.DeltaRequest(1));

        if (!allowed)
        {
            Assert.IsType<ConflictObjectResult>(result.Result);
        }

        Assert.Equal(allowed ? 1 : 0, (await db.Results.AsNoTracking().SingleAsync()).Refusals);
        Assert.Equal(status, (await db.Classes.AsNoTracking().SingleAsync()).Status);
    }

    [Fact]
    public async Task Actions_ByTheAdmin_AreNotStoppedByASecretarysClassLock()
    {
        using var db = CreateDb();
        var seeded = await SeedAsync(db, status: ClassStatus.Finished);
        db.ClassLocks.Add(new ClassLock
        {
            ClassId = seeded.ClassId,
            SecretaryId = Guid.NewGuid(),
            DeviceId = Guid.NewGuid(),
            ExpiresAt = DateTimeOffset.UtcNow.AddMinutes(1),
        });
        await db.SaveChangesAsync();

        var result = await CreateController(db, seeded.OrganizerId, "Admin")
            .AdjustRefusals(seeded.EntryId, new ResultsController.DeltaRequest(1));

        Assert.Equal(1, result.Value!.Refusals);
    }

    [Fact]
    public void Results_AreOpenToBothRoles()
    {
        var attribute = Assert.Single(
            typeof(ResultsController).GetCustomAttributes(typeof(AuthorizeAttribute), inherit: true));

        Assert.Equal("Admin,Secretary", ((AuthorizeAttribute)attribute).Roles);
    }

    [Fact]
    public async Task Actions_ForAnotherOrganizersEntry_ReturnNotFound()
    {
        using var db = CreateDb();
        var seeded = await SeedAsync(db);

        var result = await CreateController(db, Guid.NewGuid())
            .AdjustRefusals(seeded.EntryId, new ResultsController.DeltaRequest(1));

        Assert.IsType<NotFoundResult>(result.Result);
        Assert.Equal(0, (await db.Results.SingleAsync()).Refusals);
    }

    [Fact]
    public async Task Actions_ForUnknownEntry_ReturnNotFound()
    {
        using var db = CreateDb();
        var seeded = await SeedAsync(db);

        var result = await CreateController(db, seeded.OrganizerId)
            .AdjustRefusals(Guid.NewGuid(), new ResultsController.DeltaRequest(1));

        Assert.IsType<NotFoundResult>(result.Result);
    }

    // --- Reference time warning ---

    private static async Task<Seeded> SeedTimedAsync(AgiPulsDbContext db)
    {
        var seeded = await SeedAsync(db);
        (await db.RuleSets.SingleAsync()).TimeFaultsEnabled = true;
        await db.SaveChangesAsync();
        return seeded;
    }

    private static async Task AddRunsAsync(AgiPulsDbContext db, Seeded seeded, int count, Action<Result>? change = null)
    {
        for (var i = 0; i < count; i++)
        {
            var handler = new Handler { Name = "Erik Eriksson", Email = "erik@example.com" };
            var dog = new Dog
            {
                Name = $"Dog {i}", Breed = "Collie", DateOfBirth = new DateOnly(2021, 3, 2), HandlerId = handler.Id,
            };
            var entry = new Entry { DogId = dog.Id, ClassId = seeded.ClassId };
            var run = new Result { EntryId = entry.Id, TimeSeconds = 30m, IsCompleted = true };
            change?.Invoke(run);
            db.AddRange(handler, dog, entry, run);
        }

        await db.SaveChangesAsync();
    }

    private static async Task<bool> ReferenceTimeDueAsync(AgiPulsDbContext db, Seeded seeded) =>
        (await CreateController(db, seeded.OrganizerId).GetClassResults(seeded.ClassId))
            .Value!.ClassInfo.ReferenceTimeDue;

    [Theory]
    [InlineData(4, false)]
    [InlineData(5, true)]
    public async Task GetClassResults_ReferenceTimeIsDueAtFiveRankedRuns(int runs, bool due)
    {
        using var db = CreateDb();
        var seeded = await SeedTimedAsync(db);
        await AddRunsAsync(db, seeded, runs);

        Assert.Equal(due, await ReferenceTimeDueAsync(db, seeded));
    }

    [Fact]
    public async Task GetClassResults_UnrankedRunsDoNotMakeTheReferenceTimeDue()
    {
        using var db = CreateDb();
        var seeded = await SeedTimedAsync(db);
        await AddRunsAsync(db, seeded, 4);
        await AddRunsAsync(db, seeded, 1, r => r.IsDisqualified = true);
        await AddRunsAsync(db, seeded, 1, r => r.AttendanceStatus = AttendanceStatus.NotArrived);
        await AddRunsAsync(db, seeded, 1, r => r.IsCompleted = false);

        Assert.False(await ReferenceTimeDueAsync(db, seeded));
    }

    [Theory]
    [InlineData(true, false)]
    [InlineData(false, true)]
    public async Task GetClassResults_ReferenceTimeIsNotDue_WhenConfirmedOrWithoutTimeFaults(
        bool confirmed, bool allowNoTimeResults)
    {
        using var db = CreateDb();
        var seeded = await SeedTimedAsync(db);
        (await db.Classes.SingleAsync()).ReferenceTimeConfirmed = confirmed;
        (await db.RuleSets.SingleAsync()).AllowNoTimeResults = allowNoTimeResults;
        await AddRunsAsync(db, seeded, 5);

        Assert.False(await ReferenceTimeDueAsync(db, seeded));
    }
}
