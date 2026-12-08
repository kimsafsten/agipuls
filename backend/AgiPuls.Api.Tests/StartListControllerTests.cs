using System.Security.Claims;
using AgiPuls.Api.Controllers;
using AgiPuls.Api.Data;
using AgiPuls.Api.Models;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace AgiPuls.Api.Tests;

public class StartListControllerTests
{
    private static AgiPulsDbContext CreateDb() =>
        new(new DbContextOptionsBuilder<AgiPulsDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString())
            .Options);

    private static StartListController CreateController(AgiPulsDbContext db, Guid organizerId)
    {
        var controller = new StartListController(db);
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

    private static async Task<Guid> SeedCompetitionAsync(AgiPulsDbContext db, Guid organizerId)
    {
        var competition = new Competition
        {
            OrganizerId = organizerId,
            Name = "Club Championship",
            Location = "Malmö",
            Date = new DateOnly(2027, 5, 1),
            ContactEmail = "admin@example.com",
        };

        db.Competitions.Add(competition);
        await db.SaveChangesAsync();

        return competition.Id;
    }

    private static async Task<Guid> SeedClassAsync(
        AgiPulsDbContext db, Guid competitionId, ClassStatus status = ClassStatus.Draft)
    {
        var classEntity = new Class
        {
            CompetitionId = competitionId,
            Type = ClassType.A,
            Level = ClassLevel.Blabar,
            SizeCategory = SizeCategory.M,
            RuleSetId = Guid.NewGuid(),
            Status = status,
        };

        db.Classes.Add(classEntity);
        await db.SaveChangesAsync();

        return classEntity.Id;
    }

    private static async Task<Guid> SeedEntryAsync(AgiPulsDbContext db, Guid classId, string dogName)
    {
        var handler = new Handler { Name = "Anna Andersson", Email = "anna@example.com" };
        var dog = new Dog { Name = dogName, Breed = "Border Collie", DateOfBirth = new DateOnly(2022, 6, 5), HandlerId = handler.Id };
        var entry = new Entry { DogId = dog.Id, ClassId = classId };

        db.Handlers.Add(handler);
        db.Dogs.Add(dog);
        db.Entries.Add(entry);
        await db.SaveChangesAsync();

        return entry.Id;
    }

    [Fact]
    public async Task Generate_AssignsStartNumbersOneToNWithNoGapsOrDuplicates()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var competitionId = await SeedCompetitionAsync(db, organizerId);
        var classId = await SeedClassAsync(db, competitionId);
        await SeedEntryAsync(db, classId, "Rex");
        await SeedEntryAsync(db, classId, "Buster");
        await SeedEntryAsync(db, classId, "Alfa");

        var controller = CreateController(db, organizerId);
        var result = await controller.Generate(classId);

        var dtos = Assert.IsAssignableFrom<IEnumerable<StartListController.StartListEntryDto>>(result.Value).ToList();
        Assert.Equal(3, dtos.Count);
        Assert.Equal([1, 2, 3], dtos.Select(d => d.StartNumber).OrderBy(n => n));

        var startNumbers = db.Entries.Where(e => e.ClassId == classId).Select(e => e.StartNumber).ToList();
        Assert.Equal([1, 2, 3], startNumbers.OrderBy(n => n));
    }

    [Fact]
    public async Task Generate_ReturnsEntriesOrderedByTheNewStartNumber()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var competitionId = await SeedCompetitionAsync(db, organizerId);
        var classId = await SeedClassAsync(db, competitionId);
        await SeedEntryAsync(db, classId, "Rex");
        await SeedEntryAsync(db, classId, "Buster");

        var controller = CreateController(db, organizerId);
        var result = await controller.Generate(classId);

        var dtos = Assert.IsAssignableFrom<IEnumerable<StartListController.StartListEntryDto>>(result.Value).ToList();
        Assert.Equal(dtos.Select(d => d.StartNumber), dtos.Select(d => d.StartNumber).OrderBy(n => n));
    }

    [Fact]
    public async Task Generate_WithNoEntries_ReturnsEmptyList()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var competitionId = await SeedCompetitionAsync(db, organizerId);
        var classId = await SeedClassAsync(db, competitionId);

        var controller = CreateController(db, organizerId);
        var result = await controller.Generate(classId);

        var dtos = Assert.IsAssignableFrom<IEnumerable<StartListController.StartListEntryDto>>(result.Value).ToList();
        Assert.Empty(dtos);
    }

    [Theory]
    [InlineData(ClassStatus.StartListPublished)]
    [InlineData(ClassStatus.Started)]
    [InlineData(ClassStatus.Finished)]
    public async Task Generate_WhenClassIsNotDraft_ReturnsConflict(ClassStatus status)
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var competitionId = await SeedCompetitionAsync(db, organizerId);
        var classId = await SeedClassAsync(db, competitionId, status);
        await SeedEntryAsync(db, classId, "Rex");

        var controller = CreateController(db, organizerId);
        var result = await controller.Generate(classId);

        Assert.IsType<ConflictObjectResult>(result.Result);
        Assert.Null((await db.Entries.SingleAsync(e => e.ClassId == classId)).StartNumber);
    }

    [Fact]
    public async Task Generate_WhenOrganizerDoesNotOwnCompetition_ReturnsNotFound()
    {
        using var db = CreateDb();
        var competitionId = await SeedCompetitionAsync(db, Guid.NewGuid());
        var classId = await SeedClassAsync(db, competitionId);

        var controller = CreateController(db, Guid.NewGuid());
        var result = await controller.Generate(classId);

        Assert.IsType<NotFoundResult>(result.Result);
    }

    [Fact]
    public async Task Generate_WhenClassDoesNotExist_ReturnsNotFound()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        await SeedCompetitionAsync(db, organizerId);

        var controller = CreateController(db, organizerId);
        var result = await controller.Generate(Guid.NewGuid());

        Assert.IsType<NotFoundResult>(result.Result);
    }

    [Fact]
    public async Task Get_ReturnsEntriesOrderedByStartNumber()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var competitionId = await SeedCompetitionAsync(db, organizerId);
        var classId = await SeedClassAsync(db, competitionId);
        var rexId = await SeedEntryAsync(db, classId, "Rex");
        var busterId = await SeedEntryAsync(db, classId, "Buster");

        (await db.Entries.SingleAsync(e => e.Id == rexId)).StartNumber = 2;
        (await db.Entries.SingleAsync(e => e.Id == busterId)).StartNumber = 1;
        await db.SaveChangesAsync();

        var controller = CreateController(db, organizerId);
        var result = await controller.Get(classId);

        var dtos = Assert.IsAssignableFrom<IEnumerable<StartListController.StartListEntryDto>>(result.Value).ToList();
        Assert.Equal(["Buster", "Rex"], dtos.Select(d => d.DogName));
    }

    [Fact]
    public async Task Get_WhenOrganizerDoesNotOwnCompetition_ReturnsNotFound()
    {
        using var db = CreateDb();
        var competitionId = await SeedCompetitionAsync(db, Guid.NewGuid());
        var classId = await SeedClassAsync(db, competitionId);

        var controller = CreateController(db, Guid.NewGuid());
        var result = await controller.Get(classId);

        Assert.IsType<NotFoundResult>(result.Result);
    }

    [Fact]
    public async Task Get_WhenClassDoesNotExist_ReturnsNotFound()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        await SeedCompetitionAsync(db, organizerId);

        var controller = CreateController(db, organizerId);
        var result = await controller.Get(Guid.NewGuid());

        Assert.IsType<NotFoundResult>(result.Result);
    }
}
