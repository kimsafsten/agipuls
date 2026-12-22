using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using AgiPuls.Api.Controllers;

namespace AgiPuls.Api.Tests;

// Runs against the whole API, so it checks what a visitor actually gets, not just the attributes.
public class SignInByDefaultTests(ApiFactory factory) : IClassFixture<ApiFactory>
{
    private async Task<HttpClient> SignedInClientAsync(string identifier)
    {
        var client = factory.CreateClient();
        var response = await client.PostAsJsonAsync(
            "/api/auth/login", new AuthController.LoginRequest(identifier, ApiFactory.Password));
        response.EnsureSuccessStatusCode();

        var login = await response.Content.ReadFromJsonAsync<AuthController.LoginResponse>();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", login!.Token);
        return client;
    }

    [Fact]
    public async Task A_controller_without_an_attribute_is_closed_to_a_visitor_without_a_token()
    {
        var response = await factory.CreateClient().GetAsync("/api/test-unmarked");

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task A_controller_without_an_attribute_is_open_to_a_signed_in_user()
    {
        var client = await SignedInClientAsync(ApiFactory.SecretaryUsername);

        var response = await client.GetAsync("/api/test-unmarked");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
    }

    [Fact]
    public async Task The_public_pages_answer_without_a_token()
    {
        var client = factory.CreateClient();

        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/api/public/competitions")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/api/public/competitions/today")).StatusCode);
    }

    [Fact]
    public async Task Signing_in_works_without_a_token()
    {
        var response = await factory.CreateClient().PostAsJsonAsync(
            "/api/auth/login",
            new AuthController.LoginRequest(ApiFactory.OrganizerEmail, ApiFactory.Password));

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var login = await response.Content.ReadFromJsonAsync<AuthController.LoginResponse>();
        Assert.Equal("Admin", login!.Role);
    }

    [Fact]
    public async Task A_wrong_password_is_still_refused_by_the_login_itself()
    {
        var response = await factory.CreateClient().PostAsJsonAsync(
            "/api/auth/login",
            new AuthController.LoginRequest(ApiFactory.OrganizerEmail, "not-the-password"));

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task The_role_checks_still_apply_on_top_of_signing_in()
    {
        // No token: refused by the controller's own [Authorize]; the fallback policy never gets a say.
        Assert.Equal(
            HttpStatusCode.Unauthorized, (await factory.CreateClient().GetAsync("/api/competitions")).StatusCode);

        // A secretary is signed in but is not an admin.
        var secretary = await SignedInClientAsync(ApiFactory.SecretaryUsername);
        Assert.Equal(HttpStatusCode.Forbidden, (await secretary.GetAsync("/api/competitions")).StatusCode);

        var admin = await SignedInClientAsync(ApiFactory.OrganizerEmail);
        Assert.Equal(HttpStatusCode.OK, (await admin.GetAsync("/api/competitions")).StatusCode);
    }
}
