using AgiPuls.Api.Auth;
using AgiPuls.Api.PasswordReset;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace AgiPuls.Api.Controllers
{
    // For an organizer who has forgotten the password. Secretaries do not use it: the admin resets theirs.
    [ApiController]
    [Route("api/auth")]
    public class PasswordResetController(PasswordResetQueue queue, PasswordResetService service) : ControllerBase
    {
        public const string InvalidLinkMessage = "The link is not valid, or it has expired.";

        public record ForgotPasswordRequest(string? Email);
        public record ResetPasswordRequest(string? Token, string? Password);

        // On the methods, not the class, like in AuthController: both are open to someone who cannot sign in.

        // Always answers the same, and does nothing before answering, so neither the answer nor how long it
        // takes tells whether the address has an account.
        [AllowAnonymous]
        [HttpPost("forgot-password")]
        [EnableRateLimiting(RateLimitPolicies.PasswordReset)]
        public IActionResult ForgotPassword(ForgotPasswordRequest request)
        {
            queue.Enqueue(request.Email ?? "");
            return NoContent();
        }

        [AllowAnonymous]
        [HttpPost("reset-password")]
        [EnableRateLimiting(RateLimitPolicies.PasswordReset)]
        public async Task<IActionResult> ResetPassword(ResetPasswordRequest request, CancellationToken cancellationToken)
        {
            var result = await service.ResetAsync(request.Token, request.Password, cancellationToken);

            return result.Outcome switch
            {
                ResetOutcome.Done => NoContent(),
                ResetOutcome.InvalidPassword => BadRequest(result.PasswordError),
                _ => StatusCode(StatusCodes.Status410Gone, InvalidLinkMessage),
            };
        }
    }
}
