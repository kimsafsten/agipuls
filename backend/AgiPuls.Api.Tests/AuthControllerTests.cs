using AgiPuls.Api.Auth;
using AgiPuls.Api.Controllers;
using AgiPuls.Api.Data;
using AgiPuls.Api.Models;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Infrastructure;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using Npgsql;

namespace AgiPuls.Api.Tests;

public class AuthControllerTests
{
    private static JwtTokenService CreateTokenService() =>
        new(Options.Create(new JwtOptions
        {
            Issuer = "AgiPuls",
            Audience = "AgiPuls",
            Key = Convert.ToBase64String(new byte[32]),
            ExpiryMinutes = 60,
        }));

    private const string InviteCode = "club-invite-2026";

    private static AuthController CreateController(
        AgiPulsDbContext db,
        string? inviteCode = InviteCode,
        LoginAttemptTracker? attempts = null,
        IPasswordHasher<Organizer>? organizerHasher = null,
        IPasswordHasher<Secretary>? secretaryHasher = null) =>
        new(db, CreateTokenService(), new ConfigurationBuilder()
            .AddInMemoryCollection(inviteCode is null
                ? []
                : [new KeyValuePair<string, string?>("Registration:InviteCode", inviteCode)])
            .Build(), attempts ?? new LoginAttemptTracker(TimeProvider.System),
            organizerHasher ?? new PasswordHasher<Organizer>(), secretaryHasher ?? new PasswordHasher<Secretary>(),
            NullLogger<AuthController>.Instance);

    private static async Task<int?> FailToLogIn(AuthController controller, string identifier, int times)
    {
        int? lastStatus = null;
        for (var i = 0; i < times; i++)
        {
            var result = await controller.Login(new AuthController.LoginRequest(identifier, "WrongPassword"));
            lastStatus = (result.Result as IStatusCodeActionResult)?.StatusCode;
        }

        return lastStatus;
    }

    [Fact]
    public async Task Login_AfterTooManyFailures_RefusesEvenTheRightPassword()
    {
        using var db = await SeedAsync();
        var controller = CreateController(db);

        var lastAllowed = await FailToLogIn(controller, "admin@example.com", LoginAttemptTracker.MaxAttempts);
        var result = await controller.Login(new AuthController.LoginRequest(" Admin@Example.com ", "AdminPass123!"));

        Assert.Equal(StatusCodes.Status401Unauthorized, lastAllowed);
        Assert.Equal(StatusCodes.Status429TooManyRequests, (result.Result as IStatusCodeActionResult)?.StatusCode);
        Assert.Null(result.Value);
    }

    [Fact]
    public async Task Login_WithAnUnknownName_IsBlockedLikeARealOne()
    {
        using var db = await SeedAsync();
        var controller = CreateController(db);

        var status = await FailToLogIn(controller, "nobody", LoginAttemptTracker.MaxAttempts + 1);

        Assert.Equal(StatusCodes.Status429TooManyRequests, status);
    }

    [Fact]
    public async Task Login_ThatSucceeds_ForgetsEarlierFailures()
    {
        using var db = await SeedAsync();
        var controller = CreateController(db);

        await FailToLogIn(controller, "sekreterare", LoginAttemptTracker.MaxAttempts - 1);
        await controller.Login(new AuthController.LoginRequest("sekreterare", "SecPass123!"));
        var status = await FailToLogIn(controller, "sekreterare", LoginAttemptTracker.MaxAttempts);

        Assert.Equal(StatusCodes.Status401Unauthorized, status);
    }

    [Fact]
    public async Task Login_WithAnOverlongName_IsRefusedAndNotCounted()
    {
        using var db = await SeedAsync();
        var controller = CreateController(db);

        var status = await FailToLogIn(controller, new string('a', 255), LoginAttemptTracker.MaxAttempts + 1);

        Assert.Equal(StatusCodes.Status401Unauthorized, status);
    }

    // The real hasher, but it counts how often a password is checked. Time would do as a measure, but
    // a test that compares milliseconds fails on a busy machine.
    private sealed class CountingHasher<T> : IPasswordHasher<T> where T : class
    {
        private readonly PasswordHasher<T> inner = new();

        public int Verifications { get; private set; }

        public string HashPassword(T user, string password) => inner.HashPassword(user, password);

        public PasswordVerificationResult VerifyHashedPassword(T user, string hashedPassword, string providedPassword)
        {
            Verifications++;
            return inner.VerifyHashedPassword(user, hashedPassword, providedPassword);
        }
    }

