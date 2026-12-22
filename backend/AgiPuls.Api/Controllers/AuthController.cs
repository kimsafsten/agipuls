using System.ComponentModel.DataAnnotations;
using System.Security.Cryptography;
using System.Text;
using AgiPuls.Api.Auth;
using AgiPuls.Api.Data;
using AgiPuls.Api.Models;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace AgiPuls.Api.Controllers
{
    [ApiController]
    [Route("api/auth")]
    public class AuthController(
        AgiPulsDbContext db,
        JwtTokenService tokenService,
        IConfiguration configuration,
        LoginAttemptTracker attempts,
        IPasswordHasher<Organizer> organizerHasher,
        IPasswordHasher<Secretary> secretaryHasher,
        ILogger<AuthController> logger)
        : ControllerBase
    {
        private const int MaxNameLength = 100;
        private const int MaxEmailLength = 254;
        private const string EmailTakenMessage = "The email address is already in use.";

        // What an unknown name is checked against, so that it costs as much time as a real account.
        // Made by the same hasher and settings as a real hash, once per process. The password is
        // random and never kept, and the result of the check is thrown away. The cost of a check is read
        // from the hash itself, so this hash must be made with the same settings as the hashes that are
        // stored (Register and the secretaries): if those get other PasswordHasherOptions, change this too.
        private static readonly Organizer DummyUser = new() { Name = "", Email = "", PasswordHash = "" };
        private static readonly string DummyHash =
            new PasswordHasher<Organizer>().HashPassword(DummyUser, Guid.NewGuid().ToString());

        public record LoginRequest(string Identifier, string Password);
        public record LoginResponse(string Token, string Role);
        public record RegisterRequest(string Name, string Email, string Password, string InviteCode);

        // On the methods, not the class: [AllowAnonymous] beats [Authorize], so a class-level one would
        // open any endpoint added here later, even one marked [Authorize]. Signing in and registering
        // happen before there is a token to show.
        [AllowAnonymous]
        [HttpPost("login")]
        [EnableRateLimiting(RateLimitPolicies.Login)]
        public async Task<ActionResult<LoginResponse>> Login(LoginRequest request)
        {
            if (string.IsNullOrEmpty(request.Identifier) || string.IsNullOrEmpty(request.Password))
            {
                return Unauthorized();
            }

            // Usernames are stored trimmed, and tablet keyboards like to add a trailing space.
            var identifier = request.Identifier.Trim().ToLowerInvariant();

            // No account has a longer name, and the tracker should not have to remember such a string.
            if (identifier.Length > MaxEmailLength)
            {
                return Unauthorized();
            }

            if (!attempts.TryRegister(identifier, out var isLastAttempt))
            {
                return StatusCode(StatusCodes.Status429TooManyRequests);
            }

            var organizer = await db.Organizers.SingleOrDefaultAsync(o => o.Email.ToLower() == identifier);
            if (organizer is not null && VerifyPassword(organizerHasher, organizer, organizer.PasswordHash, request.Password))
            {
                attempts.Clear(identifier);
                return new LoginResponse(tokenService.CreateToken(organizer), "Admin");
            }

            var secretary = await db.Secretaries.SingleOrDefaultAsync(s => s.Username.ToLower() == identifier);
            if (secretary is not null && VerifyPassword(secretaryHasher, secretary, secretary.PasswordHash, request.Password))
            {
                attempts.Clear(identifier);
                return new LoginResponse(tokenService.CreateToken(secretary), "Secretary");
            }

            if (organizer is null && secretary is null)
            {
                // Without this an unknown name is answered in a few milliseconds and a known one in
                // tens of them, which tells a caller which accounts exist.
                organizerHasher.VerifyHashedPassword(DummyUser, DummyHash, request.Password);
            }

            if (isLastAttempt)
            {
                // Deliberately without the name or the address: no personal data in the logs.
                logger.LogWarning(
                    "Sign-in blocked for one account name after {MaxAttempts} failed attempts.",
                    LoginAttemptTracker.MaxAttempts);
            }

            return Unauthorized();
        }

        // Creates a new organizer (admin) account and signs it in. The site is public, so the
        // invite code is what keeps strangers from creating accounts.
        [AllowAnonymous]
        [HttpPost("register")]
        [EnableRateLimiting(RateLimitPolicies.Register)]
        public async Task<ActionResult<LoginResponse>> Register(RegisterRequest request)
        {
            if (!IsValidInviteCode(request.InviteCode))
            {
                return StatusCode(StatusCodes.Status403Forbidden);
            }

            var name = request.Name?.Trim() ?? "";
            var email = request.Email?.Trim().ToLowerInvariant() ?? "";

            if (!IsValidRegistration(name, email, request.Password, out var error))
            {
                return BadRequest(error);
            }

            // Login accepts an organizer's email and a secretary's username in the same field,
            // so an email that is already a username would make that login ambiguous.
            if (await db.Organizers.AnyAsync(o => o.Email.ToLower() == email)
                || await db.Secretaries.AnyAsync(s => s.Username.ToLower() == email))
            {
                return Conflict(EmailTakenMessage);
            }

            var organizer = new Organizer { Name = name, Email = email, PasswordHash = "" };
            organizer.PasswordHash = new PasswordHasher<Organizer>().HashPassword(organizer, request.Password);
            db.Organizers.Add(organizer);

            try
            {
                await db.SaveChangesAsync();
            }
            catch (DbUpdateException ex)
                when (ex.InnerException is PostgresException { SqlState: PostgresErrorCodes.UniqueViolation })
            {
                // The unique index on Email catches a concurrent request that took the same email
                // after the check above.
                return Conflict(EmailTakenMessage);
            }

            return new LoginResponse(tokenService.CreateToken(organizer), "Admin");
        }

        // No configured code means registration is closed, not open to everyone.
        private bool IsValidInviteCode(string? candidate)
        {
            // Trimmed like the candidate, so a stray space or newline in the setting cannot make the code unusable.
            var expected = configuration["Registration:InviteCode"]?.Trim();
            if (string.IsNullOrEmpty(expected) || string.IsNullOrEmpty(candidate))
            {
                return false;
            }

            return CryptographicOperations.FixedTimeEquals(
                Encoding.UTF8.GetBytes(candidate.Trim()),
                Encoding.UTF8.GetBytes(expected));
        }

        private static bool IsValidRegistration(string name, string email, string? password, out string? error)
        {
            if (name.Length == 0 || name.Length > MaxNameLength)
            {
                error = $"Name is required and must be at most {MaxNameLength} characters.";
            }
            else if (email.Length > MaxEmailLength || !new EmailAddressAttribute().IsValid(email))
            {
                error = "A valid email address is required.";
            }
            else
            {
                error = PasswordPolicy.Validate(password, email);
            }

            return error is null;
        }

        private static bool VerifyPassword<T>(IPasswordHasher<T> hasher, T user, string passwordHash, string password)
            where T : class =>
            hasher.VerifyHashedPassword(user, passwordHash, password) != PasswordVerificationResult.Failed;
    }
}
