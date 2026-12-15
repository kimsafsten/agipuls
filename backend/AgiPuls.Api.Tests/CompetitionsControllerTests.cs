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

    private static CompetitionsController CreateController(AgiPulsDbContext db, Guid organizerId)
    {
        var controller = new CompetitionsController(db);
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
}
