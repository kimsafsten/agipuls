using System.Reflection;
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

public class ClassLifecycleControllerTests
{
    private static AgiPulsDbContext CreateDb(string? dbName = null, params IInterceptor[] interceptors) =>
        new(new DbContextOptionsBuilder<AgiPulsDbContext>()
            .UseInMemoryDatabase(dbName ?? Guid.NewGuid().ToString())
            .AddInterceptors(interceptors)
            .Options);

    // Runs an action just before the first SaveChanges of the context it is attached to, i.e.
    // after the controller has loaded its data but before it writes.
    private sealed class BeforeFirstSaveInterceptor(Func<Task> action) : SaveChangesInterceptor
    {
        private bool _done;

        public override async ValueTask<InterceptionResult<int>> SavingChangesAsync(
            DbContextEventData eventData, InterceptionResult<int> result, CancellationToken cancellationToken = default)
        {
            if (!_done)
            {
                _done = true;
                await action();
            }

            return result;
        }
    }

    private static ClassLifecycleController CreateController(
        AgiPulsDbContext db, Guid organizerId, string role = "Secretary")
    {
        var controller = new ClassLifecycleController(db, TimeProvider.System);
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

    private static async Task<Guid> SeedCompetitionAsync(AgiPulsDbContext db, Guid organizerId)
    {
        var competition = new Competition
        {
            OrganizerId = organizerId,
            Name = "Club Championship",
            Location = "Malmö",
            Date = new DateOnly(2027, 5, 1),
            ContactEmail = "admin@example.com",
        };

        db.Competitions.Add(competition);
        await db.SaveChangesAsync();

        return competition.Id;
    }

    private static async Task<Guid> SeedClassAsync(
        AgiPulsDbContext db, Guid competitionId, ClassStatus status = ClassStatus.StartListPublished)
    {
        var ruleSet = new RuleSet { Name = "Clear round", AllowNoTimeResults = true };
        db.RuleSets.Add(ruleSet);

        var classEntity = new Class
        {
            CompetitionId = competitionId,
            Type = ClassType.A,
            Level = ClassLevel.Blabar,
            SizeCategory = SizeCategory.M,
            RuleSetId = ruleSet.Id,
            Status = status,
        };

        db.Classes.Add(classEntity);
        await db.SaveChangesAsync();

        return classEntity.Id;
    }

    private static async Task<Guid> SeedEntryAsync(AgiPulsDbContext db, Guid classId, string dogName, int startNumber = 1)
    {
        var handler = new Handler { Name = "Anna Andersson", Email = "anna@example.com" };
        var dog = new Dog { Name = dogName, Breed = "Border Collie", DateOfBirth = new DateOnly(2022, 6, 5), HandlerId = handler.Id };
        var entry = new Entry { DogId = dog.Id, ClassId = classId, StartNumber = startNumber, RunningOrder = startNumber };

        db.Handlers.Add(handler);
        db.Dogs.Add(dog);
        db.Entries.Add(entry);
        await db.SaveChangesAsync();

        return entry.Id;
    }

    [Fact]
    public async Task Start_SetsCourseLengthReferenceTimeAndStatus()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var competitionId = await SeedCompetitionAsync(db, organizerId);
        var classId = await SeedClassAsync(db, competitionId);

        var controller = CreateController(db, organizerId);
        var result = await controller.Start(classId, new ClassLifecycleController.StartClassRequest(120, 35.5m));

        var dto = Assert.IsType<ClassesController.ClassDto>(result.Value);
        Assert.Equal(ClassStatus.Started, dto.Status);
        Assert.Equal(120, dto.CourseLength);
        Assert.Equal(35.5m, dto.ReferenceTime);

        var classEntity = await db.Classes.SingleAsync(c => c.Id == classId);
        Assert.Equal(ClassStatus.Started, classEntity.Status);
        Assert.Equal(120, classEntity.CourseLength);
        Assert.Equal(35.5m, classEntity.ReferenceTime);
    }

    [Fact]
    public async Task Start_BulkCreatesResultsAsPresentForEveryEntry()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var competitionId = await SeedCompetitionAsync(db, organizerId);
        var classId = await SeedClassAsync(db, competitionId);
        var rexId = await SeedEntryAsync(db, classId, "Rex", startNumber: 1);
        var busterId = await SeedEntryAsync(db, classId, "Buster", startNumber: 2);