    // Says yes to every password, to show that the check of an unknown name cannot let anyone in.
    private sealed class AlwaysYesHasher<T> : IPasswordHasher<T> where T : class
    {
        public string HashPassword(T user, string password) => password;

        public PasswordVerificationResult VerifyHashedPassword(T user, string hashedPassword, string providedPassword) =>
            PasswordVerificationResult.Success;
    }

    [Theory]
    [InlineData("nobody@example.com", "WrongPassword")]
    [InlineData("admin@example.com", "WrongPassword")]
    [InlineData("sekreterare", "WrongPassword")]
    public async Task Login_WithAWrongPassword_ChecksExactlyOnePasswordHash_WhetherOrNotTheNameExists(
        string identifier, string password)
    {
        using var db = await SeedAsync();
        var organizerHasher = new CountingHasher<Organizer>();
        var secretaryHasher = new CountingHasher<Secretary>();
        var controller = CreateController(db, organizerHasher: organizerHasher, secretaryHasher: secretaryHasher);

        var result = await controller.Login(new AuthController.LoginRequest(identifier, password));

        Assert.IsType<UnauthorizedResult>(result.Result);
        Assert.Equal(1, organizerHasher.Verifications + secretaryHasher.Verifications);
    }

    [Fact]
    public async Task Login_WithAnUnknownName_IsRefusedEvenIfEveryPasswordCheckSaysYes()
    {
        using var db = await SeedAsync();
        var controller = CreateController(
            db, organizerHasher: new AlwaysYesHasher<Organizer>(), secretaryHasher: new AlwaysYesHasher<Secretary>());

        var result = await controller.Login(new AuthController.LoginRequest("nobody@example.com", "anything"));

        Assert.IsType<UnauthorizedResult>(result.Result);
    }

    private static AuthController.RegisterRequest ValidRegistration(
        string email = "new@club.se", string inviteCode = InviteCode) =>
        new("Ny Klubb", email, "NewPass123!", inviteCode);

    // A second context on an already seeded database, whose first save runs the interceptor.
    private static AgiPulsDbContext OpenDb(string dbName, BeforeFirstSaveInterceptor interceptor) =>
        new(new DbContextOptionsBuilder<AgiPulsDbContext>()
            .UseInMemoryDatabase(dbName)
            .AddInterceptors(interceptor)
            .Options);

    private static async Task<AgiPulsDbContext> SeedAsync(string? dbName = null)
    {
        var db = new AgiPulsDbContext(new DbContextOptionsBuilder<AgiPulsDbContext>()
            .UseInMemoryDatabase(dbName ?? Guid.NewGuid().ToString())
            .Options);

        var organizer = new Organizer { Name = "Club", Email = "admin@example.com", PasswordHash = "" };
        organizer.PasswordHash = new PasswordHasher<Organizer>().HashPassword(organizer, "AdminPass123!");

        var secretary = new Secretary { OrganizerId = organizer.Id, Username = "sekreterare", PasswordHash = "" };
        secretary.PasswordHash = new PasswordHasher<Secretary>().HashPassword(secretary, "SecPass123!");

        db.Organizers.Add(organizer);
        db.Secretaries.Add(secretary);
        await db.SaveChangesAsync();

        return db;
    }

    [Fact]
    public async Task Login_WithValidOrganizerCredentials_ReturnsAdminToken()
    {
        using var db = await SeedAsync();
        var controller = CreateController(db);

        var result = await controller.Login(new AuthController.LoginRequest("admin@example.com", "AdminPass123!"));

        Assert.NotNull(result.Value);
        Assert.Equal("Admin", result.Value!.Role);
        Assert.False(string.IsNullOrEmpty(result.Value.Token));
    }

    [Fact]
    public async Task Login_WithValidSecretaryCredentials_ReturnsSecretaryToken()
    {
        using var db = await SeedAsync();
        var controller = CreateController(db);

        var result = await controller.Login(new AuthController.LoginRequest("sekreterare", "SecPass123!"));

        Assert.NotNull(result.Value);
        Assert.Equal("Secretary", result.Value!.Role);
    }

    [Fact]
    public async Task Login_WithSpacesAroundTheIdentifier_Succeeds()
    {
        using var db = await SeedAsync();
        var controller = CreateController(db);

        var result = await controller.Login(new AuthController.LoginRequest(" Sekreterare ", "SecPass123!"));

        Assert.Equal("Secretary", result.Value?.Role);
    }

