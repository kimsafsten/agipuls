using AgiPuls.Api.Data;
using AgiPuls.Api.Models;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace AgiPuls.Api.Controllers
{
    [ApiController]
    [Authorize(Roles = "Admin")]
    [Route("api/rulesets")]
    public class RuleSetsController(AgiPulsDbContext db) : ControllerBase
    {
        public record RuleSetDto(Guid Id, string Name, bool IsDefault);

        [HttpGet]
        public async Task<ActionResult<IEnumerable<RuleSetDto>>> List()
        {
            var ruleSets = await db.RuleSets
                .Where(r => r.IsSystem)
                .OrderBy(r => r.Name)
                .Select(r => new RuleSetDto(r.Id, r.Name, r.Id == RuleSet.OfficialRulesId))
                .ToListAsync();
            return ruleSets;
        }
    }
}
