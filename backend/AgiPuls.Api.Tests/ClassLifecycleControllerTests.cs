using System.Security.Claims;
using AgiPuls.Api.Controllers;
using AgiPuls.Api.Data;
using AgiPuls.Api.Models;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace AgiPuls.Api.Tests;

public class ClassLifecycleControllerTests
{
    private static AgiPulsDbContext CreateDb() =>
        new(new DbContextOptionsBuilder<AgiPulsDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString())
            .Options);

    private static ClassLifecycleController CreateController(AgiPulsDbContext db, Guid organizerId)
    {
        var controller = new ClassLifecycleController(db);
        var user = new ClaimsPrincipal(new ClaimsIdentity(
        [
            new Claim(ClaimTypes.Role, "Secretary"),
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
        AgiPulsDbContext db, Guid competitionId, ClassStatus status = ClassStatus.StartListPublished)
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
        var entry = new Entry { DogId = dog.Id, ClassId = classId, StartNumber = 1 };

        db.Handlers.Add(handler);
        db.Dogs.Add(dog);
        db.Entries.Add(entry);
        await db.SaveChangesAsync();

        return entry.Id;
    }

    [Fact]
    public async Task Start_SetsCourseLengthReferenceTimeAndStatus()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var competitionId = await SeedCompetitionAsync(db, organizerId);
        var classId = await SeedClassAsync(db, competitionId);

        var controller = CreateController(db, organizerId);
        var result = await controller.Start(classId, new ClassLifecycleController.StartClassRequest(120, 35.5m));

        var dto = Assert.IsType<ClassesController.ClassDto>(result.Value);
        Assert.Equal(ClassStatus.Started, dto.Status);
        Assert.Equal(120, dto.CourseLength);
        Assert.Equal(35.5m, dto.ReferenceTime);

        var classEntity = await db.Classes.SingleAsync(c => c.Id == classId);
        Assert.Equal(ClassStatus.Started, classEntity.Status);
        Assert.Equal(120, classEntity.CourseLength);
        Assert.Equal(35.5m, classEntity.ReferenceTime);
    }

    [Fact]
    public async Task Start_BulkCreatesResultsAsPresentForEveryEntry()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var competitionId = await SeedCompetitionAsync(db, organizerId);
        var classId = await SeedClassAsync(db, competitionId);
        var rexId = await SeedEntryAsync(db, classId, "Rex");
        var busterId = await SeedEntryAsync(db, classId, "Buster");

        var controller = CreateController(db, organizerId);
        await controller.Start(classId, new ClassLifecycleController.StartClassRequest(120, 35.5m));

        var results = await db.Results.ToListAsync();
        Assert.Equal(2, results.Count);
        Assert.All(results, r => Assert.Equal(AttendanceStatus.Present, r.AttendanceStatus));
        Assert.Contains(results, r => r.EntryId == rexId);
        Assert.Contains(results, r => r.EntryId == busterId);
    }

    [Fact]
    public async Task Start_WithNoEntries_StillTransitionsStatusAndCreatesNoResults()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var competitionId = await SeedCompetitionAsync(db, organizerId);
        var classId = await SeedClassAsync(db, competitionId);

        var controller = CreateController(db, organizerId);
        var result = await controller.Start(classId, new ClassLifecycleController.StartClassRequest(120, 35.5m));

        var dto = Assert.IsType<ClassesController.ClassDto>(result.Value);
        Assert.Equal(ClassStatus.Started, dto.Status);
        Assert.Empty(await db.Results.ToListAsync());
    }

    [Theory]
    [InlineData(ClassStatus.Draft)]
    [InlineData(ClassStatus.Started)]
    [InlineData(ClassStatus.Finished)]
    public async Task Start_WhenClassIsNotStartListPublished_ReturnsConflict(ClassStatus status)
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var competitionId = await SeedCompetitionAsync(db, organizerId);
        var classId = await SeedClassAsync(db, competitionId, status);
        await SeedEntryAsync(db, classId, "Rex");

        var controller = CreateController(db, organizerId);
        var result = await controller.Start(classId, new ClassLifecycleController.StartClassRequest(120, 35.5m));

        Assert.IsType<ConflictObjectResult>(result.Result);
        Assert.Equal(status, (await db.Classes.SingleAsync(c => c.Id == classId)).Status);
        Assert.Empty(await db.Results.ToListAsync());
    }

    [Theory]
    [InlineData(0, 35.5)]
    [InlineData(-10, 35.5)]
    [InlineData(120, 0)]
    [InlineData(120, -1)]
    public async Task Start_WithNonPositiveCourseLengthOrReferenceTime_ReturnsBadRequest(int courseLength, decimal referenceTime)
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var competitionId = await SeedCompetitionAsync(db, organizerId);
        var classId = await SeedClassAsync(db, competitionId);

        var controller = CreateController(db, organizerId);
        var result = await controller.Start(classId, new ClassLifecycleController.StartClassRequest(courseLength, referenceTime));

        Assert.IsType<BadRequestObjectResult>(result.Result);
        Assert.Equal(ClassStatus.StartListPublished, (await db.Classes.SingleAsync(c => c.Id == classId)).Status);
        Assert.Empty(await db.Results.ToListAsync());
    }

    [Fact]
    public async Task Start_WhenOrganizerDoesNotOwnCompetition_ReturnsNotFound()
    {
        using var db = CreateDb();
        var competitionId = await SeedCompetitionAsync(db, Guid.NewGuid());
        var classId = await SeedClassAsync(db, competitionId);

        var controller = CreateController(db, Guid.NewGuid());
        var result = await controller.Start(classId, new ClassLifecycleController.StartClassRequest(120, 35.5m));

        Assert.IsType<NotFoundResult>(result.Result);
    }

    [Fact]
    public async Task Start_WhenClassDoesNotExist_ReturnsNotFound()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        await SeedCompetitionAsync(db, organizerId);

        var controller = CreateController(db, organizerId);
        var result = await controller.Start(Guid.NewGuid(), new ClassLifecycleController.StartClassRequest(120, 35.5m));

        Assert.IsType<NotFoundResult>(result.Result);
    }
}
