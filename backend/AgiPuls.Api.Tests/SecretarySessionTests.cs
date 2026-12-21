using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using AgiPuls.Api.Auth;
using AgiPuls.Api.Controllers;
using AgiPuls.Api.Data;
using AgiPuls.Api.Models;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace AgiPuls.Api.Tests;

public class SecretarySessionTests
{
    private static readonly JwtTokenService TokenService = new(Options.Create(new JwtOptions
    {
        Issuer = "AgiPuls",
        Audience = "AgiPuls",
        Key = Convert.ToBase64String(new byte[32]), // throwaway key, only used in this test
        ExpiryMinutes = 60,
    }));

    private static AgiPulsDbContext CreateDb() =>
        new(new DbContextOptionsBuilder<AgiPulsDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString())
            .Options);

    private static async Task<Secretary> AddSecretary(AgiPulsDbContext db)
    {
        var secretary = new Secretary { OrganizerId = Guid.NewGuid(), Username = "anna", PasswordHash = "x" };
        db.Secretaries.Add(secretary);
        await db.SaveChangesAsync();
        return secretary;
    }

    private static SecretariesController CreateAdminController(AgiPulsDbContext db, Guid organizerId)
    {
        var user = new ClaimsPrincipal(new ClaimsIdentity(
        [
            new Claim(ClaimTypes.Role, "Admin"),
            new Claim("OrganizerId", organizerId.ToString()),
        ]));

        return new SecretariesController(db, new LoginAttemptTracker(TimeProvider.System))
        {
            ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext { User = user } },
        };
    }

    // Reading the token back maps "sub" to NameIdentifier, as JwtBearer does.
    private static ClaimsPrincipal Read(string token) =>
        new(new ClaimsIdentity(
            new JwtSecurityTokenHandler().ValidateToken(token, new()
            {
                ValidateIssuer = false,
                ValidateAudience = false,
                IssuerSigningKey = new Microsoft.IdentityModel.Tokens.SymmetricSecurityKey(new byte[32]),
            }, out _).Claims,
            "Test"));

    [Fact]
    public async Task ATokenForAnUnchangedAccountIsValid()
    {
        using var db = CreateDb();
        var secretary = await AddSecretary(db);
        var user = Read(TokenService.CreateToken(secretary));

        Assert.True(await SecretarySession.IsStillValidAsync(user, db));
    }

    [Fact]
    public async Task ResettingThePasswordEndsOnlyTheEarlierSessions()
    {
        using var db = CreateDb();
        var secretary = await AddSecretary(db);
        var before = Read(TokenService.CreateToken(secretary));

        await CreateAdminController(db, secretary.OrganizerId).ResetPassword(secretary.Id, new("NewPass456!"));
        var after = Read(TokenService.CreateToken(secretary));

        Assert.False(await SecretarySession.IsStillValidAsync(before, db));
        Assert.True(await SecretarySession.IsStillValidAsync(after, db));
    }

    [Fact]
    public async Task RenamingTheAccountKeepsTheSession()
    {
        using var db = CreateDb();
        var secretary = await AddSecretary(db);
        var user = Read(TokenService.CreateToken(secretary));

        await CreateAdminController(db, secretary.OrganizerId).Update(secretary.Id, new("bertil"));

        Assert.True(await SecretarySession.IsStillValidAsync(user, db));
    }

    [Fact]
    public async Task DeletingTheAccountEndsTheSession()
    {
        using var db = CreateDb();
        var secretary = await AddSecretary(db);
        var user = Read(TokenService.CreateToken(secretary));

        await CreateAdminController(db, secretary.OrganizerId).Delete(secretary.Id);

        Assert.False(await SecretarySession.IsStillValidAsync(user, db));
    }

    // Tokens issued before the stamp was introduced.
    [Fact]
    public async Task ASecretaryTokenWithoutAStampIsNotValid()
    {
        using var db = CreateDb();
        var secretary = await AddSecretary(db);
        var user = new ClaimsPrincipal(new ClaimsIdentity(
        [
            new Claim(ClaimTypes.Role, "Secretary"),
            new Claim(ClaimTypes.NameIdentifier, secretary.Id.ToString()),
        ], "Test"));

        Assert.False(await SecretarySession.IsStillValidAsync(user, db));
    }

    [Fact]
    public async Task AnAdminTokenIsNotCheckedAgainstASecretaryAccount()
    {
        using var db = CreateDb();
        var organizer = new Organizer { Name = "Club", Email = "admin@example.com", PasswordHash = "x" };
        var user = Read(TokenService.CreateToken(organizer));

        Assert.True(await SecretarySession.IsStillValidAsync(user, db));
    }
}
