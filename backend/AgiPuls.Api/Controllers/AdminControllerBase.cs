using AgiPuls.Api.Data;
using Microsoft.AspNetCore.Authorization;

namespace AgiPuls.Api.Controllers
{
    [Authorize(Roles = "Admin")]
    public abstract class AdminControllerBase(AgiPulsDbContext db) : OrganizerScopedControllerBase(db);
}
