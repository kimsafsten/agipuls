using System.Security.Claims;
using AgiPuls.Api.Controllers;
using AgiPuls.Api.Data;
using AgiPuls.Api.Models;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace AgiPuls.Api.Tests;

public partial class CompetitionsControllerTests
{
    private static AgiPulsDbContext CreateDb() =>
        new(new DbContextOptionsBuilder<AgiPulsDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString())
            .Options);

    private static readonly DateOnly Today = new(2026, 12, 21);

    private static CompetitionsController CreateController(AgiPulsDbContext db, Guid organizerId)
    {
        var controller = new CompetitionsController(db, new FixedClock(Today));
        var user = new ClaimsPrincipal(new ClaimsIdentity(
        [
            new Claim(ClaimTypes.Role, "Admin"),
            new Claim("OrganizerId", organizerId.ToString()),
        ]));

        controller.ControllerContext = new ControllerContext
        {
            HttpContext = new DefaultHttpContext { User = user },
        };

        return controller;
    }

    private static CompetitionsController.CompetitionRequest ValidRequest() =>
        new("Club Championship", "Malmö", new DateOnly(2027, 5, 1), "admin@example.com");

    private static CompetitionsController.CompetitionDto GetCreatedDto(ActionResult<CompetitionsController.CompetitionDto> result) =>
        (CompetitionsController.CompetitionDto)((CreatedAtActionResult)result.Result!).Value!;

    [Fact]
    public async Task Create_ThenList_ReturnsTheCreatedCompetition()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var controller = CreateController(db, organizerId);

        await controller.Create(ValidRequest());
        var list = await controller.List();

        var dto = Assert.Single(list.Value!);
        Assert.Equal("Club Championship", dto.Name);
    }

    [Theory]
    [InlineData("2026-12-21", true)]
    [InlineData("2027-05-01", true)]
    [InlineData("2026-12-20", false)]
    [InlineData("2025-12-22", false)] // the wrong year
    public async Task Create_RefusesADateThatHasPassed(string date, bool accepted)
    {
        using var db = CreateDb();
        var controller = CreateController(db, Guid.NewGuid());

        var result = await controller.Create(ValidRequest() with { Date = DateOnly.Parse(date) });

        Assert.Equal(accepted, result.Result is CreatedAtActionResult);
        Assert.Equal(accepted ? 1 : 0, await db.Competitions.CountAsync());
    }

    [Fact]
    public async Task Update_OfAHeldCompetition_KeepsItsDateButAcceptsNoOtherPastOne()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var held = new Competition
        {
            OrganizerId = organizerId,
            Name = "Held",
            Location = "Malmö",
            Date = Today.AddDays(-3),
            ContactEmail = "club@example.com",
        };
        db.Competitions.Add(held);
        await db.SaveChangesAsync();
        var controller = CreateController(db, organizerId);

        var renamed = await controller.Update(held.Id, ValidRequest() with { Date = held.Date });
        var moved = await controller.Update(held.Id, ValidRequest() with { Date = Today.AddDays(-20) });

        Assert.Equal("Club Championship", renamed.Value!.Name);
        Assert.IsType<BadRequestObjectResult>(moved.Result);
        Assert.Equal(Today.AddDays(-3), held.Date);
    }

    [Fact]
    public async Task Create_WithBlankName_ReturnsBadRequest()
    {
        using var db = CreateDb();
        var controller = CreateController(db, Guid.NewGuid());

        var result = await controller.Create(ValidRequest() with { Name = "  " });

        Assert.IsType<BadRequestObjectResult>(result.Result);
    }

    [Fact]
    public async Task Get_ForAnotherOrganizersCompetition_ReturnsNotFound()
    {
        using var db = CreateDb();
        var owner = CreateController(db, Guid.NewGuid());
        var created = await owner.Create(ValidRequest());
        var id = GetCreatedDto(created).Id;

        var intruder = CreateController(db, Guid.NewGuid());
        var result = await intruder.Get(id);

        Assert.IsType<NotFoundResult>(result.Result);
    }

    [Fact]
    public async Task List_OnlyReturnsCompetitionsOwnedByTheCallingOrganizer()
    {
        using var db = CreateDb();
        var organizerA = CreateController(db, Guid.NewGuid());
        var organizerB = CreateController(db, Guid.NewGuid());

        await organizerA.Create(ValidRequest());
        await organizerB.Create(ValidRequest() with { Name = "Other Club's Event" });

        var listA = await organizerA.List();

        var dto = Assert.Single(listA.Value!);
        Assert.Equal("Club Championship", dto.Name);
    }

    [Fact]
    public async Task Update_ChangesThePersistedCompetition()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var controller = CreateController(db, organizerId);
        var created = await controller.Create(ValidRequest());
        var id = GetCreatedDto(created).Id;

        var updateResult = await controller.Update(id, ValidRequest() with { Name = "Renamed", Location = "Lund" });
        var fetched = await controller.Get(id);

        Assert.Equal("Renamed", updateResult.Value!.Name);
        Assert.Equal("Renamed", fetched.Value!.Name);
        Assert.Equal("Lund", fetched.Value!.Location);
    }

    [Fact]
    public async Task Update_ForAnotherOrganizersCompetition_ReturnsNotFound()
    {
        using var db = CreateDb();
        var owner = CreateController(db, Guid.NewGuid());
        var created = await owner.Create(ValidRequest());
        var id = GetCreatedDto(created).Id;

        var intruder = CreateController(db, Guid.NewGuid());
        var result = await intruder.Update(id, ValidRequest() with { Name = "Hijacked" });

        Assert.IsType<NotFoundResult>(result.Result);
    }

    [Fact]
    public async Task Update_WithBlankContactEmail_ReturnsBadRequest()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var controller = CreateController(db, organizerId);
        var created = await controller.Create(ValidRequest());

        var result = await controller.Update(GetCreatedDto(created).Id, ValidRequest() with { ContactEmail = "" });

        Assert.IsType<BadRequestObjectResult>(result.Result);
    }

    [Fact]
    public async Task Create_WithDefaultDate_ReturnsBadRequest()
    {
        using var db = CreateDb();
        var controller = CreateController(db, Guid.NewGuid());

        var result = await controller.Create(ValidRequest() with { Date = default });

        Assert.IsType<BadRequestObjectResult>(result.Result);
    }

    [Theory]
    [InlineData("Name", 100, true)]
    [InlineData("Name", 101, false)]
    [InlineData("Location", 100, true)]
    [InlineData("Location", 101, false)]
    public async Task CreateAndUpdate_LimitTheLengthOfNameAndLocation(string field, int length, bool accepted)
    {
        using var db = CreateDb();
        var controller = CreateController(db, Guid.NewGuid());
        var request = field == "Name"
            ? ValidRequest() with { Name = new string('a', length) }
            : ValidRequest() with { Location = new string('a', length) };

        var created = await controller.Create(request);
        var existing = await controller.Create(ValidRequest());
        var updated = await controller.Update(GetCreatedDto(existing).Id, request);

        Assert.Equal(accepted, created.Result is CreatedAtActionResult);
        Assert.Equal(accepted, updated.Result is null);
        Assert.Equal(accepted ? 2 : 1, await db.Competitions.CountAsync());
    }

    [Fact]
    public async Task Create_CountsSpacesAroundTheNameTowardsTheLimit()
    {
        using var db = CreateDb();
        var controller = CreateController(db, Guid.NewGuid());

        var result = await controller.Create(ValidRequest() with { Name = "Club" + new string(' ', 200) });

        Assert.IsType<BadRequestObjectResult>(result.Result);
        Assert.Equal(0, await db.Competitions.CountAsync());
    }

    [Theory]
    [InlineData("admin@example.com", true)]
    [InlineData("a@b.se", true)]
    [InlineData("no-at-sign", false)]
    [InlineData("a@localhost", false)]
    [InlineData("Name <a@b.se>", false)]
    [InlineData(" a@b.se", false)]
    [InlineData("a@b.se ", false)]
    [InlineData("a@b.se, c@d.se", false)]
    [InlineData("åsa@exempel.se", true)]
    [InlineData("anna@räksmörgås.se", true)]
    [InlineData("a.b+c@sub.example.co.uk", true)]
    [InlineData("x@b.se?subject=hi", false)] // would prefill a subject in the mailto: link
    [InlineData("x?bcc=evil%40x.se@b.se", false)] // would add a recipient
    [InlineData("a@b.se.", false)]
    [InlineData("\"a b\"@x.se", false)]
    [InlineData("a@b..se", false)]
    public async Task CreateAndUpdate_RequireAnEmailAddressAsContact(string email, bool accepted)
    {
        using var db = CreateDb();
        var controller = CreateController(db, Guid.NewGuid());
        var existing = await controller.Create(ValidRequest());

        var created = await controller.Create(ValidRequest() with { ContactEmail = email });
        var updated = await controller.Update(GetCreatedDto(existing).Id, ValidRequest() with { ContactEmail = email });

        Assert.Equal(accepted, created.Result is CreatedAtActionResult);
        Assert.Equal(accepted, updated.Result is null);
    }

    [Theory]
    [InlineData(242, true)] // 254 characters with the host
    [InlineData(243, false)]
    public async Task Create_LimitsTheContactEmailToTheLongestAddress(int localPartLength, bool accepted)
    {
        using var db = CreateDb();
        var controller = CreateController(db, Guid.NewGuid());

        var result = await controller.Create(
            ValidRequest() with { ContactEmail = new string('a', localPartLength) + "@example.com" });

        Assert.Equal(accepted, result.Result is CreatedAtActionResult);
    }
}
