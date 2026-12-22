using System.Security.Claims;
using AgiPuls.Api.Controllers;
using AgiPuls.Api.Data;
using AgiPuls.Api.Models;
using AgiPuls.Api.Ordering;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace AgiPuls.Api.Tests;

// Every change a secretary can make to a class is refused while another device holds its lock.
public class ClassLockGuardTests
{
    private static readonly Guid Tablet = Guid.NewGuid();
    private static readonly Guid Laptop = Guid.NewGuid();
    private static readonly DateTimeOffset Now = new(2027, 5, 1, 9, 0, 0, TimeSpan.Zero);

    public enum Change
    {
        Start,
        Finish,
        SetReferenceTime,
        ConfirmReferenceTime,
        Refusals,
        CourseFaults,
        Disqualified,
        Time,
        Completed,
        Attendance,
        Move,
    }

    public static TheoryData<Change> AllChanges => new(Enum.GetValues<Change>());

    private sealed class FixedClock : TimeProvider
    {
        public override DateTimeOffset GetUtcNow() => Now;
    }

    private static AgiPulsDbContext CreateDb(string name) =>
        new(new DbContextOptionsBuilder<AgiPulsDbContext>().UseInMemoryDatabase(name).Options);

    private record Seeded(Guid OrganizerId, Guid ClassId, Guid FirstEntryId, Guid SecondEntryId, string RowVersion);

    // A class in the status the change needs, with two entries. The laptop, signed in as "bo",
    // holds its lock unless `lockedUntil` is null.
    private static async Task<Seeded> SeedAsync(string dbName, Change change, DateTimeOffset? lockedUntil)
    {
        await using var db = CreateDb(dbName);
        var organizerId = Guid.NewGuid();
        var competition = new Competition
        {
            OrganizerId = organizerId,
            Name = "Club Championship",
            Location = "Malmö",
            Date = new DateOnly(2027, 5, 1),
            ContactEmail = "admin@example.com",
        };
        // Only a rule set that takes no time lets a run be marked completed.
        var ruleSet = new RuleSet
        {
            Name = "Test rules",
            AllowNoTimeResults = change == Change.Completed,
            TimeFaultsEnabled = change != Change.Completed,
            RefusalCounts = true,
            MaxRefusalsBeforeDQ = 3,
            RefusalPenaltyValue = 5,
            CourseFaultPenaltyValue = 5,
        };
        var started = change != Change.Start;
        var classEntity = new Class
        {
            CompetitionId = competition.Id,
            RuleSetId = ruleSet.Id,
            Type = ClassType.A,
            Level = ClassLevel.Blabar,
            SizeCategory = SizeCategory.M,
            Status = started ? ClassStatus.Started : ClassStatus.StartListPublished,
            CourseLength = started ? 120 : null,
            ReferenceTime = started ? 35.5m : null,
            ReferenceTimeConfirmed = change == Change.Finish,
        };
        var secretary = new Secretary { OrganizerId = organizerId, Username = "bo", PasswordHash = "" };
        var handler = new Handler { Name = "Anna Andersson", Email = "anna@example.com" };
        db.AddRange(competition, ruleSet, classEntity, secretary, handler);

        var entries = new List<Entry>();
        var results = new List<Result>();
        foreach (var (name, position) in new[] { ("Buster", 1), ("Rex", 2) })
        {
            var dog = new Dog
            {
                Name = name, Breed = "Border Collie", DateOfBirth = new DateOnly(2022, 6, 5), HandlerId = handler.Id,
            };
            var entry = new Entry { DogId = dog.Id, ClassId = classEntity.Id, StartNumber = position, RunningOrder = position };
            db.AddRange(dog, entry);
            entries.Add(entry);
            if (started)
            {
                // Finishing needs every dog settled.
                var result = new Result { EntryId = entry.Id, IsCompleted = change == Change.Finish };
                db.Results.Add(result);
                results.Add(result);
            }
        }

        if (lockedUntil is { } expiresAt)
        {
            db.ClassLocks.Add(new ClassLock
            {
                ClassId = classEntity.Id, SecretaryId = secretary.Id, DeviceId = Laptop, ExpiresAt = expiresAt,
            });
        }

        await db.SaveChangesAsync();

        var rowVersion = results.Count > 0 ? Convert.ToBase64String(results[0].RowVersion) : "";
        return new Seeded(organizerId, classEntity.Id, entries[0].Id, entries[1].Id, rowVersion);
    }

    private static T WithDevice<T>(T controller, Guid organizerId, string? deviceHeader) where T : ControllerBase
    {
        var user = new ClaimsPrincipal(new ClaimsIdentity(
        [
            new Claim(ClaimTypes.Role, "Secretary"),
            new Claim("OrganizerId", organizerId.ToString()),
        ]));
        var context = new DefaultHttpContext { User = user };
        if (deviceHeader is not null)
        {
            context.Request.Headers["X-Device-Id"] = deviceHeader;
        }

        controller.ControllerContext = new ControllerContext { HttpContext = context };
        return controller;
    }

