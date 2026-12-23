using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using AgiPuls.Api.Auth;
using AgiPuls.Api.Models;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.Tokens;

namespace AgiPuls.Api.Tests;

public class JwtTokenServiceTests
{
    private static readonly JwtOptions TestJwtOptions = new()
    {
        Issuer = "AgiPuls",
        Audience = "AgiPuls",
        Key = Convert.ToBase64String(new byte[32]), // throwaway key, only used in this test
        ExpiryMinutes = 60,
    };

    private static JwtTokenService CreateService() => new(Options.Create(TestJwtOptions));

    private static ClaimsPrincipal Validate(string token)
    {
        var parameters = new TokenValidationParameters
        {
            ValidateIssuer = true,
            ValidIssuer = TestJwtOptions.Issuer,
            ValidateAudience = true,
            ValidAudience = TestJwtOptions.Audience,
            ValidateLifetime = true,
            ValidateIssuerSigningKey = true,
            IssuerSigningKey = new SymmetricSecurityKey(Convert.FromBase64String(TestJwtOptions.Key)),
        };

        return new JwtSecurityTokenHandler().ValidateToken(token, parameters, out _);
    }

    [Fact]
    public void CreateToken_ForOrganizer_GrantsAdminRoleAndOwnOrganizerId()
    {
        var organizer = new Organizer { Name = "Club", Email = "admin@example.com", PasswordHash = "x" };

        var principal = Validate(CreateService().CreateToken(organizer));

        Assert.True(principal.IsInRole("Admin"));
        Assert.Equal(organizer.Id.ToString(), principal.FindFirstValue("OrganizerId"));
        Assert.Equal(organizer.SecurityStamp.ToString(), principal.FindFirstValue(AccountSession.SecurityStampClaim));
    }

    [Fact]
    public void CreateToken_ForSecretary_GrantsSecretaryRoleAndParentOrganizerId()
    {
        var organizerId = Guid.NewGuid();
        var secretary = new Secretary { OrganizerId = organizerId, Username = "sekreterare", PasswordHash = "x" };

        var principal = Validate(CreateService().CreateToken(secretary));

        Assert.True(principal.IsInRole("Secretary"));
        Assert.False(principal.IsInRole("Admin"));
        Assert.Equal(organizerId.ToString(), principal.FindFirstValue("OrganizerId"));
    }
}