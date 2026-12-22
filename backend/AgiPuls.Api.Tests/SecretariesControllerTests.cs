using System.Security.Claims;
using AgiPuls.Api.Auth;
using AgiPuls.Api.Controllers;
using AgiPuls.Api.Data;
using AgiPuls.Api.Models;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using Npgsql;

namespace AgiPuls.Api.Tests;

public class SecretariesControllerTests
{
    private const string Password = "SecPass123!";

    private static AgiPulsDbContext CreateDb(
        string? name = null, BeforeFirstSaveInterceptor? interceptor = null)
    {
        var options = new DbContextOptionsBuilder<AgiPulsDbContext>()
            .UseInMemoryDatabase(name ?? Guid.NewGuid().ToString());

        if (interceptor is not null)
        {
            options.AddInterceptors(interceptor);
        }

        return new AgiPulsDbContext(options.Options);
    }

    private static SecretariesController CreateController(
        AgiPulsDbContext db, Guid organizerId, LoginAttemptTracker? attempts = null)
    {
        var controller = new SecretariesController(db, attempts ?? new LoginAttemptTracker(TimeProvider.System));
        var user = new ClaimsPrincipal(new ClaimsIdentity(
        [
            new Claim(ClaimTypes.Role, "Admin"),
            new Claim("OrganizerId", organizerId.ToString()),
        ]));

        controller.ControllerContext = new ControllerContext
        {
            HttpContext = new DefaultHttpContext { User = user },
        };

        return controller;
    }

    private static async Task<SecretariesController.SecretaryDto> CreateSecretary(
        SecretariesController controller, string username)
    {
        var result = await controller.Create(new(username, Password));

        return (SecretariesController.SecretaryDto)((CreatedResult)result.Result!).Value!;
    }

    private static async Task<bool> CanLogIn(AgiPulsDbContext db, string username, string password)
    {
        var tokenService = new JwtTokenService(Options.Create(new JwtOptions
        {
            Issuer = "AgiPuls",
            Audience = "AgiPuls",
            Key = Convert.ToBase64String(new byte[32]),
            ExpiryMinutes = 60,
        }));

        var controller = new AuthController(
            db, tokenService, new ConfigurationBuilder().Build(),
            new LoginAttemptTracker(TimeProvider.System),
            new PasswordHasher<Organizer>(), new PasswordHasher<Secretary>(), NullLogger<AuthController>.Instance);
        var result = await controller.Login(new(username, password));

        return result.Value?.Role == "Secretary";
    }

    [Fact]
    public async Task Create_StoresAHashedPasswordThatWorksForLogin()
    {
        using var db = CreateDb();
        var controller = CreateController(db, Guid.NewGuid());

        await CreateSecretary(controller, "anna");

        var stored = Assert.Single(db.Secretaries);
        Assert.NotEqual(Password, stored.PasswordHash);
        Assert.True(await CanLogIn(db, "anna", Password));
    }

    [Fact]
    public async Task Create_TrimsAndLowercasesTheUsername()
    {
        using var db = CreateDb();
        var controller = CreateController(db, Guid.NewGuid());

        var dto = await CreateSecretary(controller, "  Anna ");

        Assert.Equal("anna", dto.Username);
    }

    [Theory]
    [InlineData("   ", Password)]
    [InlineData("anna", "short")]
    [InlineData("anna", "        ")]
    [InlineData("anna", "password123")]
    [InlineData("annakarin", "AnnaKarin")]
    public async Task Create_WithInvalidInput_ReturnsBadRequest(string username, string password)
    {
        using var db = CreateDb();
        var controller = CreateController(db, Guid.NewGuid());

        var result = await controller.Create(new(username, password));

        Assert.IsType<BadRequestObjectResult>(result.Result);
        Assert.Empty(db.Secretaries);
    }

    [Fact]
    public async Task Create_WithAnotherOrganizersUsernameInOtherCase_ReturnsConflict()
    {
        using var db = CreateDb();
        db.Secretaries.Add(new Secretary { OrganizerId = Guid.NewGuid(), Username = "Anna", PasswordHash = "" });
        await db.SaveChangesAsync();
        var controller = CreateController(db, Guid.NewGuid());

        var result = await controller.Create(new("ANNA", Password));

        Assert.IsType<ConflictObjectResult>(result.Result);
    }

