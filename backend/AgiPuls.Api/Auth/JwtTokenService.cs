using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using AgiPuls.Api.Models;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.Tokens;

namespace AgiPuls.Api.Auth
{
    public class JwtTokenService(IOptions<JwtOptions> options)
    {
        private readonly JwtOptions _options = options.Value;

        public string CreateToken(Organizer organizer)
        {
            var claims = new List<Claim>
            {
                new(JwtRegisteredClaimNames.Sub, organizer.Id.ToString()),
                new(ClaimTypes.Role, "Admin"),
                new("OrganizerId", organizer.Id.ToString()),
                new(AccountSession.SecurityStampClaim, organizer.SecurityStamp.ToString()),
            };

            return CreateToken(claims);
        }

        public string CreateToken(Secretary secretary)
        {
            var claims = new List<Claim>
            {
                new(JwtRegisteredClaimNames.Sub, secretary.Id.ToString()),
                new(ClaimTypes.Role, "Secretary"),
                new("OrganizerId", secretary.OrganizerId.ToString()),
                new(ClaimTypes.Name, secretary.Username),
                new(AccountSession.SecurityStampClaim, secretary.SecurityStamp.ToString()),
            };

            return CreateToken(claims);
        }

        private string CreateToken(IEnumerable<Claim> claims)
        {
            var key = new SymmetricSecurityKey(Convert.FromBase64String(_options.Key));
            var credentials = new SigningCredentials(key, SecurityAlgorithms.HmacSha256);

            var token = new JwtSecurityToken(
                issuer: _options.Issuer,
                audience: _options.Audience,
                claims: claims,
                expires: DateTime.UtcNow.AddMinutes(_options.ExpiryMinutes),
                signingCredentials: credentials
            );
            return new JwtSecurityTokenHandler().WriteToken(token);
        }
    }
}
