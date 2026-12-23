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

public class AccountSessionTests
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

        Assert.True(await AccountSession.IsStillValidAsync(user, db));
    }

    [Fact]
    public async Task ResettingThePasswordEndsOnlyTheEarlierSessions()
    {
        using var db = CreateDb();
        var secretary = await AddSecretary(db);
        var before = Read(TokenService.CreateToken(secretary));

        await CreateAdminController(db, secretary.OrganizerId).ResetPassword(secretary.Id, new("NewPass456!"));
        var after = Read(TokenService.CreateToken(secretary));

        Assert.False(await AccountSession.IsStillValidAsync(before, db));
        Assert.True(await AccountSession.IsStillValidAsync(after, db));
    }

    [Fact]
    public async Task RenamingTheAccountKeepsTheSession()
    {
        using var db = CreateDb();
        var secretary = await AddSecretary(db);
        var user = Read(TokenService.CreateToken(secretary));

        await CreateAdminController(db, secretary.OrganizerId).Update(secretary.Id, new("bertil"));

        Assert.True(await AccountSession.IsStillValidAsync(user, db));
    }

    [Fact]
    public async Task DeletingTheAccountEndsTheSession()
    {
        using var db = CreateDb();
        var secretary = await AddSecretary(db);
        var user = Read(TokenService.CreateToken(secretary));

        await CreateAdminController(db, secretary.OrganizerId).Delete(secretary.Id);

        Assert.False(await AccountSession.IsStillValidAsync(user, db));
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

        Assert.False(await AccountSession.IsStillValidAsync(user, db));
    }

    private static async Task<Organizer> AddOrganizer(AgiPulsDbContext db)
    {
        var organizer = new Organizer { Name = "Club", Email = "admin@example.com", PasswordHash = "x" };
        db.Organizers.Add(organizer);
        await db.SaveChangesAsync();
        return organizer;
    }

    [Fact]
    public async Task ATokenForAnUnchangedOrganizerIsValid()
    {
        using var db = CreateDb();
        var organizer = await AddOrganizer(db);
        var user = Read(TokenService.CreateToken(organizer));

        Assert.True(await AccountSession.IsStillValidAsync(user, db));
    }

    [Fact]
    public async Task ChangingTheOrganizersStampEndsOnlyTheEarlierSessions()
    {
        using var db = CreateDb();
        var organizer = await AddOrganizer(db);
        var before = Read(TokenService.CreateToken(organizer));

        organizer.SecurityStamp = Guid.NewGuid();
        await db.SaveChangesAsync();
        var after = Read(TokenService.CreateToken(organizer));

        Assert.False(await AccountSession.IsStillValidAsync(before, db));
        Assert.True(await AccountSession.IsStillValidAsync(after, db));
    }

    [Fact]
    public async Task DeletingTheOrganizerEndsTheSession()
    {
        using var db = CreateDb();
        var organizer = await AddOrganizer(db);
        var user = Read(TokenService.CreateToken(organizer));

        db.Organizers.Remove(organizer);
        await db.SaveChangesAsync();

        Assert.False(await AccountSession.IsStillValidAsync(user, db));
    }

    // Tokens issued before the organizer had a stamp.
    [Fact]
    public async Task AnAdminTokenWithoutAStampIsNotValid()
    {
        using var db = CreateDb();
        var organizer = await AddOrganizer(db);
        var user = new ClaimsPrincipal(new ClaimsIdentity(
        [
            new Claim(ClaimTypes.Role, "Admin"),
            new Claim(ClaimTypes.NameIdentifier, organizer.Id.ToString()),
        ], "Test"));

        Assert.False(await AccountSession.IsStillValidAsync(user, db));
    }

    [Fact]
    public async Task ASecretaryTokenIsNotCheckedAgainstAnOrganizerWithTheSameId()
    {
        using var db = CreateDb();
        var organizer = await AddOrganizer(db);
        var user = new ClaimsPrincipal(new ClaimsIdentity(
        [
            new Claim(ClaimTypes.Role, "Secretary"),
            new Claim(ClaimTypes.NameIdentifier, organizer.Id.ToString()),
            new Claim(AccountSession.SecurityStampClaim, organizer.SecurityStamp.ToString()),
        ], "Test"));

        Assert.False(await AccountSession.IsStillValidAsync(user, db));
    }

    [Fact]
    public async Task ATokenWithAnUnknownRoleIsNotValid()
    {
        using var db = CreateDb();
        var organizer = await AddOrganizer(db);
        var user = new ClaimsPrincipal(new ClaimsIdentity(
        [
            new Claim(ClaimTypes.Role, "Guest"),
            new Claim(ClaimTypes.NameIdentifier, organizer.Id.ToString()),
            new Claim(AccountSession.SecurityStampClaim, organizer.SecurityStamp.ToString()),
        ], "Test"));

        Assert.False(await AccountSession.IsStillValidAsync(user, db));
    }
}