    [Fact]
    public async Task Create_WithAnOrganizersEmail_ReturnsConflict()
    {
        using var db = CreateDb();
        db.Organizers.Add(new Organizer { Name = "Club", Email = "Admin@Example.com", PasswordHash = "" });
        await db.SaveChangesAsync();
        var controller = CreateController(db, Guid.NewGuid());

        var result = await controller.Create(new("admin@example.com", Password));

        Assert.IsType<ConflictObjectResult>(result.Result);
    }

    [Fact]
    public async Task Create_WhenTheSaveHitsTheUniqueIndex_ReturnsConflict()
    {
        var interceptor = new BeforeFirstSaveInterceptor(() => throw new DbUpdateException(
            "Duplicate username.",
            new PostgresException("duplicate key", "ERROR", "ERROR", PostgresErrorCodes.UniqueViolation)));
        using var db = CreateDb(interceptor: interceptor);
        var controller = CreateController(db, Guid.NewGuid());

        var result = await controller.Create(new("anna", Password));

        Assert.IsType<ConflictObjectResult>(result.Result);
    }

    [Fact]
    public async Task Create_WhenTheSaveFailsForAnotherReason_DoesNotReportAConflict()
    {
        var interceptor = new BeforeFirstSaveInterceptor(() => throw new DbUpdateException("Connection lost."));
        using var db = CreateDb(interceptor: interceptor);
        var controller = CreateController(db, Guid.NewGuid());

        await Assert.ThrowsAsync<DbUpdateException>(() => controller.Create(new("anna", Password)));
    }

    [Fact]
    public async Task CreateAndUpdate_LimitTheUsernameLength()
    {
        using var db = CreateDb();
        var controller = CreateController(db, Guid.NewGuid());
        var created = await CreateSecretary(controller, new string('a', 50));

        var create = await controller.Create(new(new string('b', 51), Password));
        var update = await controller.Update(created.Id, new(new string('c', 51)));

        Assert.IsType<BadRequestObjectResult>(create.Result);
        Assert.IsType<BadRequestObjectResult>(update.Result);
        Assert.Equal(created.Username, Assert.Single(db.Secretaries).Username);
    }

    [Fact]
    public void Controller_RequiresTheAdminRole()
    {
        var attribute = Assert.Single(
            typeof(SecretariesController).GetCustomAttributes(typeof(AuthorizeAttribute), inherit: true));

        Assert.Equal("Admin", ((AuthorizeAttribute)attribute).Roles);
    }

    [Fact]
    public async Task List_ReturnsOnlyOwnSecretariesSortedByUsername()
    {
        using var db = CreateDb();
        var controller = CreateController(db, Guid.NewGuid());
        await CreateSecretary(controller, "bertil");
        await CreateSecretary(controller, "anna");
        await CreateSecretary(CreateController(db, Guid.NewGuid()), "cesar");

        var result = await controller.List();

        Assert.Equal(["anna", "bertil"], result.Value!.Select(s => s.Username));
    }

    [Fact]
    public async Task Update_ChangesTheUsernameAndKeepsThePassword()
    {
        using var db = CreateDb();
        var controller = CreateController(db, Guid.NewGuid());
        var created = await CreateSecretary(controller, "anna");

        var result = await controller.Update(created.Id, new("Annika"));

        Assert.Equal("annika", result.Value!.Username);
        Assert.True(await CanLogIn(db, "annika", Password));
        Assert.False(await CanLogIn(db, "anna", Password));
    }

    [Fact]
    public async Task Update_ToOwnUsernameInOtherCase_Succeeds()
    {
        using var db = CreateDb();
        var controller = CreateController(db, Guid.NewGuid());
        var created = await CreateSecretary(controller, "anna");

        var result = await controller.Update(created.Id, new("Anna"));

        Assert.Equal("anna", result.Value!.Username);
    }

