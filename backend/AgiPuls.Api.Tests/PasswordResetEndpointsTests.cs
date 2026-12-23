using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using AgiPuls.Api.Auth;
using AgiPuls.Api.Controllers;

namespace AgiPuls.Api.Tests;

// Runs against the whole API. Every test starts its own factory: the test server has no client
// address, so all its requests share one rate-limit bucket, and the emails are sent in the background.
public class PasswordResetEndpointsTests
{
    private const string NewPassword = "a-brand-new-password-2";
    private const string LinkStart = ApiFactory.PublicUrl + "/reset-password#token=";

    private static Task<HttpResponseMessage> ForgotAsync(HttpClient client, string email) =>
        client.PostAsJsonAsync("/api/auth/forgot-password", new PasswordResetController.ForgotPasswordRequest(email));

    private static Task<HttpResponseMessage> ResetAsync(HttpClient client, string token, string password) =>
        client.PostAsJsonAsync("/api/auth/reset-password", new PasswordResetController.ResetPasswordRequest(token, password));

    private static string TokenIn(AgiPuls.Api.Email.EmailMessage message)
    {
        var link = message.Body.Split('\n').Single(line => line.StartsWith(LinkStart, StringComparison.Ordinal));
        return link[LinkStart.Length..].Trim();
    }

    [Fact]
    public async Task Asking_for_a_link_answers_the_same_for_a_known_and_an_unknown_address()
    {
        await using var factory = new ApiFactory();
        var client = factory.CreateClient();

        var unknown = await ForgotAsync(client, "nobody@example.com");
        var known = await ForgotAsync(client, ApiFactory.OrganizerEmail);

        Assert.Equal(HttpStatusCode.NoContent, unknown.StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, known.StatusCode);
        Assert.Equal(await unknown.Content.ReadAsStringAsync(), await known.Content.ReadAsStringAsync());
    }

    [Fact]
    public async Task Only_a_known_address_gets_an_email()
    {
        await using var factory = new ApiFactory();
        var client = factory.CreateClient();

        // The requests are handled in order, so the unknown one is done by the time the known one's email arrives.
        await ForgotAsync(client, "nobody@example.com");
        await ForgotAsync(client, ApiFactory.OrganizerEmail);
        var message = await factory.Emails.NextAsync();

        Assert.Equal(ApiFactory.OrganizerEmail, message.To);
        Assert.Single(factory.Emails.Sent);
    }

    [Fact]
    public async Task A_missing_address_is_answered_like_any_other()
    {
        await using var factory = new ApiFactory();

        var response = await factory.CreateClient().PostAsJsonAsync(
            "/api/auth/forgot-password", new PasswordResetController.ForgotPasswordRequest(null));

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
    }

    [Fact]
    public async Task A_new_password_is_set_through_the_emailed_link_and_old_sessions_end()
    {
        await using var factory = new ApiFactory();
        var client = factory.CreateClient();
        var oldSession = await factory.TokenForAsync(ApiFactory.OrganizerEmail);

        await ForgotAsync(client, ApiFactory.OrganizerEmail);
        var token = TokenIn(await factory.Emails.NextAsync());
        var reset = await ResetAsync(client, token, NewPassword);

        Assert.Equal(HttpStatusCode.NoContent, reset.StatusCode);

        var signInWithNew = await client.PostAsJsonAsync(
            "/api/auth/login", new AuthController.LoginRequest(ApiFactory.OrganizerEmail, NewPassword));
        var signInWithOld = await client.PostAsJsonAsync(
            "/api/auth/login", new AuthController.LoginRequest(ApiFactory.OrganizerEmail, ApiFactory.Password));
        Assert.Equal(HttpStatusCode.OK, signInWithNew.StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, signInWithOld.StatusCode);

        var request = new HttpRequestMessage(HttpMethod.Get, "/api/secretaries");
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", oldSession);
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.SendAsync(request)).StatusCode);

        var newSession = (await signInWithNew.Content.ReadFromJsonAsync<AuthController.LoginResponse>())!.Token;
        request = new HttpRequestMessage(HttpMethod.Get, "/api/secretaries");
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", newSession);
        Assert.Equal(HttpStatusCode.OK, (await client.SendAsync(request)).StatusCode);
    }

    [Fact]
    public async Task The_link_cannot_be_used_twice()
    {
        await using var factory = new ApiFactory();
        var client = factory.CreateClient();

        await ForgotAsync(client, ApiFactory.OrganizerEmail);
        var token = TokenIn(await factory.Emails.NextAsync());
        await ResetAsync(client, token, NewPassword);
        var again = await ResetAsync(client, token, "another-new-password-3");

        Assert.Equal(HttpStatusCode.Gone, again.StatusCode);
    }

    [Fact]
    public async Task An_unknown_link_is_refused()
    {
        await using var factory = new ApiFactory();

        var response = await ResetAsync(factory.CreateClient(), "never-issued", NewPassword);

        Assert.Equal(HttpStatusCode.Gone, response.StatusCode);
        Assert.Equal(PasswordResetController.InvalidLinkMessage, await response.Content.ReadAsStringAsync());
    }

    [Fact]
    public async Task A_weak_password_is_refused_with_the_reason_and_the_link_is_kept()
    {
        await using var factory = new ApiFactory();
        var client = factory.CreateClient();

        await ForgotAsync(client, ApiFactory.OrganizerEmail);
        var token = TokenIn(await factory.Emails.NextAsync());
        var weak = await ResetAsync(client, token, "short");
        var good = await ResetAsync(client, token, NewPassword);

        Assert.Equal(HttpStatusCode.BadRequest, weak.StatusCode);
        Assert.Contains("at least", await weak.Content.ReadAsStringAsync());
        Assert.Equal(HttpStatusCode.NoContent, good.StatusCode);
    }

    [Fact]
    public async Task A_client_that_asks_too_often_is_refused()
    {
        await using var factory = new ApiFactory();
        var client = factory.CreateClient();

        for (var i = 0; i < RateLimitPolicies.PasswordResetPermitsPerMinute; i++)
        {
            Assert.Equal(HttpStatusCode.NoContent, (await ForgotAsync(client, "nobody@example.com")).StatusCode);
        }

        var oneTooMany = await ForgotAsync(client, "nobody@example.com");
        var resetToo = await ResetAsync(client, "never-issued", NewPassword);

        Assert.Equal(HttpStatusCode.TooManyRequests, oneTooMany.StatusCode);
        Assert.Equal(HttpStatusCode.TooManyRequests, resetToo.StatusCode);
    }
}
