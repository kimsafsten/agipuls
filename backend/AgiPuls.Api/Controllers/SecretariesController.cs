using AgiPuls.Api.Auth;
using AgiPuls.Api.Data;
using AgiPuls.Api.Models;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace AgiPuls.Api.Controllers
{
    [Route("api/secretaries")]
    public class SecretariesController(AgiPulsDbContext db, LoginAttemptTracker attempts) : AdminControllerBase(db)
    {
        private const int MaxUsernameLength = 50;
        private const string UsernameTakenMessage = "The username is already taken.";

        // Deliberately has no password hash: it must never leave the backend.
        public record SecretaryDto(Guid Id, string Username)
        {
            public static SecretaryDto FromModel(Secretary s) => new(s.Id, s.Username);
        }

        public record CreateSecretaryRequest(string Username, string Password);
        public record UpdateSecretaryRequest(string Username);
        public record ResetPasswordRequest(string Password);

        [HttpGet]
        public async Task<ActionResult<IEnumerable<SecretaryDto>>> List()
        {
            var organizerId = GetOrganizerId();

            return await Db.Secretaries
                .Where(s => s.OrganizerId == organizerId)
                .OrderBy(s => s.Username)
                .Select(s => SecretaryDto.FromModel(s))
                .ToListAsync();
        }

        [HttpPost]
        public async Task<ActionResult<SecretaryDto>> Create(CreateSecretaryRequest request)
        {
            var username = NormalizeUsername(request.Username);
            if (!IsValidUsername(username, out var usernameError))
            {
                return BadRequest(usernameError);
            }

            if (PasswordPolicy.Validate(request.Password, username) is { } passwordError)
            {
                return BadRequest(passwordError);
            }

            if (await IsUsernameTaken(username))
            {
                return Conflict(UsernameTakenMessage);
            }

            var secretary = new Secretary
            {
                OrganizerId = GetOrganizerId(),
                Username = username,
                PasswordHash = "",
            };
            secretary.PasswordHash = HashPassword(secretary, request.Password);
            Db.Secretaries.Add(secretary);

            if (!await TrySaveAsync())
            {
                return Conflict(UsernameTakenMessage);
            }

            return Created($"/api/secretaries/{secretary.Id}", SecretaryDto.FromModel(secretary));
        }

        [HttpPut("{id}")]
        public async Task<ActionResult<SecretaryDto>> Update(Guid id, UpdateSecretaryRequest request)
        {
            var username = NormalizeUsername(request.Username);
            if (!IsValidUsername(username, out var usernameError))
            {
                return BadRequest(usernameError);
            }

            var secretary = await GetOwnedSecretaryAsync(id);
            if (secretary is null)
            {
                return NotFound();
            }

            if (await IsUsernameTaken(username, exceptSecretaryId: id))
            {
                return Conflict(UsernameTakenMessage);
            }

            secretary.Username = username;

            if (!await TrySaveAsync())
            {
                return Conflict(UsernameTakenMessage);
            }

            return SecretaryDto.FromModel(secretary);
        }

        // Signs out everyone using the account.
        [HttpPut("{id}/password")]
        public async Task<IActionResult> ResetPassword(Guid id, ResetPasswordRequest request)
        {
            var secretary = await GetOwnedSecretaryAsync(id);
            if (secretary is null)
            {
                return NotFound();
            }

            if (PasswordPolicy.Validate(request.Password, secretary.Username) is { } passwordError)
            {
                return BadRequest(passwordError);
            }

            secretary.PasswordHash = HashPassword(secretary, request.Password);
            secretary.SecurityStamp = Guid.NewGuid();
            await Db.SaveChangesAsync();

            // A new password also lifts a block, so a secretary who forgot theirs can sign in at once.
            attempts.Clear(secretary.Username.ToLowerInvariant());

            return NoContent();
        }

        // Results don't record who entered them, so only the account and its class locks are removed.
        [HttpDelete("{id}")]
        public async Task<IActionResult> Delete(Guid id)
        {
            var secretary = await GetOwnedSecretaryAsync(id);
            if (secretary is null)
            {
                return NotFound();
            }

            Db.Secretaries.Remove(secretary);
            await Db.SaveChangesAsync();

            // So that a new account with the same name does not inherit a block.
            attempts.Clear(secretary.Username.ToLowerInvariant());

            return NoContent();
        }

        private async Task<Secretary?> GetOwnedSecretaryAsync(Guid id)
        {
            var organizerId = GetOrganizerId();

            return await Db.Secretaries.SingleOrDefaultAsync(s => s.Id == id && s.OrganizerId == organizerId);
        }

        // Login ignores case but the unique index does not, so usernames are stored in lower case.
        private static string NormalizeUsername(string username) => username.Trim().ToLowerInvariant();

        // Checked across all organizers, since login has no organizer to tell two accounts apart.
        // An organizer's email counts as taken too: login accepts both in the same field.
        private async Task<bool> IsUsernameTaken(string username, Guid? exceptSecretaryId = null) =>
            await Db.Secretaries.AnyAsync(s => s.Id != exceptSecretaryId && s.Username.ToLower() == username)
            || await Db.Organizers.AnyAsync(o => o.Email.ToLower() == username);

        private static bool IsValidUsername(string username, out string? error)
        {
            error = username.Length switch
            {
                0 => "Username is required.",
                > MaxUsernameLength => $"Username must be at most {MaxUsernameLength} characters.",
                _ => null,
            };

            return error is null;
        }

        private static string HashPassword(Secretary secretary, string password) =>
            new PasswordHasher<Secretary>().HashPassword(secretary, password);

        // The unique index on Username catches a concurrent request that took the same name
        // after the IsUsernameTaken check.
        private async Task<bool> TrySaveAsync()
        {
            try
            {
                await Db.SaveChangesAsync();
                return true;
            }
            catch (DbUpdateException ex)
                when (ex.InnerException is PostgresException { SqlState: PostgresErrorCodes.UniqueViolation })
            {
                return false;
            }
        }
    }
}
