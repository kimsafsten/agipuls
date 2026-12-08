using AgiPuls.Api.Data;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace AgiPuls.Api.Controllers
{
    [ApiController]
    [Authorize(Roles = "Secretary")]
    public abstract class SecretaryControllerBase(AgiPulsDbContext db) : ControllerBase
    {
        protected AgiPulsDbContext Db { get; } = db;

        protected async Task<bool> OwnsCompetition(Guid competitionId) =>
            await Db.Competitions.AnyAsync(c => c.Id == competitionId && c.OrganizerId == GetOrganizerId());

        // Safe only because [Authorize(Roles = "Secretary")] guarantees JwtTokenService issued this claim.
        protected Guid GetOrganizerId() => Guid.Parse(User.FindFirst("OrganizerId")!.Value);
    }
}
