using System.Security.Claims;
using AgiPuls.Api.Data;
using Microsoft.EntityFrameworkCore;

namespace AgiPuls.Api.Auth
{
    // A secretary's token lasts a whole competition day, so it is checked against the account on every
    // request: it stops working when the account is deleted or its password is reset.
    public static class SecretarySession
    {
        public const string SecurityStampClaim = "SecurityStamp";

        public static async Task<bool> IsStillValidAsync(ClaimsPrincipal user, AgiPulsDbContext db)
        {
            // An organizer's password can't be changed yet, so there is nothing to compare an admin's token with.
            if (!user.IsInRole("Secretary"))
            {
                return true;
            }

            // JwtBearer exposes the token's "sub" claim as NameIdentifier.
            return Guid.TryParse(user.FindFirstValue(ClaimTypes.NameIdentifier), out var id)
                && Guid.TryParse(user.FindFirstValue(SecurityStampClaim), out var stamp)
                && await db.Secretaries.AnyAsync(s => s.Id == id && s.SecurityStamp == stamp);
        }
    }
}
