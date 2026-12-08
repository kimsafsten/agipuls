using AgiPuls.Api.Data;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace AgiPuls.Api.Controllers
{
    [ApiController]
    public abstract class OrganizerScopedControllerBase(AgiPulsDbContext db) : ControllerBase
    {
        protected AgiPulsDbContext Db { get; } = db;

        protected async Task<bool> OwnsCompetition(Guid competitionId) =>
            await Db.Competitions.AnyAsync(c => c.Id == competitionId && c.OrganizerId == GetOrganizerId());

        // Safe only because the role-scoped [Authorize] attribute on the concrete
        // controller base (Admin or Secretary) guarantees JwtTokenService issued this claim.
        protected Guid GetOrganizerId() => Guid.Parse(User.FindFirst("OrganizerId")!.Value);
    }
}