    [Fact]
    public async Task Login_WithWrongPassword_ReturnsUnauthorized()
    {
        using var db = await SeedAsync();
        var controller = CreateController(db);

        var result = await controller.Login(new AuthController.LoginRequest("admin@example.com", "WrongPassword"));

        Assert.IsType<UnauthorizedResult>(result.Result);
    }

    [Fact]
    public async Task Login_WithUnknownIdentifier_ReturnsUnauthorized()
    {
        using var db = await SeedAsync();
        var controller = CreateController(db);

        var result = await controller.Login(new AuthController.LoginRequest("nobody@example.com", "whatever"));

        Assert.IsType<UnauthorizedResult>(result.Result);
    }

    [Fact]
    public async Task Login_WithMissingPassword_ReturnsUnauthorized()
    {
        using var db = await SeedAsync();
        var controller = CreateController(db);

        var result = await controller.Login(new AuthController.LoginRequest("admin@example.com", null!));

        Assert.IsType<UnauthorizedResult>(result.Result);
    }

    [Fact]
    public async Task Login_WithDifferentCaseIdentifier_ReturnsToken()
    {
        using var db = await SeedAsync();
        var controller = CreateController(db);

        var result = await controller.Login(new AuthController.LoginRequest("ADMIN@EXAMPLE.COM", "AdminPass123!"));

        Assert.NotNull(result.Value);
        Assert.Equal("Admin", result.Value!.Role);
    }

    [Fact]
    public async Task Register_WithValidInviteCode_CreatesAnOrganizerAndReturnsAnAdminToken()
    {
        using var db = await SeedAsync();
        var controller = CreateController(db);

        var result = await controller.Register(ValidRegistration(email: "  New@Club.se "));

        Assert.NotNull(result.Value);
        Assert.Equal("Admin", result.Value!.Role);
        Assert.False(string.IsNullOrEmpty(result.Value.Token));

        var created = await db.Organizers.SingleAsync(o => o.Name == "Ny Klubb");
        Assert.Equal("new@club.se", created.Email);
        Assert.NotEqual("NewPass123!", created.PasswordHash);
    }

    [Fact]
    public async Task Register_ThenLogin_WithTheNewCredentials_ReturnsAnAdminToken()
    {
        using var db = await SeedAsync();
        var controller = CreateController(db);
        await controller.Register(ValidRegistration());

        var result = await controller.Login(new AuthController.LoginRequest("new@club.se", "NewPass123!"));

        Assert.Equal("Admin", result.Value?.Role);
    }

    [Fact]
    public async Task Register_WithSpacesAroundTheInviteCode_Succeeds()
    {
        using var db = await SeedAsync();
        var controller = CreateController(db);

        var result = await controller.Register(ValidRegistration(inviteCode: $" {InviteCode} "));

        Assert.NotNull(result.Value);
    }

