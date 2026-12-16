using System.Security.Claims;
using AgiPuls.Api.Auth;
using AgiPuls.Api.Controllers;
using AgiPuls.Api.Data;
using AgiPuls.Api.Models;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.Tokens;

namespace AgiPuls.Api.Tests;

public class ClassLockControllerTests
{
    private static readonly Guid Tablet = Guid.NewGuid();
    private static readonly Guid Laptop = Guid.NewGuid();

    private sealed class TestClock : TimeProvider
    {
        public DateTimeOffset Now { get; set; } = new(2027, 5, 1, 9, 0, 0, TimeSpan.Zero);

        public override DateTimeOffset GetUtcNow() => Now;
    }

    // Contexts created with the same name share one in-memory database, which lets a test
    // play the part of a second device.
    private static AgiPulsDbContext CreateDb(string name, params IInterceptor[] interceptors) =>
        new(new DbContextOptionsBuilder<AgiPulsDbContext>()
            .UseInMemoryDatabase(name)
            .AddInterceptors(interceptors)
            .Options);

    private static ClassLockController CreateController(
        AgiPulsDbContext db, TimeProvider clock, Guid organizerId, Guid secretaryId)
    {
        var user = new ClaimsPrincipal(new ClaimsIdentity(
        [
            new Claim(ClaimTypes.NameIdentifier, secretaryId.ToString()),
            new Claim(ClaimTypes.Role, "Secretary"),
            new Claim("OrganizerId", organizerId.ToString()),
        ]));

        return new ClassLockController(db, clock)
        {
            ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext { User = user } },
        };
    }

    private record Seeded(Guid OrganizerId, Guid ClassId, Guid Anna, Guid Bo);

    // A started class and two secretary accounts of the organizer that owns it.
    private static async Task<Seeded> SeedAsync(AgiPulsDbContext db)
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
            Status = ClassStatus.Started,
        };
        var anna = new Secretary { OrganizerId = organizerId, Username = "anna", PasswordHash = "" };
        var bo = new Secretary { OrganizerId = organizerId, Username = "bo", PasswordHash = "" };
        db.Competitions.Add(competition);
        db.Classes.Add(classEntity);
        db.Secretaries.AddRange(anna, bo);
        await db.SaveChangesAsync();

        return new Seeded(organizerId, classEntity.Id, anna.Id, bo.Id);
    }

    private static Task<IActionResult> Acquire(
        ClassLockController controller, Guid classId, Guid deviceId, bool takeOver = false) =>
        controller.Acquire(classId, new ClassLockController.AcquireLockRequest(takeOver), deviceId);

    // Read through a context of its own, so that it is what was saved.
    private static async Task<ClassLock?> SavedLockAsync(string dbName, Guid classId)
    {
        await using var db = CreateDb(dbName);
        return await db.ClassLocks.SingleOrDefaultAsync(l => l.ClassId == classId);
    }

    [Fact]
    public async Task Acquire_AFreeClass_LocksItForNinetySeconds()
    {
        var dbName = Guid.NewGuid().ToString();
        await using var db = CreateDb(dbName);
        var seeded = await SeedAsync(db);
        var clock = new TestClock();

        var result = await Acquire(CreateController(db, clock, seeded.OrganizerId, seeded.Anna), seeded.ClassId, Tablet);

        Assert.IsType<NoContentResult>(result);
        var saved = await SavedLockAsync(dbName, seeded.ClassId);
        Assert.NotNull(saved);
        Assert.Equal(Tablet, saved.DeviceId);
        Assert.Equal(seeded.Anna, saved.SecretaryId);
        Assert.Equal(clock.Now.AddSeconds(90), saved.ExpiresAt);
    }

    [Fact]
    public async Task Acquire_AgainFromTheSameDevice_RenewsTheLock()
    {
        var dbName = Guid.NewGuid().ToString();
        await using var db = CreateDb(dbName);
        var seeded = await SeedAsync(db);
        var clock = new TestClock();
        var controller = CreateController(db, clock, seeded.OrganizerId, seeded.Anna);
        await Acquire(controller, seeded.ClassId, Tablet);

        clock.Now = clock.Now.AddSeconds(20);
        var result = await Acquire(controller, seeded.ClassId, Tablet);

        Assert.IsType<NoContentResult>(result);
        Assert.Equal(clock.Now.AddSeconds(90), (await SavedLockAsync(dbName, seeded.ClassId))!.ExpiresAt);
    }

    // Holds for another account and for the same account on a second device alike.
    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task Acquire_FromAnotherDevice_IsRefusedAndSaysWhoIsThere(bool sameAccount)
    {
        var dbName = Guid.NewGuid().ToString();
        await using var db = CreateDb(dbName);
        var seeded = await SeedAsync(db);
        var clock = new TestClock();
        await Acquire(CreateController(db, clock, seeded.OrganizerId, seeded.Anna), seeded.ClassId, Tablet);
        var other = sameAccount ? seeded.Anna : seeded.Bo;

        clock.Now = clock.Now.AddSeconds(89);
        var result = await Acquire(CreateController(db, clock, seeded.OrganizerId, other), seeded.ClassId, Laptop);

        var refused = Assert.IsType<ObjectResult>(result);
        Assert.Equal(StatusCodes.Status423Locked, refused.StatusCode);
        Assert.Equal("anna", Assert.IsType<ClassLockController.LockHolderDto>(refused.Value).HolderName);
        Assert.Equal(Tablet, (await SavedLockAsync(dbName, seeded.ClassId))!.DeviceId);
    }

    [Fact]
    public async Task Acquire_WithTakeOver_MovesTheLockToTheNewDevice()
    {
        var dbName = Guid.NewGuid().ToString();
        await using var db = CreateDb(dbName);
        var seeded = await SeedAsync(db);
        var clock = new TestClock();
        var anna = CreateController(db, clock, seeded.OrganizerId, seeded.Anna);
        await Acquire(anna, seeded.ClassId, Tablet);

        var result = await Acquire(
            CreateController(db, clock, seeded.OrganizerId, seeded.Bo), seeded.ClassId, Laptop, takeOver: true);

        Assert.IsType<NoContentResult>(result);
        var saved = await SavedLockAsync(dbName, seeded.ClassId);
        Assert.Equal(Laptop, saved!.DeviceId);
        Assert.Equal(seeded.Bo, saved.SecretaryId);
        // The first device's next heartbeat tells it that it is out.
        var heartbeat = Assert.IsType<ObjectResult>(await Acquire(anna, seeded.ClassId, Tablet));
        Assert.Equal(StatusCodes.Status423Locked, heartbeat.StatusCode);
    }

    [Fact]
    public async Task Acquire_AnExpiredLock_NeedsNoTakeOver()
    {
        var dbName = Guid.NewGuid().ToString();
        await using var db = CreateDb(dbName);
        var seeded = await SeedAsync(db);
        var clock = new TestClock();
        await Acquire(CreateController(db, clock, seeded.OrganizerId, seeded.Anna), seeded.ClassId, Tablet);

        clock.Now = clock.Now.AddSeconds(90);
        var result = await Acquire(CreateController(db, clock, seeded.OrganizerId, seeded.Bo), seeded.ClassId, Laptop);

        Assert.IsType<NoContentResult>(result);
        Assert.Equal(Laptop, (await SavedLockAsync(dbName, seeded.ClassId))!.DeviceId);
    }

    [Fact]
    public async Task Acquire_WithoutADeviceId_IsABadRequest()
    {
        var dbName = Guid.NewGuid().ToString();
        await using var db = CreateDb(dbName);
        var seeded = await SeedAsync(db);
        var controller = CreateController(db, new TestClock(), seeded.OrganizerId, seeded.Anna);

        var result = await Acquire(controller, seeded.ClassId, Guid.Empty);

        Assert.IsType<BadRequestObjectResult>(result);
        Assert.Null(await SavedLockAsync(dbName, seeded.ClassId));
    }

    [Fact]
    public async Task AcquireAndRelease_AnotherOrganizersClass_IsNotFound()
    {
        var dbName = Guid.NewGuid().ToString();
        await using var db = CreateDb(dbName);
        var seeded = await SeedAsync(db);
        var stranger = CreateController(db, new TestClock(), Guid.NewGuid(), Guid.NewGuid());

        Assert.IsType<NotFoundResult>(await Acquire(stranger, seeded.ClassId, Laptop, takeOver: true));
        Assert.IsType<NotFoundResult>(await stranger.Release(seeded.ClassId, Laptop));
    }

    [Fact]
    public async Task Release_ByTheHolder_FreesTheClass()
    {
        var dbName = Guid.NewGuid().ToString();
        await using var db = CreateDb(dbName);
        var seeded = await SeedAsync(db);
        var controller = CreateController(db, new TestClock(), seeded.OrganizerId, seeded.Anna);
        await Acquire(controller, seeded.ClassId, Tablet);

        var result = await controller.Release(seeded.ClassId, Tablet);

        Assert.IsType<NoContentResult>(result);
        Assert.Null(await SavedLockAsync(dbName, seeded.ClassId));
    }

    // E.g. the tablet that was taken over is closed afterwards.
    [Fact]
    public async Task Release_ByAnotherDevice_LeavesTheLock()
    {
        var dbName = Guid.NewGuid().ToString();
        await using var db = CreateDb(dbName);
        var seeded = await SeedAsync(db);
        var controller = CreateController(db, new TestClock(), seeded.OrganizerId, seeded.Anna);
        await Acquire(controller, seeded.ClassId, Laptop);

        var result = await controller.Release(seeded.ClassId, Tablet);

        Assert.IsType<NoContentResult>(result);
        Assert.Equal(Laptop, (await SavedLockAsync(dbName, seeded.ClassId))!.DeviceId);
    }

    [Fact]
    public async Task Acquire_WhenAnotherDeviceTakesTheExpiredLockFirst_IsAConflict()
    {
        var dbName = Guid.NewGuid().ToString();
        await using var db = CreateDb(dbName);
        var seeded = await SeedAsync(db);
        var clock = new TestClock();
        await Acquire(CreateController(db, clock, seeded.OrganizerId, seeded.Anna), seeded.ClassId, Tablet);
        clock.Now = clock.Now.AddSeconds(90);

        await using var slowDb = CreateDb(dbName, new BeforeFirstSaveInterceptor(async () =>
        {
            await using var fastDb = CreateDb(dbName);
            await Acquire(CreateController(fastDb, clock, seeded.OrganizerId, seeded.Bo), seeded.ClassId, Laptop);
        }));
        var result = await Acquire(
            CreateController(slowDb, clock, seeded.OrganizerId, seeded.Anna), seeded.ClassId, Guid.NewGuid());

        Assert.IsType<ConflictObjectResult>(result);
        Assert.Equal(Laptop, (await SavedLockAsync(dbName, seeded.ClassId))!.DeviceId);
    }

    [Fact]
    public async Task Release_WhenTheLockIsTakenOverMeanwhile_LeavesTheNewHolder()
    {
        var dbName = Guid.NewGuid().ToString();
        await using var db = CreateDb(dbName);
        var seeded = await SeedAsync(db);
        var clock = new TestClock();
        await Acquire(CreateController(db, clock, seeded.OrganizerId, seeded.Anna), seeded.ClassId, Tablet);

        await using var slowDb = CreateDb(dbName, new BeforeFirstSaveInterceptor(async () =>
        {
            await using var fastDb = CreateDb(dbName);
            await Acquire(
                CreateController(fastDb, clock, seeded.OrganizerId, seeded.Bo), seeded.ClassId, Laptop, takeOver: true);
        }));
        var result = await CreateController(slowDb, clock, seeded.OrganizerId, seeded.Anna)
            .Release(seeded.ClassId, Tablet);

        Assert.IsType<NoContentResult>(result);
        Assert.Equal(Laptop, (await SavedLockAsync(dbName, seeded.ClassId))!.DeviceId);
    }

    // The controller reads the secretary from NameIdentifier, while the token carries "sub". This
    // runs a real token through the handler JwtBearer uses, which is what maps one to the other.
    [Fact]
    public async Task ASecretarysToken_GivesTheSecretaryIdAsNameIdentifier()
    {
        var jwt = new JwtOptions
        {
            Key = Convert.ToBase64String(new byte[32]), Issuer = "AgiPuls", Audience = "AgiPuls", ExpiryMinutes = 60,
        };
        var secretary = new Secretary { OrganizerId = Guid.NewGuid(), Username = "anna", PasswordHash = "" };
        var token = new JwtTokenService(Options.Create(jwt)).CreateToken(secretary);

        var result = await new JwtBearerOptions().TokenHandlers.Single().ValidateTokenAsync(
            token,
            new TokenValidationParameters
            {
                ValidIssuer = jwt.Issuer,
                ValidAudience = jwt.Audience,
                IssuerSigningKey = new SymmetricSecurityKey(Convert.FromBase64String(jwt.Key)),
            });

        Assert.True(result.IsValid);
        Assert.Equal(secretary.Id.ToString(), result.ClaimsIdentity.FindFirst(ClaimTypes.NameIdentifier)?.Value);
    }
}
