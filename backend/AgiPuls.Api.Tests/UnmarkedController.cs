using Microsoft.AspNetCore.Mvc;

namespace AgiPuls.Api.Tests;

// A controller that someone forgot to give [Authorize], as a stand-in for a future one. It is only
// added to the API by ApiFactory, so it never ships. It must stay free of [Authorize] and
// [AllowAnonymous]: the test that uses it checks what the API does when neither is there.
[ApiController]
[Route("api/test-unmarked")]
public class UnmarkedController : ControllerBase
{
    [HttpGet]
    public ActionResult<string> Get() => "reached";
}
