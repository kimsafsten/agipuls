using AgiPuls.Api.Auth;
using AgiPuls.Api.Data;
using AgiPuls.Api.Models;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace AgiPuls.Api.Controllers
{
    [ApiController]
    [Route("api/auth")]
    public class AuthController(AgiPulsDbContext db, JwtTokenService tokenService) : ControllerBase
    {
        public record LoginRequest(string Identifier, string Password);
        public record LoginResponse(string Token, string Role);

        [HttpPost("login")]
        public async Task<ActionResult<LoginResponse>> Login(LoginRequest request)
        {
            if (string.IsNullOrEmpty(request.Identifier) || string.IsNullOrEmpty(request.Password))
            {
                return Unauthorized();
            }

            // Usernames are stored trimmed, and tablet keyboards like to add a trailing space.
            var identifier = request.Identifier.Trim().ToLowerInvariant();

            var organizer = await db.Organizers.SingleOrDefaultAsync(o => o.Email.ToLower() == identifier);
            if (organizer is not null && VerifyPassword(organizer, organizer.PasswordHash, request.Password))
            {
                return new LoginResponse(tokenService.CreateToken(organizer), "Admin");
            }

            var secretary = await db.Secretaries.SingleOrDefaultAsync(s => s.Username.ToLower() == identifier);
            if (secretary is not null && VerifyPassword(secretary, secretary.PasswordHash, request.Password))
            {
                return new LoginResponse(tokenService.CreateToken(secretary), "Secretary");
            }

            return Unauthorized();
        }

        private static bool VerifyPassword<T>(T user, string passwordHash, string password) where T : class =>
            new PasswordHasher<T>().VerifyHashedPassword(user, passwordHash, password) != PasswordVerificationResult.Failed;
    }
}
