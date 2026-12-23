using System.Security.Claims;
using AgiPuls.Api.Data;
using Microsoft.EntityFrameworkCore;

namespace AgiPuls.Api.Auth
{
    // A token lasts hours, so it is checked against the account on every request: it stops working when
    // the account is deleted or its password is reset or changed.
    public static class AccountSession
    {
        public const string SecurityStampClaim = "SecurityStamp";

        public static async Task<bool> IsStillValidAsync(ClaimsPrincipal user, AgiPulsDbContext db)
        {
            var isSecretary = user.IsInRole("Secretary");
            if (!isSecretary && !user.IsInRole("Admin"))
            {
                return false;
            }

            // JwtBearer exposes the token's "sub" claim as NameIdentifier. A token without a stamp
            // was issued before the stamp existed, and its holder has to sign in again.
            if (!Guid.TryParse(user.FindFirstValue(ClaimTypes.NameIdentifier), out var id)
                || !Guid.TryParse(user.FindFirstValue(SecurityStampClaim), out var stamp))
            {
                return false;
            }

            return isSecretary
                ? await db.Secretaries.AnyAsync(s => s.Id == id && s.SecurityStamp == stamp)
                : await db.Organizers.AnyAsync(o => o.Id == id && o.SecurityStamp == stamp);
        }
    }
}
