using AgiPuls.Api.Auth;
using AgiPuls.Api.Controllers;
using AgiPuls.Api.Data;
using AgiPuls.Api.Models;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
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
        var controller = new AuthController(db, CreateTokenService());

        var result = await controller.Login(new AuthController.LoginRequest("admin@example.com", "AdminPass123!"));

        Assert.NotNull(result.Value);
        Assert.Equal("Admin", result.Value!.Role);
        Assert.False(string.IsNullOrEmpty(result.Value.Token));
    }

    [Fact]
    public async Task Login_WithValidSecretaryCredentials_ReturnsSecretaryToken()
    {
        using var db = await SeedAsync();
        var controller = new AuthController(db, CreateTokenService());

        var result = await controller.Login(new AuthController.LoginRequest("sekreterare", "SecPass123!"));

        Assert.NotNull(result.Value);
        Assert.Equal("Secretary", result.Value!.Role);
    }

    [Fact]
    public async Task Login_WithSpacesAroundTheIdentifier_Succeeds()
    {
        using var db = await SeedAsync();
        var controller = new AuthController(db, CreateTokenService());

        var result = await controller.Login(new AuthController.LoginRequest(" Sekreterare ", "SecPass123!"));

        Assert.Equal("Secretary", result.Value?.Role);
    }

    [Fact]
    public async Task Login_WithWrongPassword_ReturnsUnauthorized()
    {
        using var db = await SeedAsync();
        var controller = new AuthController(db, CreateTokenService());

        var result = await controller.Login(new AuthController.LoginRequest("admin@example.com", "WrongPassword"));

        Assert.IsType<UnauthorizedResult>(result.Result);
    }

    [Fact]
    public async Task Login_WithUnknownIdentifier_ReturnsUnauthorized()
    {
        using var db = await SeedAsync();
        var controller = new AuthController(db, CreateTokenService());

        var result = await controller.Login(new AuthController.LoginRequest("nobody@example.com", "whatever"));

        Assert.IsType<UnauthorizedResult>(result.Result);
    }

    [Fact]
    public async Task Login_WithMissingPassword_ReturnsUnauthorized()
    {
        using var db = await SeedAsync();
        var controller = new AuthController(db, CreateTokenService());

        var result = await controller.Login(new AuthController.LoginRequest("admin@example.com", null!));

        Assert.IsType<UnauthorizedResult>(result.Result);
    }

    [Fact]
    public async Task Login_WithDifferentCaseIdentifier_ReturnsToken()
    {
        using var db = await SeedAsync();
        var controller = new AuthController(db, CreateTokenService());

        var result = await controller.Login(new AuthController.LoginRequest("ADMIN@EXAMPLE.COM", "AdminPass123!"));

        Assert.NotNull(result.Value);
        Assert.Equal("Admin", result.Value!.Role);
    }
}