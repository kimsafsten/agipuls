using Microsoft.AspNetCore.Authorization;

namespace AgiPuls.Api.Auth;

public static class AuthorizationSetup
{
    // Every endpoint that has no [Authorize] or [AllowAnonymous] of its own requires a signed-in user.
    // Without this, a new controller is open to anyone until someone remembers the attribute. The
    // role checks stay on the controllers: this policy only applies where nothing else is declared.
    public static IServiceCollection AddSignInByDefault(this IServiceCollection services) =>
        services.AddAuthorizationBuilder()
            .SetFallbackPolicy(new AuthorizationPolicyBuilder().RequireAuthenticatedUser().Build())
            .Services;
}
