using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using AgiPuls.Api.Auth;
using AgiPuls.Api.Controllers;

namespace AgiPuls.Api.Tests;

// Runs against the whole API. Every test starts its own factory: the test server has no client
// address, so all its requests share one rate-limit bucket, and a test that empties it would
// otherwise take the others down with it.
public class PublicRateLimitTests
{
    private const string PublicUrl = "/api/public/competitions";

    // The response cache sits in front of the limiter, so an answer it already holds is not counted.
    // It ignores the query string, and it keeps no 404, so a competition id that does not exist is
    // what reaches the limiter, and the database, every time: the way a client that wants to hit
    // the database would ask.
    private static Task<HttpResponseMessage> AskForAnUnknownCompetitionAsync(HttpClient client) =>
        client.GetAsync($"/api/public/competitions/{Guid.NewGuid()}");

    // Asks as many times as the limit allows, and returns the last answer.
    private static async Task<HttpStatusCode> AskUntilJustWithinTheLimitAsync(HttpClient client)
    {
        var last = HttpStatusCode.OK;
        for (var i = 0; i < RateLimitPolicies.PublicPermitsPerMinute; i++)
        {
            last = (await AskForAnUnknownCompetitionAsync(client)).StatusCode;
        }

        return last;
    }

    [Fact]
    public async Task The_public_pages_refuse_a_client_that_asks_more_often_than_the_limit()
    {
        await using var factory = new ApiFactory();
        var client = factory.CreateClient();

        var lastWithinTheLimit = await AskUntilJustWithinTheLimitAsync(client);
        var oneTooMany = await AskForAnUnknownCompetitionAsync(client);

        Assert.Equal(HttpStatusCode.NotFound, lastWithinTheLimit);
        Assert.Equal(HttpStatusCode.TooManyRequests, oneTooMany.StatusCode);
    }

    [Fact]
    public async Task Signing_in_still_works_for_a_client_that_has_used_up_the_public_limit()
    {
        await using var factory = new ApiFactory();
        var client = factory.CreateClient();
        await AskUntilJustWithinTheLimitAsync(client);

        // Without this the test would pass even if the public limit were never reached.
        var refused = await AskForAnUnknownCompetitionAsync(client);
        var response = await client.PostAsJsonAsync(
            "/api/auth/login",
            new AuthController.LoginRequest(ApiFactory.OrganizerEmail, ApiFactory.Password));

        Assert.Equal(HttpStatusCode.TooManyRequests, refused.StatusCode);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
    }

    [Fact]
    public async Task A_request_for_a_fresh_answer_is_still_served_from_the_cache()
    {
        await using var factory = new ApiFactory();
        var client = factory.CreateClient();
        await client.GetAsync(PublicUrl);

        using var request = new HttpRequestMessage(HttpMethod.Get, PublicUrl);
        request.Headers.CacheControl = new CacheControlHeaderValue { NoCache = true };
        var response = await client.SendAsync(request);

        // Age is only set on an answer that the response cache gave from its store.
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.True(response.Headers.Age.HasValue);
    }
}
