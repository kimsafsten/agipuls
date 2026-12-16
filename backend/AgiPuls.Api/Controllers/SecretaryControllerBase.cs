using AgiPuls.Api.Data;
using Microsoft.AspNetCore.Authorization;

namespace AgiPuls.Api.Controllers
{
    [Authorize(Roles = "Secretary")]
    public abstract class SecretaryControllerBase(AgiPulsDbContext db) : OrganizerScopedControllerBase(db);
}