    [Theory]
    [InlineData("wrong-code")]
    [InlineData("")]
    [InlineData(null)]
    public async Task Register_WithWrongOrMissingInviteCode_ReturnsForbiddenAndCreatesNothing(string? code)
    {
        using var db = await SeedAsync();
        var controller = CreateController(db);

        var result = await controller.Register(ValidRegistration(inviteCode: code!));

        Assert.Equal(StatusCodes.Status403Forbidden, Assert.IsType<StatusCodeResult>(result.Result).StatusCode);
        Assert.Equal(1, await db.Organizers.CountAsync());
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    public async Task Register_WhenNoInviteCodeIsConfigured_ReturnsForbidden(string? configuredCode)
    {
        using var db = await SeedAsync();
        var controller = CreateController(db, configuredCode);

        // An empty code in the request must not match an empty setting.
        var result = await controller.Register(ValidRegistration(inviteCode: ""));

        Assert.Equal(StatusCodes.Status403Forbidden, Assert.IsType<StatusCodeResult>(result.Result).StatusCode);
        Assert.Equal(1, await db.Organizers.CountAsync());
    }

    [Theory]
    [InlineData("admin@example.com")]
    [InlineData("ADMIN@example.com")]
    public async Task Register_WithAnEmailAlreadyInUse_ReturnsConflict(string email)
    {
        using var db = await SeedAsync();
        var controller = CreateController(db);

        var result = await controller.Register(ValidRegistration(email: email));

        Assert.IsType<ConflictObjectResult>(result.Result);
        Assert.Equal(1, await db.Organizers.CountAsync());
    }

    [Fact]
    public async Task Register_WithAnEmailThatIsASecretaryUsername_ReturnsConflict()
    {
        using var db = await SeedAsync();
        var organizerId = (await db.Organizers.SingleAsync()).Id;
        db.Secretaries.Add(new Secretary { OrganizerId = organizerId, Username = "sec@club.se", PasswordHash = "" });
        await db.SaveChangesAsync();
        var controller = CreateController(db);

        var result = await controller.Register(ValidRegistration(email: "Sec@Club.se"));

        Assert.IsType<ConflictObjectResult>(result.Result);
        Assert.Equal(1, await db.Organizers.CountAsync());
    }

    [Theory]
    [InlineData("", "new@club.se", "NewPass123!")]
    [InlineData("   ", "new@club.se", "NewPass123!")]
    [InlineData("Ny Klubb", "not-an-email", "NewPass123!")]
    [InlineData("Ny Klubb", "", "NewPass123!")]
    [InlineData("Ny Klubb", "new@club.se", "short")]
    [InlineData("Ny Klubb", "new@club.se", "password123")]
    [InlineData("Ny Klubb", "new@club.se", "new@club.se")]
    [InlineData("Ny Klubb", "new@club.se", "")]
    public async Task Register_WithInvalidFields_ReturnsBadRequest(string name, string email, string password)
    {
        using var db = await SeedAsync();
        var controller = CreateController(db);

        var result = await controller.Register(new AuthController.RegisterRequest(name, email, password, InviteCode));

        Assert.IsType<BadRequestObjectResult>(result.Result);
        Assert.Equal(1, await db.Organizers.CountAsync());
    }

    [Fact]
    public async Task Register_WithATooLongName_ReturnsBadRequest()
    {
        using var db = await SeedAsync();
        var controller = CreateController(db);

        var result = await controller.Register(
            new AuthController.RegisterRequest(new string('x', 101), "new@club.se", "NewPass123!", InviteCode));

        Assert.IsType<BadRequestObjectResult>(result.Result);
    }

    [Fact]
    public async Task Register_GivesTheNewOrganizerNoneOfTheExistingCompetitionsOrSecretaries()
    {
        using var db = await SeedAsync();
        var existingId = (await db.Organizers.SingleAsync()).Id;
        db.Competitions.Add(new Competition
        {
            OrganizerId = existingId,
            Name = "Vårtävling",
            Location = "Hallen",
            Date = new DateOnly(2027, 5, 1),
            ContactEmail = "admin@example.com",
        });
        await db.SaveChangesAsync();
        var controller = CreateController(db);
        await controller.Register(ValidRegistration());

        var created = await db.Organizers.SingleAsync(o => o.Email == "new@club.se");

        Assert.Empty(await db.Competitions.Where(c => c.OrganizerId == created.Id).ToListAsync());
        Assert.Empty(await db.Secretaries.Where(s => s.OrganizerId == created.Id).ToListAsync());
        Assert.Equal(1, await db.Competitions.CountAsync(c => c.OrganizerId == existingId));
        Assert.Equal(1, await db.Secretaries.CountAsync(s => s.OrganizerId == existingId));
    }

    [Fact]
    public async Task Register_WhenTheSaveHitsTheUniqueIndex_ReturnsConflict()
    {
        var dbName = Guid.NewGuid().ToString();
        using (await SeedAsync(dbName)) { }
        var interceptor = new BeforeFirstSaveInterceptor(() => throw new DbUpdateException(
            "Duplicate email.",
            new PostgresException("duplicate key", "ERROR", "ERROR", PostgresErrorCodes.UniqueViolation)));
        using var db = OpenDb(dbName, interceptor);
        var controller = CreateController(db);

        var result = await controller.Register(ValidRegistration());

        Assert.IsType<ConflictObjectResult>(result.Result);
    }

    [Fact]
    public async Task Register_WhenTheSaveFailsForAnotherReason_DoesNotReportAConflict()
    {
        var dbName = Guid.NewGuid().ToString();
        using (await SeedAsync(dbName)) { }
        var interceptor = new BeforeFirstSaveInterceptor(() => throw new DbUpdateException("Connection lost."));
        using var db = OpenDb(dbName, interceptor);
        var controller = CreateController(db);

        await Assert.ThrowsAsync<DbUpdateException>(() => controller.Register(ValidRegistration()));
    }

    [Fact]
    public async Task Register_WhenTheConfiguredInviteCodeHasSpacesAroundIt_StillAcceptsTheCode()
    {
        using var db = await SeedAsync();
        var controller = CreateController(db, $" {InviteCode}\n");

        var result = await controller.Register(ValidRegistration());

        Assert.NotNull(result.Value);
    }
}