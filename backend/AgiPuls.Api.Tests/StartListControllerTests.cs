using System.Security.Claims;
using AgiPuls.Api.Controllers;
using AgiPuls.Api.Data;
using AgiPuls.Api.Models;
using AgiPuls.Api.Ordering;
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

    private static async Task<Guid> SeedCompetitionAsync(AgiPulsDbContext db, Guid organizerId, string name = "Club Championship")
    {
        var competition = new Competition
        {
            OrganizerId = organizerId,
            Name = name,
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

    private static async Task<Guid> SeedEntryAsync(
        AgiPulsDbContext db, Guid classId, string dogName, string email = "anna@example.com")
    {
        var handler = new Handler { Name = "Anna Andersson", Email = email };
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

        var dto = Assert.IsType<StartListController.StartListDto>(result.Value);
        Assert.Equal(3, dto.Entries.Count);
        Assert.Equal([1, 2, 3], dto.Entries.Select(e => e.StartNumber).OrderBy(n => n));

        var startNumbers = db.Entries.Where(e => e.ClassId == classId).Select(e => e.StartNumber).ToList();
        Assert.Equal([1, 2, 3], startNumbers.OrderBy(n => n));
    }

    [Fact]
    public async Task Generate_LeavesAStruckEntryOutOfTheDrawAndWithoutNumbers()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var competitionId = await SeedCompetitionAsync(db, organizerId);
        var classId = await SeedClassAsync(db, competitionId);
        await SeedEntryAsync(db, classId, "Rex");
        await SeedEntryAsync(db, classId, "Buster");
        var struckId = await SeedEntryAsync(db, classId, "Alfa");
        var struck = await db.Entries.SingleAsync(e => e.Id == struckId);
        struck.IsStruck = true;
        await db.SaveChangesAsync();

        var result = await CreateController(db, organizerId).Generate(classId);

        Assert.Equal([1, 2], db.Entries.Where(e => !e.IsStruck).Select(e => e.StartNumber).OrderBy(n => n));
        struck = await db.Entries.SingleAsync(e => e.Id == struckId);
        Assert.Null(struck.StartNumber);
        Assert.Null(struck.RunningOrder);
        var last = result.Value!.Entries.Last();
        Assert.Equal((struckId, true), (last.EntryId, last.IsStruck));
    }

    [Fact]
    public async Task Generate_StartsTheRunningOrderOutEqualToTheStartNumbers()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var competitionId = await SeedCompetitionAsync(db, organizerId);
        var classId = await SeedClassAsync(db, competitionId);
        await SeedEntryAsync(db, classId, "Rex");
        await SeedEntryAsync(db, classId, "Buster");
        await SeedEntryAsync(db, classId, "Alfa");

        var controller = CreateController(db, organizerId);
        await controller.Generate(classId);

        var entries = await db.Entries.Where(e => e.ClassId == classId).ToListAsync();
        Assert.All(entries, e => Assert.Equal(e.StartNumber, e.RunningOrder));
    }

    [Fact]
    public async Task Generate_PutsOneHandlersDogsAsFarApartAsTheClassAllows()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var competitionId = await SeedCompetitionAsync(db, organizerId);
        var classId = await SeedClassAsync(db, competitionId);
        await SeedEntryAsync(db, classId, "Rex");
        await SeedEntryAsync(db, classId, "Buster");
        await SeedEntryAsync(db, classId, "Alfa", "bo@example.com");
        await SeedEntryAsync(db, classId, "Bella", "cia@example.com");
        await SeedEntryAsync(db, classId, "Molly", "dan@example.com");

        var controller = CreateController(db, organizerId);
        var result = await controller.Generate(classId);

        var dto = Assert.IsType<StartListController.StartListDto>(result.Value);
        var annas = dto.Entries.Where(e => e.DogName is "Rex" or "Buster").Select(e => e.StartNumber);
        Assert.Equal([1, 5], annas);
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

        var dto = Assert.IsType<StartListController.StartListDto>(result.Value);
        Assert.Equal(dto.Entries.Select(e => e.StartNumber), dto.Entries.Select(e => e.StartNumber).OrderBy(n => n));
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

        var dto = Assert.IsType<StartListController.StartListDto>(result.Value);
        Assert.Empty(dto.Entries);
    }

    // Drawing an empty class numbers nothing, so it never counts as drawn and can be drawn again harmlessly (#278).
    [Fact]
    public async Task Generate_WithNoEntriesTwice_IsHarmless()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var competitionId = await SeedCompetitionAsync(db, organizerId);
        var classId = await SeedClassAsync(db, competitionId);
        var controller = CreateController(db, organizerId);

        await controller.Generate(classId);
        var second = await controller.Generate(classId);

        Assert.Empty(Assert.IsType<StartListController.StartListDto>(second.Value).Entries);
        Assert.Empty(db.Entries);
        Assert.Equal(ClassStatus.Draft, (await db.Classes.SingleAsync(c => c.Id == classId)).Status);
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
    public async Task Get_ReturnsEntriesInRunningOrderAndKeepsTheirStartNumbers()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var competitionId = await SeedCompetitionAsync(db, organizerId);
        var classId = await SeedClassAsync(db, competitionId);
        var rexId = await SeedEntryAsync(db, classId, "Rex");
        var busterId = await SeedEntryAsync(db, classId, "Buster");

        var rex = await db.Entries.SingleAsync(e => e.Id == rexId);
        var buster = await db.Entries.SingleAsync(e => e.Id == busterId);
        (rex.StartNumber, rex.RunningOrder) = (1, 2);
        (buster.StartNumber, buster.RunningOrder) = (2, 1);
        await db.SaveChangesAsync();

        var controller = CreateController(db, organizerId);
        var result = await controller.Get(classId);

        var dto = Assert.IsType<StartListController.StartListDto>(result.Value);
        Assert.Equal(["Buster", "Rex"], dto.Entries.Select(e => e.DogName));
        Assert.Equal([2, 1], dto.Entries.Select(e => e.StartNumber));
    }

    [Fact]
    public async Task Get_IncludesClassAndCompetitionInfo()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var competitionId = await SeedCompetitionAsync(db, organizerId, "Club Championship");
        var classId = await SeedClassAsync(db, competitionId);

        var controller = CreateController(db, organizerId);
        var result = await controller.Get(classId);

        var dto = Assert.IsType<StartListController.StartListDto>(result.Value);
        Assert.Equal("Club Championship", dto.ClassInfo.CompetitionName);
        Assert.Equal(ClassType.A, dto.ClassInfo.Type);
        Assert.Equal(ClassLevel.Blabar, dto.ClassInfo.Level);
        Assert.Equal(SizeCategory.M, dto.ClassInfo.SizeCategory);
        Assert.Equal(ClassStatus.Draft, dto.ClassInfo.Status);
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

    [Fact]
    public async Task Publish_SetsStatusToStartListPublished()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var competitionId = await SeedCompetitionAsync(db, organizerId);
        var classId = await SeedClassAsync(db, competitionId);
        var entryId = await SeedEntryAsync(db, classId, "Rex");
        (await db.Entries.SingleAsync(e => e.Id == entryId)).StartNumber = 1;
        await db.SaveChangesAsync();

        var controller = CreateController(db, organizerId);
        var result = await controller.Publish(classId);

        var dto = Assert.IsType<StartListController.StartListDto>(result.Value);
        Assert.Equal(ClassStatus.StartListPublished, dto.ClassInfo.Status);
        Assert.Equal(ClassStatus.StartListPublished, (await db.Classes.SingleAsync(c => c.Id == classId)).Status);
    }

    // A class with no entries can still be drawn and published, so the secretariat can close it out (#173).
    [Fact]
    public async Task Publish_WithNoEntries_PublishesTheClass()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var competitionId = await SeedCompetitionAsync(db, organizerId);
        var classId = await SeedClassAsync(db, competitionId);

        var result = await CreateController(db, organizerId).Publish(classId);

        var dto = Assert.IsType<StartListController.StartListDto>(result.Value);
        Assert.Equal(ClassStatus.StartListPublished, dto.ClassInfo.Status);
        Assert.Empty(dto.Entries);
        Assert.Equal(ClassStatus.StartListPublished, (await db.Classes.SingleAsync(c => c.Id == classId)).Status);
    }

    private static async Task<(StartListController Controller, Guid ClassId)> SeedNumberedClassAsync(AgiPulsDbContext db)
    {
        var organizerId = Guid.NewGuid();
        var competitionId = await SeedCompetitionAsync(db, organizerId);
        var classId = await SeedClassAsync(db, competitionId);
        var entryId = await SeedEntryAsync(db, classId, "Rex");
        (await db.Entries.SingleAsync(e => e.Id == entryId)).StartNumber = 1;
        await db.SaveChangesAsync();

        return (CreateController(db, organizerId), classId);
    }

    [Fact]
    public async Task Publish_WithoutAwardSettings_PublishesAndLeavesThemUnset()
    {
        using var db = CreateDb();
        var (controller, classId) = await SeedNumberedClassAsync(db);

        var result = await controller.Publish(classId);

        var dto = Assert.IsType<StartListController.StartListDto>(result.Value);
        Assert.Equal(AwardSetting.Unset, dto.ClassInfo.Prize);
        Assert.Equal(AwardSetting.Unset, dto.ClassInfo.Rosette);
    }

    [Fact]
    public async Task Publish_SavesTheAwardSettings()
    {
        using var db = CreateDb();
        var (controller, classId) = await SeedNumberedClassAsync(db);
        var prize = new AwardSetting(AwardRule.Count, 4, true);
        var rosette = new AwardSetting(AwardRule.AllFinished, null, false);

        var result = await controller.Publish(classId, new StartListController.PublishStartListRequest(prize, rosette));

        var dto = Assert.IsType<StartListController.StartListDto>(result.Value);
        Assert.Equal(prize, dto.ClassInfo.Prize);
        Assert.Equal(rosette, dto.ClassInfo.Rosette);
        var saved = await db.Classes.AsNoTracking().SingleAsync(c => c.Id == classId);
        Assert.Equal(prize, saved.Prize);
        Assert.Equal(rosette, saved.Rosette);
    }

    [Fact]
    public async Task Publish_DecliningOneSetting_StillSavesTheOther()
    {
        using var db = CreateDb();
        var (controller, classId) = await SeedNumberedClassAsync(db);
        var rosette = new AwardSetting(AwardRule.Top3, null, true);

        await controller.Publish(classId, new StartListController.PublishStartListRequest(AwardSetting.Unset, rosette));

        var saved = await db.Classes.AsNoTracking().SingleAsync(c => c.Id == classId);
        Assert.Equal(AwardSetting.Unset, saved.Prize);
        Assert.Equal(rosette, saved.Rosette);
    }

    [Fact]
    public async Task Publish_WithoutAwardSettings_KeepsOnesAlreadySet()
    {
        using var db = CreateDb();
        var (controller, classId) = await SeedNumberedClassAsync(db);
        var prize = new AwardSetting(AwardRule.Top3, null, false);
        (await db.Classes.SingleAsync(c => c.Id == classId)).Prize = prize;
        await db.SaveChangesAsync();

        await controller.Publish(classId, new StartListController.PublishStartListRequest(null, null));

        Assert.Equal(prize, (await db.Classes.AsNoTracking().SingleAsync(c => c.Id == classId)).Prize);
    }

    [Theory]
    [InlineData(true, AwardRule.Top3)]
    [InlineData(false, null)]
    public async Task Publish_GivesTheOtherClassesOfTheSameLevelTheRuleOnlyWhenAsked(bool apply, AwardRule? expected)
    {
        using var db = CreateDb();
        var (controller, classId) = await SeedNumberedClassAsync(db);
        var competitionId = (await db.Classes.SingleAsync(c => c.Id == classId)).CompetitionId;
        var sameLevel = await SeedClassAsync(db, competitionId);
        var hallon = await SeedClassAsync(db, competitionId);
        (await db.Classes.SingleAsync(c => c.Id == hallon)).Level = ClassLevel.Hallon;
        await db.SaveChangesAsync();
        var top3 = new AwardSetting(AwardRule.Top3, null, false);

        await controller.Publish(classId, new StartListController.PublishStartListRequest(top3, null, apply));

        Assert.Equal(expected, (await db.Classes.AsNoTracking().SingleAsync(c => c.Id == sameLevel)).PrizeRule);
        Assert.Null((await db.Classes.AsNoTracking().SingleAsync(c => c.Id == hallon)).PrizeRule);
        Assert.Equal(AwardRule.Top3, (await db.Classes.AsNoTracking().SingleAsync(c => c.Id == classId)).PrizeRule);
    }

    [Fact]
    public async Task Publish_WithAnInvalidAwardSetting_DoesNotSpreadItEither()
    {
        using var db = CreateDb();
        var (controller, classId) = await SeedNumberedClassAsync(db);
        var competitionId = (await db.Classes.SingleAsync(c => c.Id == classId)).CompetitionId;
        var sameLevel = await SeedClassAsync(db, competitionId);
        var invalid = new AwardSetting(AwardRule.Top3, 3, false);

        var result = await controller.Publish(classId, new StartListController.PublishStartListRequest(invalid, null, true));

        Assert.IsType<BadRequestObjectResult>(result.Result);
        Assert.Null((await db.Classes.AsNoTracking().SingleAsync(c => c.Id == sameLevel)).PrizeRule);
    }

    [Fact]
    public async Task Publish_WithAnInvalidAwardSetting_ReturnsBadRequestAndPublishesNothing()
    {
        using var db = CreateDb();
        var (controller, classId) = await SeedNumberedClassAsync(db);
        var invalid = new AwardSetting(AwardRule.Count, null, false);

        var result = await controller.Publish(classId, new StartListController.PublishStartListRequest(null, invalid));

        Assert.IsType<BadRequestObjectResult>(result.Result);
        Assert.Equal(ClassStatus.Draft, (await db.Classes.AsNoTracking().SingleAsync(c => c.Id == classId)).Status);
    }

    [Fact]
    public async Task Publish_NumbersAStruckEntryWithoutNumbersLast()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var competitionId = await SeedCompetitionAsync(db, organizerId);
        var classId = await SeedClassAsync(db, competitionId);
        var numbered = await SeedEntryAsync(db, classId, "Rex");
        var struckId = await SeedEntryAsync(db, classId, "Fido");
        var rex = await db.Entries.SingleAsync(e => e.Id == numbered);
        (rex.StartNumber, rex.RunningOrder) = (4, 7);
        (await db.Entries.SingleAsync(e => e.Id == struckId)).IsStruck = true;
        await db.SaveChangesAsync();

        var result = await CreateController(db, organizerId).Publish(classId);

        Assert.IsType<StartListController.StartListDto>(result.Value);
        var struck = await db.Entries.SingleAsync(e => e.Id == struckId);
        Assert.Equal((5, 8), (struck.StartNumber, struck.RunningOrder));
    }

    [Fact]
    public async Task Move_AfterAStruckEntryWasLeftOutOfTheDraw_KeepsEveryEntryNumbered()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var competitionId = await SeedCompetitionAsync(db, organizerId);
        var classId = await SeedClassAsync(db, competitionId);
        await SeedEntryAsync(db, classId, "Rex");
        await SeedEntryAsync(db, classId, "Buster");
        var struckId = await SeedEntryAsync(db, classId, "Alfa");
        (await db.Entries.SingleAsync(e => e.Id == struckId)).IsStruck = true;
        await db.SaveChangesAsync();
        var controller = CreateController(db, organizerId);
        await controller.Generate(classId);
        await controller.Publish(classId);
        var first = await db.Entries.SingleAsync(e => e.ClassId == classId && e.RunningOrder == 1);

        await controller.Move(classId, new MoveEntryRequest(first.Id, 3));

        var entries = await db.Entries.Where(e => e.ClassId == classId).ToListAsync();
        Assert.All(entries, e => Assert.NotNull(e.StartNumber));
        Assert.Equal([1, 2, 3], entries.Select(e => e.RunningOrder!.Value).OrderBy(n => n));
    }

    [Fact]
    public async Task Publish_WhenStartOrderHasNotBeenGenerated_ReturnsConflict()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var competitionId = await SeedCompetitionAsync(db, organizerId);
        var classId = await SeedClassAsync(db, competitionId);
        await SeedEntryAsync(db, classId, "Rex");

        var controller = CreateController(db, organizerId);
        var result = await controller.Publish(classId);

        Assert.IsType<ConflictObjectResult>(result.Result);
        Assert.Equal(ClassStatus.Draft, (await db.Classes.SingleAsync(c => c.Id == classId)).Status);
    }

    [Theory]
    [InlineData(ClassStatus.StartListPublished)]
    [InlineData(ClassStatus.Started)]
    [InlineData(ClassStatus.Finished)]
    public async Task Publish_WhenClassIsNotDraft_ReturnsConflict(ClassStatus status)
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var competitionId = await SeedCompetitionAsync(db, organizerId);
        var classId = await SeedClassAsync(db, competitionId, status);

        var controller = CreateController(db, organizerId);
        var result = await controller.Publish(classId);

        Assert.IsType<ConflictObjectResult>(result.Result);
        Assert.Equal(status, (await db.Classes.SingleAsync(c => c.Id == classId)).Status);
    }

    [Fact]
    public async Task Publish_WhenOrganizerDoesNotOwnCompetition_ReturnsNotFound()
    {
        using var db = CreateDb();
        var competitionId = await SeedCompetitionAsync(db, Guid.NewGuid());
        var classId = await SeedClassAsync(db, competitionId);

        var controller = CreateController(db, Guid.NewGuid());
        var result = await controller.Publish(classId);

        Assert.IsType<NotFoundResult>(result.Result);
    }

    [Fact]
    public async Task Publish_WhenClassDoesNotExist_ReturnsNotFound()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        await SeedCompetitionAsync(db, organizerId);

        var controller = CreateController(db, organizerId);
        var result = await controller.Publish(Guid.NewGuid());

        Assert.IsType<NotFoundResult>(result.Result);
    }

    [Fact]
    public async Task ListForCompetition_ReturnsEveryClassOfTheCompetitionWithItsOwnEntries()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var competitionId = await SeedCompetitionAsync(db, organizerId);
        var draftId = await SeedClassAsync(db, competitionId);
        var publishedId = await SeedClassAsync(db, competitionId, ClassStatus.StartListPublished);
        await SeedEntryAsync(db, draftId, "Rex");
        await SeedEntryAsync(db, publishedId, "Buster");
        var otherCompetitionId = await SeedCompetitionAsync(db, organizerId, "Another one");
        await SeedEntryAsync(db, await SeedClassAsync(db, otherCompetitionId), "Alfa");

        var controller = CreateController(db, organizerId);
        var result = await controller.ListForCompetition(competitionId);

        var lists = Assert.IsType<List<StartListController.CompetitionStartListDto>>(result.Value);
        Assert.Equal(2, lists.Count);
        var draft = lists.Single(l => l.ClassId == draftId);
        Assert.Equal(ClassStatus.Draft, draft.ClassInfo.Status);
        Assert.Equal("Club Championship", draft.ClassInfo.CompetitionName);
        Assert.Equal("Rex", Assert.Single(draft.Entries).DogName);
        Assert.Equal("Buster", Assert.Single(lists.Single(l => l.ClassId == publishedId).Entries).DogName);
    }

    [Fact]
    public async Task ListForCompetition_CarriesTheDateAndTheCourseLengthAndReferenceTimeWhenKnown()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var competitionId = await SeedCompetitionAsync(db, organizerId);
        var knownId = await SeedClassAsync(db, competitionId);
        await SeedClassAsync(db, competitionId);
        var known = await db.Classes.FindAsync(knownId);
        known!.CourseLength = 150;
        known.ReferenceTime = 40.5m;
        known.ReferenceTimeConfirmed = true;
        known.SizeCategory = SizeCategory.S;
        await db.SaveChangesAsync();

        var controller = CreateController(db, organizerId);
        var result = await controller.ListForCompetition(competitionId);

        var lists = result.Value!;
        Assert.All(lists, l => Assert.Equal(new DateOnly(2027, 5, 1), l.ClassInfo.CompetitionDate));
        var withValues = lists.Single(l => l.ClassId == knownId);
        Assert.Equal(150, withValues.ClassInfo.CourseLength);
        Assert.Equal(40.5m, withValues.ClassInfo.ReferenceTime);
        Assert.True(withValues.ClassInfo.ReferenceTimeConfirmed);
        var without = lists.Single(l => l.ClassId != knownId);
        Assert.Null(without.ClassInfo.CourseLength);
        Assert.Null(without.ClassInfo.ReferenceTime);
        Assert.False(without.ClassInfo.ReferenceTimeConfirmed);
    }

    [Fact]
    public async Task ListForCompetition_OrdersClassesByTypeThenLevelThenSize()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var competitionId = await SeedCompetitionAsync(db, organizerId);

        Class NewClass(ClassType type, ClassLevel level, SizeCategory size) => new()
        {
            CompetitionId = competitionId,
            Type = type,
            Level = level,
            SizeCategory = size,
            RuleSetId = Guid.NewGuid(),
        };

        db.Classes.AddRange(
            NewClass(ClassType.B, ClassLevel.Blabar, SizeCategory.XS),
            NewClass(ClassType.A, ClassLevel.Hoppklass, SizeCategory.XS),
            NewClass(ClassType.A, ClassLevel.Blabar, SizeCategory.L),
            NewClass(ClassType.A, ClassLevel.Blabar, SizeCategory.S));
        await db.SaveChangesAsync();

        var controller = CreateController(db, organizerId);
        var result = await controller.ListForCompetition(competitionId);

        Assert.Equal(
            [
                (ClassType.A, ClassLevel.Blabar, SizeCategory.S),
                (ClassType.A, ClassLevel.Blabar, SizeCategory.L),
                (ClassType.A, ClassLevel.Hoppklass, SizeCategory.XS),
                (ClassType.B, ClassLevel.Blabar, SizeCategory.XS),
            ],
            result.Value!.Select(l => (l.ClassInfo.Type, l.ClassInfo.Level, l.ClassInfo.SizeCategory)));
    }

    [Fact]
    public async Task ListForCompetition_WhenOrganizerDoesNotOwnCompetition_ReturnsNotFound()
    {
        using var db = CreateDb();
        var competitionId = await SeedCompetitionAsync(db, Guid.NewGuid());

        var controller = CreateController(db, Guid.NewGuid());
        var result = await controller.ListForCompetition(competitionId);

        Assert.IsType<NotFoundResult>(result.Result);
    }
}