        var controller = CreateController(db, organizerId);
        await controller.Start(classId, new ClassLifecycleController.StartClassRequest(120, 35.5m));

        var results = await db.Results.ToListAsync();
        Assert.Equal(2, results.Count);
        Assert.All(results, r => Assert.Equal(AttendanceStatus.Present, r.AttendanceStatus));
        Assert.Contains(results, r => r.EntryId == rexId);
        Assert.Contains(results, r => r.EntryId == busterId);
    }

    [Fact]
    public async Task Start_WithNoEntries_StillTransitionsStatusAndCreatesNoResults()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var competitionId = await SeedCompetitionAsync(db, organizerId);
        var classId = await SeedClassAsync(db, competitionId);

        var controller = CreateController(db, organizerId);
        var result = await controller.Start(classId, new ClassLifecycleController.StartClassRequest(120, 35.5m));

        var dto = Assert.IsType<ClassesController.ClassDto>(result.Value);
        Assert.Equal(ClassStatus.Started, dto.Status);
        Assert.Empty(await db.Results.ToListAsync());
    }

    [Fact]
    public async Task Start_WhenClassStatusChangedConcurrently_SecondSaveThrowsConcurrencyException()
    {
        // Guards the race a class with no entries would otherwise hit: two concurrent Start
        // calls both pass the StartListPublished check before either writes, and with no
        // entries there is no Results-table unique-index collision to catch the second one.
        // Status is configured as a concurrency token specifically so the second save fails here.
        var dbName = Guid.NewGuid().ToString();
        var organizerId = Guid.NewGuid();

        Guid classId;
        using (var setupDb = CreateDb(dbName))
        {
            var competitionId = await SeedCompetitionAsync(setupDb, organizerId);
            classId = await SeedClassAsync(setupDb, competitionId);
        }

        using var db1 = CreateDb(dbName);
        using var db2 = CreateDb(dbName);

        var class1 = await db1.Classes.SingleAsync(c => c.Id == classId);
        var class2 = await db2.Classes.SingleAsync(c => c.Id == classId);

        class1.Status = ClassStatus.Started;
        await db1.SaveChangesAsync();

        class2.Status = ClassStatus.Started;
        await Assert.ThrowsAsync<DbUpdateConcurrencyException>(() => db2.SaveChangesAsync());
    }

    [Theory]
    [InlineData(ClassStatus.Draft)]
    [InlineData(ClassStatus.Started)]
    [InlineData(ClassStatus.Finished)]
    public async Task Start_WhenClassIsNotStartListPublished_ReturnsConflict(ClassStatus status)
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var competitionId = await SeedCompetitionAsync(db, organizerId);
        var classId = await SeedClassAsync(db, competitionId, status);
        await SeedEntryAsync(db, classId, "Rex");

        var controller = CreateController(db, organizerId);
        var result = await controller.Start(classId, new ClassLifecycleController.StartClassRequest(120, 35.5m));

        Assert.IsType<ConflictObjectResult>(result.Result);
        Assert.Equal(status, (await db.Classes.SingleAsync(c => c.Id == classId)).Status);
        Assert.Empty(await db.Results.ToListAsync());
    }

    [Theory]
    [InlineData(0, 35.5)]
    [InlineData(-10, 35.5)]
    [InlineData(120, 0)]
    [InlineData(120, -1)]
    [InlineData(120, 1000)]
    [InlineData(120, 35.555)]
    public async Task Start_WithInvalidCourseLengthOrReferenceTime_ReturnsBadRequest(int courseLength, decimal referenceTime)
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var competitionId = await SeedCompetitionAsync(db, organizerId);
        var classId = await SeedClassAsync(db, competitionId);

        var controller = CreateController(db, organizerId);
        var result = await controller.Start(classId, new ClassLifecycleController.StartClassRequest(courseLength, referenceTime));

        Assert.IsType<BadRequestObjectResult>(result.Result);
        Assert.Equal(ClassStatus.StartListPublished, (await db.Classes.SingleAsync(c => c.Id == classId)).Status);
        Assert.Empty(await db.Results.ToListAsync());
    }

    [Fact]
    public async Task Start_WhenOrganizerDoesNotOwnCompetition_ReturnsNotFound()
    {
        using var db = CreateDb();
        var competitionId = await SeedCompetitionAsync(db, Guid.NewGuid());
        var classId = await SeedClassAsync(db, competitionId);

        var controller = CreateController(db, Guid.NewGuid());
        var result = await controller.Start(classId, new ClassLifecycleController.StartClassRequest(120, 35.5m));

        Assert.IsType<NotFoundResult>(result.Result);
    }

    [Fact]
    public async Task Start_WhenClassDoesNotExist_ReturnsNotFound()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        await SeedCompetitionAsync(db, organizerId);

        var controller = CreateController(db, organizerId);
        var result = await controller.Start(Guid.NewGuid(), new ClassLifecycleController.StartClassRequest(120, 35.5m));

        Assert.IsType<NotFoundResult>(result.Result);
    }

    // --- Finish ---

    [Fact]
    public async Task Finish_SetsStatusToFinished()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var competitionId = await SeedCompetitionAsync(db, organizerId);
        var classId = await SeedClassAsync(db, competitionId, ClassStatus.Started);

        var controller = CreateController(db, organizerId);
        var result = await controller.Finish(classId);

        var dto = Assert.IsType<ClassesController.ClassDto>(result.Value);
        Assert.Equal(ClassStatus.Finished, dto.Status);
        Assert.Equal(ClassStatus.Finished, (await db.Classes.SingleAsync(c => c.Id == classId)).Status);
    }

    [Fact]
    public async Task Finish_LeavesEveryResultUntouchedIncludingNotArrived()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var competitionId = await SeedCompetitionAsync(db, organizerId);
        var classId = await SeedClassAsync(db, competitionId, ClassStatus.Started);
        var rexId = await SeedEntryAsync(db, classId, "Rex", startNumber: 1);
        var busterId = await SeedEntryAsync(db, classId, "Buster", startNumber: 2);
        db.Results.Add(new Result { EntryId = rexId, AttendanceStatus = AttendanceStatus.Present, CourseFaults = 2, TimeSeconds = 31.25m, IsCompleted = true });
        db.Results.Add(new Result { EntryId = busterId, AttendanceStatus = AttendanceStatus.NotArrived });
        await db.SaveChangesAsync();

        var controller = CreateController(db, organizerId);
        await controller.Finish(classId);

        var results = await db.Results.ToListAsync();
        Assert.Equal(2, results.Count);

        var rex = Assert.Single(results, r => r.EntryId == rexId);
        Assert.Equal(AttendanceStatus.Present, rex.AttendanceStatus);
        Assert.Equal(2, rex.CourseFaults);
        Assert.Equal(31.25m, rex.TimeSeconds);

        var buster = Assert.Single(results, r => r.EntryId == busterId);
        Assert.Equal(AttendanceStatus.NotArrived, buster.AttendanceStatus);
    }

    [Fact]
    public async Task Finish_WhenADogHasNoResult_ReturnsConflictAndLeavesTheClassStarted()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var competitionId = await SeedCompetitionAsync(db, organizerId);
        var classId = await SeedClassAsync(db, competitionId, ClassStatus.Started);
        var rexId = await SeedEntryAsync(db, classId, "Rex", startNumber: 1);
        var busterId = await SeedEntryAsync(db, classId, "Buster", startNumber: 2);
        var maxId = await SeedEntryAsync(db, classId, "Max", startNumber: 3);
        db.Results.Add(new Result { EntryId = rexId, IsCompleted = true });
        db.Results.Add(new Result { EntryId = busterId });
        db.Results.Add(new Result { EntryId = maxId, CourseFaults = 1 });
        await db.SaveChangesAsync();

        var result = await CreateController(db, organizerId).Finish(classId);

        var conflict = Assert.IsType<ConflictObjectResult>(result.Result);
        Assert.StartsWith("2 dogs have no result.", (string)conflict.Value!);
        Assert.Equal(ClassStatus.Started, (await db.Classes.SingleAsync(c => c.Id == classId)).Status);
    }

    [Fact]
    public async Task Finish_WhenOneDogHasNoResult_SaysSoInTheSingular()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var competitionId = await SeedCompetitionAsync(db, organizerId);
        var classId = await SeedClassAsync(db, competitionId, ClassStatus.Started);
        var rexId = await SeedEntryAsync(db, classId, "Rex");
        db.Results.Add(new Result { EntryId = rexId });
        await db.SaveChangesAsync();

        var result = await CreateController(db, organizerId).Finish(classId);

        var conflict = Assert.IsType<ConflictObjectResult>(result.Result);
        Assert.StartsWith("1 dog has no result.", (string)conflict.Value!);
    }

    [Fact]
    public async Task Finish_WhenEveryDogIsCompletedDisqualifiedNotArrivedOrStruck_Works()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var competitionId = await SeedCompetitionAsync(db, organizerId);
        var classId = await SeedClassAsync(db, competitionId, ClassStatus.Started);
        var completedId = await SeedEntryAsync(db, classId, "Completed", startNumber: 1);
        var disqualifiedId = await SeedEntryAsync(db, classId, "Disqualified", startNumber: 2);
        var notArrivedId = await SeedEntryAsync(db, classId, "NotArrived", startNumber: 3);
        var struckId = await SeedEntryAsync(db, classId, "Struck", startNumber: 4);
        db.Results.Add(new Result { EntryId = completedId, IsCompleted = true });
        db.Results.Add(new Result { EntryId = disqualifiedId, IsDisqualified = true });
        db.Results.Add(new Result { EntryId = notArrivedId, AttendanceStatus = AttendanceStatus.NotArrived });
        db.Results.Add(new Result { EntryId = struckId });
        (await db.Entries.SingleAsync(e => e.Id == struckId)).IsStruck = true;
        await db.SaveChangesAsync();

        var result = await CreateController(db, organizerId).Finish(classId);

        Assert.Equal(ClassStatus.Finished, Assert.IsType<ClassesController.ClassDto>(result.Value).Status);
    }

    // A class with no entries must be possible to close out: nothing is left to score (#278).
    [Fact]
    public async Task Finish_WithNoEntries_Works()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var competitionId = await SeedCompetitionAsync(db, organizerId);
        var classId = await SeedClassAsync(db, competitionId, ClassStatus.Started);

        var result = await CreateController(db, organizerId).Finish(classId);

        Assert.Equal(ClassStatus.Finished, Assert.IsType<ClassesController.ClassDto>(result.Value).Status);
        Assert.Equal(ClassStatus.Finished, (await db.Classes.SingleAsync(c => c.Id == classId)).Status);
    }

    // The reference time is confirmed in the same step as the finish, so a class with nothing to score
    // is held to the same rule: confirm it first, then finish.
    [Fact]
    public async Task Finish_WithNoEntriesAndATimedRuleSet_NeedsTheReferenceTimeConfirmedFirst()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var classId = await SeedTimedClassAsync(db, organizerId);
        var controller = CreateController(db, organizerId);

        var conflict = Assert.IsType<ConflictObjectResult>((await controller.Finish(classId)).Result);
        Assert.StartsWith("The reference time must be confirmed", (string)conflict.Value!);
        Assert.Equal(ClassStatus.Started, (await db.Classes.SingleAsync(c => c.Id == classId)).Status);

        await controller.ConfirmReferenceTime(classId, new(35.5m));
        var result = await controller.Finish(classId);

        Assert.Equal(ClassStatus.Finished, Assert.IsType<ClassesController.ClassDto>(result.Value).Status);
    }

    [Fact]
    public async Task AnEmptyClass_CanBeDrawnPublishedStartedAndFinished()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var competitionId = await SeedCompetitionAsync(db, organizerId);
        var classId = await SeedClassAsync(db, competitionId, ClassStatus.Draft);
        var startList = new StartListController(db)
        {
            ControllerContext = CreateController(db, organizerId, "Admin").ControllerContext,
        };
        var lifecycle = CreateController(db, organizerId);

        Assert.Empty(Assert.IsType<StartListController.StartListDto>((await startList.Generate(classId)).Value).Entries);
        Assert.Equal(
            ClassStatus.StartListPublished,
            Assert.IsType<StartListController.StartListDto>((await startList.Publish(classId)).Value).ClassInfo.Status);
        Assert.Equal(
            ClassStatus.Started,
            Assert.IsType<ClassesController.ClassDto>(
                (await lifecycle.Start(classId, new ClassLifecycleController.StartClassRequest(120, 35.5m))).Value).Status);
        Assert.Equal(
            ClassStatus.Finished, Assert.IsType<ClassesController.ClassDto>((await lifecycle.Finish(classId)).Value).Status);

        Assert.Empty(db.Entries);
        Assert.Empty(db.Results);
    }

    [Theory]
    [InlineData(ClassStatus.Draft)]
    [InlineData(ClassStatus.StartListPublished)]
    [InlineData(ClassStatus.Finished)]
    public async Task Finish_WhenClassIsNotStarted_ReturnsConflict(ClassStatus status)
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var competitionId = await SeedCompetitionAsync(db, organizerId);
        var classId = await SeedClassAsync(db, competitionId, status);

        var controller = CreateController(db, organizerId);
        var result = await controller.Finish(classId);

        Assert.IsType<ConflictObjectResult>(result.Result);
        Assert.Equal(status, (await db.Classes.SingleAsync(c => c.Id == classId)).Status);
    }

    [Fact]
    public async Task Finish_WhenClassIsFinishedBetweenLoadAndSave_ReturnsConflict()
    {
        var name = Guid.NewGuid().ToString();
        var organizerId = Guid.NewGuid();

        Guid classId;
        using (var setupDb = CreateDb(name))
        {
            var competitionId = await SeedCompetitionAsync(setupDb, organizerId);
            classId = await SeedClassAsync(setupDb, competitionId, ClassStatus.Started);
        }

        // A second device finishes the class after our controller has loaded it but before it saves.
        var finishElsewhere = new BeforeFirstSaveInterceptor(async () =>
        {
            using var otherDb = CreateDb(name);
            (await otherDb.Classes.SingleAsync()).Status = ClassStatus.Finished;
            await otherDb.SaveChangesAsync();
        });

        using var db = CreateDb(name, finishElsewhere);
        var result = await CreateController(db, organizerId).Finish(classId);

        Assert.IsType<ConflictObjectResult>(result.Result);
    }

    [Fact]
    public async Task Finish_WhenOrganizerDoesNotOwnCompetition_ReturnsNotFound()
    {
        using var db = CreateDb();
        var competitionId = await SeedCompetitionAsync(db, Guid.NewGuid());
        var classId = await SeedClassAsync(db, competitionId, ClassStatus.Started);

        var controller = CreateController(db, Guid.NewGuid());
        var result = await controller.Finish(classId);

        Assert.IsType<NotFoundResult>(result.Result);
        Assert.Equal(ClassStatus.Started, (await db.Classes.SingleAsync(c => c.Id == classId)).Status);
    }

    [Fact]
    public async Task Finish_WhenClassDoesNotExist_ReturnsNotFound()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        await SeedCompetitionAsync(db, organizerId);

        var controller = CreateController(db, organizerId);
        var result = await controller.Finish(Guid.NewGuid());

        Assert.IsType<NotFoundResult>(result.Result);
    }

    // --- Reference time ---

    private static async Task<Guid> SeedTimedClassAsync(
        AgiPulsDbContext db, Guid organizerId, ClassStatus status = ClassStatus.Started, bool confirmed = false)
    {
        var competitionId = await SeedCompetitionAsync(db, organizerId);
        var classId = await SeedClassAsync(db, competitionId, status);
        var classEntity = await db.Classes.SingleAsync(c => c.Id == classId);
        var ruleSet = await db.RuleSets.SingleAsync(r => r.Id == classEntity.RuleSetId);
        ruleSet.AllowNoTimeResults = false;
        ruleSet.TimeFaultsEnabled = true;
        classEntity.ReferenceTime = 35.5m;
        classEntity.ReferenceTimeConfirmed = confirmed;
        await db.SaveChangesAsync();
        return classId;
    }

    [Fact]
    public async Task SetReferenceTime_OnStartedClass_ChangesItWithoutConfirming()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var classId = await SeedTimedClassAsync(db, organizerId);

        var result = await CreateController(db, organizerId).SetReferenceTime(classId, new(40.25m));

        Assert.Equal(40.25m, result.Value!.ReferenceTime);
        var saved = await db.Classes.SingleAsync(c => c.Id == classId);
        Assert.Equal(40.25m, saved.ReferenceTime);
        Assert.False(saved.ReferenceTimeConfirmed);
    }

    [Theory]
    [InlineData(0)]
    [InlineData(-1)]
    [InlineData(1000)]
    [InlineData(35.555)]
    public async Task SetReferenceTime_WithInvalidValue_ReturnsBadRequest(decimal referenceTime)
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var classId = await SeedTimedClassAsync(db, organizerId);

        var result = await CreateController(db, organizerId).SetReferenceTime(classId, new(referenceTime));

        Assert.IsType<BadRequestObjectResult>(result.Result);
    }

    [Theory]
    [InlineData(ClassStatus.Draft)]
    [InlineData(ClassStatus.StartListPublished)]
    [InlineData(ClassStatus.Finished)]
    public async Task ReferenceTime_WhenClassIsNotStarted_ReturnsConflict(ClassStatus status)
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var classId = await SeedTimedClassAsync(db, organizerId, status);
        var controller = CreateController(db, organizerId);

        Assert.IsType<ConflictObjectResult>((await controller.SetReferenceTime(classId, new(40m))).Result);
        Assert.IsType<ConflictObjectResult>((await controller.ConfirmReferenceTime(classId, new(35.5m))).Result);
    }

    [Fact]
    public async Task SetReferenceTime_WhenConfirmed_ReturnsConflict()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var classId = await SeedTimedClassAsync(db, organizerId, confirmed: true);

        var result = await CreateController(db, organizerId).SetReferenceTime(classId, new(40m));

        Assert.IsType<ConflictObjectResult>(result.Result);
        Assert.Equal(35.5m, (await db.Classes.SingleAsync(c => c.Id == classId)).ReferenceTime);
    }

    [Theory]
    [InlineData(35.5, true)]
    [InlineData(36, false)]
    public async Task ConfirmReferenceTime_ConfirmsOnlyTheSavedValue(decimal seen, bool confirmed)
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var classId = await SeedTimedClassAsync(db, organizerId);

        await CreateController(db, organizerId).ConfirmReferenceTime(classId, new(seen));

        Assert.Equal(confirmed, (await db.Classes.SingleAsync(c => c.Id == classId)).ReferenceTimeConfirmed);
    }

    [Fact]
    public async Task ReferenceTime_ForAnotherOrganizersClass_ReturnsNotFound()
    {
        using var db = CreateDb();
        var classId = await SeedTimedClassAsync(db, Guid.NewGuid());
        var controller = CreateController(db, Guid.NewGuid());

        Assert.IsType<NotFoundResult>((await controller.SetReferenceTime(classId, new(40m))).Result);
        Assert.IsType<NotFoundResult>((await controller.ConfirmReferenceTime(classId, new(35.5m))).Result);
    }

    [Fact]
    public async Task ConfirmReferenceTime_WhenTimeIsChangedConcurrently_ReturnsConflict()
    {
        var dbName = Guid.NewGuid().ToString();
        var organizerId = Guid.NewGuid();
        Guid classId;
        using (var setupDb = CreateDb(dbName))
        {
            classId = await SeedTimedClassAsync(setupDb, organizerId);
        }

        using var db = CreateDb(dbName, new BeforeFirstSaveInterceptor(async () =>
        {
            using var other = CreateDb(dbName);
            (await other.Classes.SingleAsync(c => c.Id == classId)).ReferenceTime = 36m;
            await other.SaveChangesAsync();
        }));

        var result = await CreateController(db, organizerId).ConfirmReferenceTime(classId, new(35.5m));

        Assert.IsType<ConflictObjectResult>(result.Result);
        using var check = CreateDb(dbName);
        Assert.False((await check.Classes.SingleAsync(c => c.Id == classId)).ReferenceTimeConfirmed);
    }

    [Fact]
    public async Task SetReferenceTime_WhenTimeIsConfirmedConcurrently_ReturnsConflict()
    {
        var dbName = Guid.NewGuid().ToString();
        var organizerId = Guid.NewGuid();
        Guid classId;
        using (var setupDb = CreateDb(dbName))
        {
            classId = await SeedTimedClassAsync(setupDb, organizerId);
        }

        using var db = CreateDb(dbName, new BeforeFirstSaveInterceptor(async () =>
        {
            using var other = CreateDb(dbName);
            (await other.Classes.SingleAsync(c => c.Id == classId)).ReferenceTimeConfirmed = true;
            await other.SaveChangesAsync();
        }));

        var result = await CreateController(db, organizerId).SetReferenceTime(classId, new(40m));

        Assert.IsType<ConflictObjectResult>(result.Result);
        using var check = CreateDb(dbName);
        Assert.Equal(35.5m, (await check.Classes.SingleAsync(c => c.Id == classId)).ReferenceTime);
    }

    [Fact]
    public async Task SetReferenceTime_ByAdminOnFinishedClass_ChangesItAndKeepsItConfirmed()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var classId = await SeedTimedClassAsync(db, organizerId, ClassStatus.Finished, confirmed: true);

        var result = await CreateController(db, organizerId, "Admin").SetReferenceTime(classId, new(40.25m));

        Assert.Equal(40.25m, result.Value!.ReferenceTime);
        var saved = await db.Classes.AsNoTracking().SingleAsync(c => c.Id == classId);
        Assert.Equal(40.25m, saved.ReferenceTime);
        Assert.True(saved.ReferenceTimeConfirmed);
        Assert.Equal(ClassStatus.Finished, saved.Status);
    }

    [Fact]
    public async Task SetReferenceTime_ByAdmin_IsNotStoppedByASecretarysClassLock()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var classId = await SeedTimedClassAsync(db, organizerId, ClassStatus.Finished, confirmed: true);
        db.ClassLocks.Add(new ClassLock
        {
            ClassId = classId,
            SecretaryId = Guid.NewGuid(),
            DeviceId = Guid.NewGuid(),
            ExpiresAt = DateTimeOffset.UtcNow.AddMinutes(1),
        });
        await db.SaveChangesAsync();

        var result = await CreateController(db, organizerId, "Admin").SetReferenceTime(classId, new(40m));

        Assert.Equal(40m, result.Value!.ReferenceTime);
    }

    [Theory]
    [InlineData(ClassStatus.Draft)]
    [InlineData(ClassStatus.StartListPublished)]
    [InlineData(ClassStatus.Started)]
    public async Task SetReferenceTime_ByAdminOnUnfinishedClass_ReturnsConflict(ClassStatus status)
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var classId = await SeedTimedClassAsync(db, organizerId, status);

        var result = await CreateController(db, organizerId, "Admin").SetReferenceTime(classId, new(40m));

        Assert.IsType<ConflictObjectResult>(result.Result);
        Assert.Equal(35.5m, (await db.Classes.SingleAsync(c => c.Id == classId)).ReferenceTime);
    }

    [Fact]
    public async Task SetReferenceTime_ByAdminWhereTheRuleSetUsesNone_ReturnsConflict()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var competitionId = await SeedCompetitionAsync(db, organizerId);
        var classId = await SeedClassAsync(db, competitionId, ClassStatus.Finished);

        var result = await CreateController(db, organizerId, "Admin").SetReferenceTime(classId, new(40m));

        Assert.IsType<ConflictObjectResult>(result.Result);
        Assert.Null((await db.Classes.SingleAsync(c => c.Id == classId)).ReferenceTime);
    }

    // The controller is open to both roles, so an action without the attribute is open to the admin.
    // Every public method counts, so that a new action can't be forgotten.
    [Fact]
    public void EveryActionButSetReferenceTime_RequiresTheSecretaryRole()
    {
        var actions = typeof(ClassLifecycleController)
            .GetMethods(BindingFlags.Instance | BindingFlags.Public | BindingFlags.DeclaredOnly)
            .Where(m => m.Name != nameof(ClassLifecycleController.SetReferenceTime))
            .ToList();

        Assert.NotEmpty(actions);
        Assert.All(actions, action =>
            Assert.Equal("Secretary", action.GetCustomAttribute<AuthorizeAttribute>()?.Roles));
    }

    [Theory]
    [InlineData(true, ClassStatus.Finished)]
    [InlineData(false, ClassStatus.Started)]
    public async Task Finish_WithTimeFaults_RequiresAConfirmedReferenceTime(bool confirmed, ClassStatus expected)
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var classId = await SeedTimedClassAsync(db, organizerId, confirmed: confirmed);

        await CreateController(db, organizerId).Finish(classId);

        Assert.Equal(expected, (await db.Classes.SingleAsync(c => c.Id == classId)).Status);
    }

    [Fact]
    public async Task SetReferenceTime_RecalculatesTimeFaultsInSecretaryAndPublicResults()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var classId = await SeedTimedClassAsync(db, organizerId);
        var entryId = await SeedEntryAsync(db, classId, "Rex");
        db.Results.Add(new Result { EntryId = entryId, TimeSeconds = 39.5m, IsCompleted = true });
        await db.SaveChangesAsync();
        var lifecycle = CreateController(db, organizerId);

        await lifecycle.SetReferenceTime(classId, new(38m));

        var secretary = await new ResultsController(db, TimeProvider.System) { ControllerContext = lifecycle.ControllerContext }
            .GetClassResults(classId);
        var visitor = await new PublicController(db, TimeProvider.System).GetClassResults(classId);
        Assert.Equal(1.5m, Assert.Single(secretary.Value!.Entries).Score!.TimeFaults);
        Assert.Equal(1.5m, Assert.Single(visitor.Value!.Entries).TimeFaults);
    }
}