    [Fact]
    public async Task Update_ToATakenUsername_ReturnsConflict()
    {
        using var db = CreateDb();
        var controller = CreateController(db, Guid.NewGuid());
        await CreateSecretary(controller, "anna");
        var other = await CreateSecretary(controller, "bertil");

        var result = await controller.Update(other.Id, new("anna"));

        Assert.IsType<ConflictObjectResult>(result.Result);
    }

    [Fact]
    public async Task ResetPassword_ReplacesTheOldPassword()
    {
        using var db = CreateDb();
        var controller = CreateController(db, Guid.NewGuid());
        var created = await CreateSecretary(controller, "anna");

        var result = await controller.ResetPassword(created.Id, new("NewPass456!"));

        Assert.IsType<NoContentResult>(result);
        Assert.True(await CanLogIn(db, "anna", "NewPass456!"));
        Assert.False(await CanLogIn(db, "anna", Password));
    }

    [Fact]
    public async Task ResetPassword_WithTooShortPassword_ReturnsBadRequestAndKeepsTheOld()
    {
        using var db = CreateDb();
        var controller = CreateController(db, Guid.NewGuid());
        var created = await CreateSecretary(controller, "anna");

        var result = await controller.ResetPassword(created.Id, new("short"));

        Assert.IsType<BadRequestObjectResult>(result);
        Assert.True(await CanLogIn(db, "anna", Password));
    }

    [Fact]
    public async Task ResetPassword_WithACommonPassword_ReturnsBadRequestAndKeepsTheOld()
    {
        using var db = CreateDb();
        var controller = CreateController(db, Guid.NewGuid());
        var created = await CreateSecretary(controller, "anna");

        var result = await controller.ResetPassword(created.Id, new("password123"));

        Assert.IsType<BadRequestObjectResult>(result);
        Assert.True(await CanLogIn(db, "anna", Password));
    }

    [Fact]
    public async Task ResetPassword_LiftsABlockOnSigningIn()
    {
        using var db = CreateDb();
        var attempts = new LoginAttemptTracker(TimeProvider.System);
        var controller = CreateController(db, Guid.NewGuid(), attempts);
        var created = await CreateSecretary(controller, "anna");
        for (var i = 0; i < LoginAttemptTracker.MaxAttempts; i++)
        {
            attempts.TryRegister("anna", out _);
        }

        await controller.ResetPassword(created.Id, new("NewPass456!"));

        Assert.True(attempts.TryRegister("anna", out _));
    }

    [Fact]
    public async Task Delete_RemovesOnlyThatAccount()
    {
        using var db = CreateDb();
        var controller = CreateController(db, Guid.NewGuid());
        var anna = await CreateSecretary(controller, "anna");
        await CreateSecretary(controller, "bertil");

        var result = await controller.Delete(anna.Id);

        Assert.IsType<NoContentResult>(result);
        Assert.False(await CanLogIn(db, "anna", Password));
        Assert.True(await CanLogIn(db, "bertil", Password));
    }

    [Fact]
    public async Task Delete_LiftsABlockOnTheUsername()
    {
        using var db = CreateDb();
        var attempts = new LoginAttemptTracker(TimeProvider.System);
        var controller = CreateController(db, Guid.NewGuid(), attempts);
        var created = await CreateSecretary(controller, "anna");
        for (var i = 0; i < LoginAttemptTracker.MaxAttempts; i++)
        {
            attempts.TryRegister("anna", out _);
        }

        await controller.Delete(created.Id);

        Assert.True(attempts.TryRegister("anna", out _));
    }

    [Fact]
    public async Task UpdateResetPasswordAndDelete_ForAnotherOrganizersSecretary_ReturnNotFound()
    {
        using var db = CreateDb();
        var owner = CreateController(db, Guid.NewGuid());
        var created = await CreateSecretary(owner, "anna");
        var intruder = CreateController(db, Guid.NewGuid());

        var update = await intruder.Update(created.Id, new("mallory"));
        var reset = await intruder.ResetPassword(created.Id, new("NewPass456!"));
        var delete = await intruder.Delete(created.Id);

        Assert.IsType<NotFoundResult>(update.Result);
        Assert.IsType<NotFoundResult>(reset);
        Assert.IsType<NotFoundResult>(delete);
        Assert.True(await CanLogIn(db, "anna", Password));
    }
}
