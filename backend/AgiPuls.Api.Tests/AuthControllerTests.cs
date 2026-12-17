using AgiPuls.Api.Auth;
using AgiPuls.Api.Controllers;
using AgiPuls.Api.Data;
using AgiPuls.Api.Models;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Options;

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

    private static AuthController CreateController(AgiPulsDbContext db, string? inviteCode = InviteCode) =>
        new(db, CreateTokenService(), new ConfigurationBuilder()
            .AddInMemoryCollection(inviteCode is null
                ? []
                : [new KeyValuePair<string, string?>("Registration:InviteCode", inviteCode)])
            .Build());

    private static AuthController.RegisterRequest ValidRegistration(
        string email = "new@club.se", string inviteCode = InviteCode) =>
        new("Ny Klubb", email, "NewPass123!", inviteCode);

    private static async Task<AgiPulsDbContext> SeedAsync()
    {
        var db = new AgiPulsDbContext(new DbContextOptionsBuilder<AgiPulsDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString())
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
    public async Task Register_GivesTheNewOrganizerNoCompetitionsOrSecretaries()
    {
        using var db = await SeedAsync();
        var controller = CreateController(db);
        await controller.Register(ValidRegistration());

        var created = await db.Organizers.SingleAsync(o => o.Email == "new@club.se");

        Assert.Empty(await db.Competitions.Where(c => c.OrganizerId == created.Id).ToListAsync());
        Assert.Empty(await db.Secretaries.Where(s => s.OrganizerId == created.Id).ToListAsync());
    }
}
