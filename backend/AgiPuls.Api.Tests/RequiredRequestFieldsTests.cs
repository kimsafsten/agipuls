using System.Net;
using System.Net.Http.Headers;
using System.Text;

namespace AgiPuls.Api.Tests;

// A number, a flag or a date that is left out of a request body would otherwise arrive as 0, false or
// the first day of the year 1, and be read as if the client had sent it. These fields are marked
// JsonRequired, so the API answers 400 and names the field. Runs against the whole API, since the
// check is made while the body is read. The ids are made up: the body is read before any lookup.
public class RequiredRequestFieldsTests(ApiFactory factory) : IClassFixture<ApiFactory>
{
    private const string Id = "00000000-0000-0000-0000-000000000001";
    private const string Admin = ApiFactory.OrganizerEmail;
    private const string Secretary = ApiFactory.SecretaryUsername;

    // The sender, the request, the body with one field left out, and the name of that field.
    public static TheoryData<string, string, string, string> Requests => new()
    {
        { Secretary, $"POST classes/{Id}/start", """{"referenceTime":35.5}""", "courseLength" },
        { Secretary, $"POST classes/{Id}/start", """{"courseLength":120}""", "referenceTime" },
        { Secretary, $"PUT classes/{Id}/lock", "{}", "takeOver" },
        { Secretary, $"POST entries/{Id}/result/refusals", "{}", "delta" },
        { Secretary, $"POST entries/{Id}/result/course-faults", "{}", "delta" },
        { Secretary, $"PUT entries/{Id}/result/disqualified", """{"rowVersion":"x"}""", "isDisqualified" },
        { Secretary, $"PUT entries/{Id}/result/completed", """{"rowVersion":"x"}""", "isCompleted" },
        { Secretary, $"PUT entries/{Id}/result/attendance", """{"rowVersion":"x"}""", "attendanceStatus" },
        { Secretary, $"POST classes/{Id}/running-order/move", """{"newPosition":1}""", "entryId" },
        { Secretary, $"POST classes/{Id}/running-order/move", $$"""{"entryId":"{{Id}}"}""", "newPosition" },
        { Admin, $"POST classes/{Id}/start-list/move", """{"newPosition":1}""", "entryId" },
        { Admin, $"POST classes/{Id}/start-list/move", $$"""{"entryId":"{{Id}}"}""", "newPosition" },
        {
            Admin, $"PUT classes/{Id}/awards",
            """{"prize":{"rule":null,"count":null,"clearOnly":false},"rosette":{"rule":null,"count":null,"clearOnly":false}}""",
            "acknowledgeFinished"
        },
        {
            Admin, $"PUT classes/{Id}/awards",
            """{"prize":{"rule":null,"count":null},"rosette":{"rule":null,"count":null,"clearOnly":false},"acknowledgeFinished":false}""",
            "clearOnly"
        },
        { Admin, $"POST classes/{Id}/start-list/publish", """{"prize":{"rule":null,"count":null}}""", "clearOnly" },
        { Admin, "POST competitions", """{"name":"A","location":"B","contactEmail":"a@example.com"}""", "date" },
        { Admin, $"PUT competitions/{Id}", """{"name":"A","location":"B","contactEmail":"a@example.com"}""", "date" },
        { Admin, $"POST competitions/{Id}/classes", $$"""{"level":0,"ruleSetId":"{{Id}}"}""", "type" },
        { Admin, $"POST competitions/{Id}/classes", $$"""{"type":0,"ruleSetId":"{{Id}}"}""", "level" },
        { Admin, $"POST competitions/{Id}/classes", """{"type":0,"level":0}""", "ruleSetId" },
        { Admin, $"PUT classes/{Id}", "{}", "ruleSetId" },
        { Admin, $"PUT competitions/{Id}/classes/group", """{"ids":[]}""", "ruleSetId" },
    };

    [Theory]
    [MemberData(nameof(Requests))]
    public async Task A_request_without_a_required_field_is_refused_and_names_the_field(
        string sender, string request, string body, string field)
    {
        var client = factory.CreateClient();
        client.DefaultRequestHeaders.Authorization =
            new AuthenticationHeaderValue("Bearer", await factory.TokenForAsync(sender));
        client.DefaultRequestHeaders.Add("X-Device-Id", Id);
        var parts = request.Split(' ');

        var response = await client.SendAsync(new HttpRequestMessage(new HttpMethod(parts[0]), $"/api/{parts[1]}")
        {
            Content = new StringContent(body, Encoding.UTF8, "application/json"),
        });

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        // Quoted, as the message has it ("missing required properties including: 'type'"): the bare name
        // would match the "type" member that every 400 body has.
        Assert.Contains($"'{field}'", await response.Content.ReadAsStringAsync(), StringComparison.OrdinalIgnoreCase);
    }
}