    // Performs the change as the given device. Null when it went through, otherwise the error.
    private static async Task<ActionResult?> PerformAsync(string dbName, Seeded s, Change change, string? deviceHeader)
    {
        await using var db = CreateDb(dbName);
        var clock = new FixedClock();
        var lifecycle = WithDevice(new ClassLifecycleController(db, clock), s.OrganizerId, deviceHeader);
        var results = WithDevice(new ResultsController(db, clock), s.OrganizerId, deviceHeader);
        var order = WithDevice(new RunningOrderController(db, clock), s.OrganizerId, deviceHeader);

        return change switch
        {
            Change.Start =>
                (await lifecycle.Start(s.ClassId, new ClassLifecycleController.StartClassRequest(120, 35.5m))).Result,
            Change.Finish => (await lifecycle.Finish(s.ClassId)).Result,
            Change.SetReferenceTime => (await lifecycle.SetReferenceTime(
                s.ClassId, new ClassLifecycleController.ReferenceTimeRequest(40m))).Result,
            Change.ConfirmReferenceTime => (await lifecycle.ConfirmReferenceTime(
                s.ClassId, new ClassLifecycleController.ReferenceTimeRequest(35.5m))).Result,
            Change.Refusals =>
                (await results.AdjustRefusals(s.FirstEntryId, new ResultsController.DeltaRequest(1))).Result,
            Change.CourseFaults =>
                (await results.AdjustCourseFaults(s.FirstEntryId, new ResultsController.DeltaRequest(1))).Result,
            Change.Disqualified => (await results.SetDisqualified(
                s.FirstEntryId, new ResultsController.SetDisqualifiedRequest(true, s.RowVersion))).Result,
            Change.Time => (await results.SetTime(
                s.FirstEntryId, new ResultsController.SetTimeRequest(32.5m, s.RowVersion))).Result,
            Change.Completed => (await results.SetCompleted(
                s.FirstEntryId, new ResultsController.SetCompletedRequest(true, s.RowVersion))).Result,
            Change.Attendance => (await results.SetAttendance(
                s.FirstEntryId,
                new ResultsController.SetAttendanceRequest(AttendanceStatus.NotArrived, s.RowVersion))).Result,
            Change.Move => (await order.Move(s.ClassId, new MoveEntryRequest(s.SecondEntryId, 1))).Result,
            _ => throw new InvalidOperationException($"Unhandled change {change}."),
        };
    }

    // Everything the changes above can touch, as one comparable string.
    private static async Task<string> SnapshotAsync(string dbName)
    {
        await using var db = CreateDb(dbName);
        var classEntity = await db.Classes.SingleAsync();
        var entries = await db.Entries.OrderBy(e => e.StartNumber).Include(e => e.Result).ToListAsync();
        var rows = entries.Select(e =>
            $"{e.RunningOrder}:{e.Result?.Refusals}:{e.Result?.CourseFaults}:{e.Result?.TimeSeconds}:" +
            $"{e.Result?.IsDisqualified}:{e.Result?.IsCompleted}:{e.Result?.AttendanceStatus}");

        return $"{classEntity.Status}|{classEntity.CourseLength}|{classEntity.ReferenceTime}|" +
            $"{classEntity.ReferenceTimeConfirmed}|{string.Join(";", rows)}";
    }

    private static void AssertRefused(ActionResult? error)
    {
        var refused = Assert.IsType<ObjectResult>(error);
        Assert.Equal(StatusCodes.Status423Locked, refused.StatusCode);
        Assert.Equal("bo", Assert.IsType<SecretaryControllerBase.LockHolderDto>(refused.Value).HolderName);
    }

    [Theory]
    [MemberData(nameof(AllChanges))]
    public async Task AChange_FromADeviceWithoutTheLock_IsRefusedAndChangesNothing(Change change)
    {
        var dbName = Guid.NewGuid().ToString();
        var seeded = await SeedAsync(dbName, change, Now.AddSeconds(1));
        var before = await SnapshotAsync(dbName);

        var error = await PerformAsync(dbName, seeded, change, Tablet.ToString());

        AssertRefused(error);
        Assert.Equal(before, await SnapshotAsync(dbName));
    }

    // Also shows that each change above would have gone through without the lock in the way.
    [Theory]
    [MemberData(nameof(AllChanges))]
    public async Task AChange_FromTheHoldingDevice_GoesThrough(Change change)
    {
        var dbName = Guid.NewGuid().ToString();
        var seeded = await SeedAsync(dbName, change, Now.AddSeconds(1));
        var before = await SnapshotAsync(dbName);

        var error = await PerformAsync(dbName, seeded, change, Laptop.ToString());

        Assert.Null(error);
        Assert.NotEqual(before, await SnapshotAsync(dbName));
    }

    // A free class is let through, so that a device whose lock just lapsed isn't stopped.
    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task AChange_WhenNobodyHoldsTheClass_GoesThrough(bool expiredLockLeftBehind)
    {
        var dbName = Guid.NewGuid().ToString();
        var seeded = await SeedAsync(dbName, Change.CourseFaults, expiredLockLeftBehind ? Now : null);

        var error = await PerformAsync(dbName, seeded, Change.CourseFaults, Tablet.ToString());

        Assert.Null(error);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("not-a-guid")]
    public async Task AChange_WithoutAUsableDeviceId_IsRefusedWhileTheClassIsHeld(string? deviceHeader)
    {
        var dbName = Guid.NewGuid().ToString();
        var seeded = await SeedAsync(dbName, Change.CourseFaults, Now.AddSeconds(1));

        var error = await PerformAsync(dbName, seeded, Change.CourseFaults, deviceHeader);

        AssertRefused(error);
    }
}
