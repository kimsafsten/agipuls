using System.Security.Claims;
using AgiPuls.Api.Controllers;
using AgiPuls.Api.Data;
using AgiPuls.Api.Models;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace AgiPuls.Api.Tests;

public class ClassAwardsControllerTests
{
    private static readonly AwardSetting Top3 = new(AwardRule.Top3, null, false);
    private static readonly AwardSetting AllClear = new(AwardRule.AllClear, null, false);
    private static readonly AwardSetting FiveClear = new(AwardRule.Count, 5, true);

    private static AgiPulsDbContext CreateDb() =>
        new(new DbContextOptionsBuilder<AgiPulsDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString())
            .Options);

    private static ClassAwardsController CreateController(AgiPulsDbContext db, Guid organizerId)
    {
        var controller = new ClassAwardsController(db);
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

    private static async Task<(Guid OrganizerId, Class Class)> SeedClassAsync(
        AgiPulsDbContext db, ClassStatus status, AwardSetting? prize = null, AwardSetting? rosette = null)
    {
        var organizerId = Guid.NewGuid();
        var competition = new Competition
        {
            OrganizerId = organizerId,
            Name = "Club Championship",
            Location = "Malmö",
            Date = new DateOnly(2027, 5, 1),
            ContactEmail = "admin@example.com",
        };
        var classEntity = new Class
        {
            CompetitionId = competition.Id,
            RuleSetId = Guid.NewGuid(),
            Status = status,
            Prize = prize ?? AwardSetting.Unset,
            Rosette = rosette ?? AwardSetting.Unset,
        };
        db.Competitions.Add(competition);
        db.Classes.Add(classEntity);
        await db.SaveChangesAsync();

        return (organizerId, classEntity);
    }

    [Fact]
    public void Controller_is_for_admins_only()
    {
        var authorize = typeof(ClassAwardsController).GetCustomAttributes(typeof(AuthorizeAttribute), inherit: true)
            .Cast<AuthorizeAttribute>().Single();

        Assert.Equal("Admin", authorize.Roles);
    }

    [Theory]
    [InlineData(ClassStatus.Draft)]
    [InlineData(ClassStatus.StartListPublished)]
    [InlineData(ClassStatus.Started)]
    public async Task Set_SavesBothSettings(ClassStatus status)
    {
        using var db = CreateDb();
        var (organizerId, classEntity) = await SeedClassAsync(db, status);

        var result = await CreateController(db, organizerId)
            .Set(classEntity.Id, new ClassAwardsController.SetAwardsRequest(Top3, FiveClear, false));

        Assert.Equal(new ClassAwardsController.ClassAwardsDto(Top3, FiveClear), result.Value);
        var saved = await db.Classes.AsNoTracking().SingleAsync(c => c.Id == classEntity.Id);
        Assert.Equal(Top3, saved.Prize);
        Assert.Equal(FiveClear, saved.Rosette);
    }

    [Fact]
    public async Task Set_CanTakeASettingAwayAgain()
    {
        using var db = CreateDb();
        var (organizerId, classEntity) = await SeedClassAsync(db, ClassStatus.StartListPublished, Top3, Top3);

        await CreateController(db, organizerId)
            .Set(classEntity.Id, new ClassAwardsController.SetAwardsRequest(AwardSetting.Unset, Top3, false));

        var saved = await db.Classes.AsNoTracking().SingleAsync(c => c.Id == classEntity.Id);
        Assert.Equal(AwardSetting.Unset, saved.Prize);
        Assert.Equal(Top3, saved.Rosette);
    }

    [Fact]
    public async Task Set_ForAFinishedClassThatHasNone_NeedsNoAcknowledgement()
    {
        using var db = CreateDb();
        var (organizerId, classEntity) = await SeedClassAsync(db, ClassStatus.Finished);

        var result = await CreateController(db, organizerId)
            .Set(classEntity.Id, new ClassAwardsController.SetAwardsRequest(Top3, AllClear, false));

        Assert.NotNull(result.Value);
        Assert.Equal(Top3, (await db.Classes.AsNoTracking().SingleAsync(c => c.Id == classEntity.Id)).Prize);
    }

    [Fact]
    public async Task Set_ChangingASettingOfAFinishedClass_NeedsAcknowledgement()
    {
        using var db = CreateDb();
        var (organizerId, classEntity) = await SeedClassAsync(db, ClassStatus.Finished, Top3, AllClear);

        var result = await CreateController(db, organizerId)
            .Set(classEntity.Id, new ClassAwardsController.SetAwardsRequest(Top3, FiveClear, false));

        Assert.IsType<ConflictObjectResult>(result.Result);
        Assert.Equal(AllClear, (await db.Classes.AsNoTracking().SingleAsync(c => c.Id == classEntity.Id)).Rosette);
    }

    [Fact]
    public async Task Set_TakingASettingAwayFromAFinishedClass_NeedsAcknowledgement()
    {
        using var db = CreateDb();
        var (organizerId, classEntity) = await SeedClassAsync(db, ClassStatus.Finished, Top3);

        var result = await CreateController(db, organizerId)
            .Set(classEntity.Id, new ClassAwardsController.SetAwardsRequest(AwardSetting.Unset, AwardSetting.Unset, false));

        Assert.IsType<ConflictObjectResult>(result.Result);
    }

    [Fact]
    public async Task Set_ChangingASettingOfAFinishedClass_WorksOnceAcknowledged()
    {
        using var db = CreateDb();
        var (organizerId, classEntity) = await SeedClassAsync(db, ClassStatus.Finished, Top3, AllClear);

        var result = await CreateController(db, organizerId)
            .Set(classEntity.Id, new ClassAwardsController.SetAwardsRequest(FiveClear, AllClear, true));

        Assert.NotNull(result.Value);
        Assert.Equal(FiveClear, (await db.Classes.AsNoTracking().SingleAsync(c => c.Id == classEntity.Id)).Prize);
    }

    [Fact]
    public async Task Set_SendingTheSameSettingsAgain_NeedsNoAcknowledgement()
    {
        using var db = CreateDb();
        var (organizerId, classEntity) = await SeedClassAsync(db, ClassStatus.Finished, Top3, AllClear);

        var result = await CreateController(db, organizerId)
            .Set(classEntity.Id, new ClassAwardsController.SetAwardsRequest(Top3, AllClear, false));

        Assert.NotNull(result.Value);
    }

    [Theory]
    [InlineData(AwardRule.Count, null, false)]
    [InlineData(AwardRule.Count, -2, false)]
    [InlineData(AwardRule.Count, AwardSetting.MaxCount + 1, false)]
    [InlineData(AwardRule.Top3, 3, false)]
    [InlineData(AwardRule.AllFinished, null, true)]
    [InlineData((AwardRule)42, null, false)]
    public async Task Set_WithAnInvalidSetting_ReturnsBadRequest(AwardRule rule, int? count, bool clearOnly)
    {
        using var db = CreateDb();
        var (organizerId, classEntity) = await SeedClassAsync(db, ClassStatus.Draft);
        var invalid = new AwardSetting(rule, count, clearOnly);
        var controller = CreateController(db, organizerId);

        var inPrize = await controller.Set(classEntity.Id, new ClassAwardsController.SetAwardsRequest(invalid, Top3, false));
        var inRosette = await controller.Set(classEntity.Id, new ClassAwardsController.SetAwardsRequest(Top3, invalid, false));

        Assert.IsType<BadRequestObjectResult>(inPrize.Result);
        Assert.IsType<BadRequestObjectResult>(inRosette.Result);
        Assert.Equal(AwardSetting.Unset, (await db.Classes.AsNoTracking().SingleAsync(c => c.Id == classEntity.Id)).Prize);
    }

    private static Class NewClass(
        Guid competitionId, ClassLevel level, ClassType type = ClassType.A, SizeCategory size = SizeCategory.M,
        ClassStatus status = ClassStatus.Draft, string customLevelName = "", AwardSetting? prize = null) => new()
    {
        CompetitionId = competitionId,
        RuleSetId = Guid.NewGuid(),
        Level = level,
        Type = type,
        SizeCategory = size,
        Status = status,
        CustomLevelName = customLevelName,
        Prize = prize ?? AwardSetting.Unset,
    };

    private static async Task<AwardSetting> PrizeOfAsync(AgiPulsDbContext db, Class classEntity) =>
        (await db.Classes.AsNoTracking().SingleAsync(c => c.Id == classEntity.Id)).Prize;

    private static async Task<AwardSetting> RosetteOfAsync(AgiPulsDbContext db, Class classEntity) =>
        (await db.Classes.AsNoTracking().SingleAsync(c => c.Id == classEntity.Id)).Rosette;

    [Fact]
    public async Task Set_WithApplyToSameLevel_GivesEveryClassOfTheLevelInTheCompetitionTheRules()
    {
        using var db = CreateDb();
        var (organizerId, source) = await SeedClassAsync(db, ClassStatus.StartListPublished);
        var otherSize = NewClass(source.CompetitionId, source.Level, size: SizeCategory.L);
        var otherType = NewClass(source.CompetitionId, source.Level, type: ClassType.B, status: ClassStatus.Started);
        db.Classes.AddRange(otherSize, otherType);
        await db.SaveChangesAsync();

        var result = await CreateController(db, organizerId)
            .Set(source.Id, new ClassAwardsController.SetAwardsRequest(Top3, AllClear, false, ApplyToSameLevel: true));

        Assert.Equal(2, result.Value!.SpreadToClasses);
        foreach (var other in new[] { otherSize, otherType })
        {
            Assert.Equal(Top3, await PrizeOfAsync(db, other));
            Assert.Equal(AllClear, await RosetteOfAsync(db, other));
        }
    }

    [Fact]
    public async Task Set_WithApplyToSameLevel_LeavesOtherLevelsAlone()
    {
        using var db = CreateDb();
        var (organizerId, source) = await SeedClassAsync(db, ClassStatus.Draft); // Blåbär
        var hallon = NewClass(source.CompetitionId, ClassLevel.Hallon);
        db.Classes.Add(hallon);
        await db.SaveChangesAsync();

        await CreateController(db, organizerId)
            .Set(source.Id, new ClassAwardsController.SetAwardsRequest(Top3, Top3, false, ApplyToSameLevel: true));

        Assert.Equal(AwardSetting.Unset, await PrizeOfAsync(db, hallon));
        Assert.Equal(AwardSetting.Unset, await RosetteOfAsync(db, hallon));
    }

    [Fact]
    public async Task Set_WithApplyToSameLevel_ForACustomLevel_OnlyReachesTheSameCustomName()
    {
        using var db = CreateDb();
        var competition = new Competition
        {
            OrganizerId = Guid.NewGuid(), Name = "Cup", Location = "Malmö",
            Date = new DateOnly(2027, 5, 1), ContactEmail = "admin@example.com",
        };
        var source = NewClass(competition.Id, ClassLevel.Annat, customLevelName: "Veteran");
        var sameName = NewClass(competition.Id, ClassLevel.Annat, size: SizeCategory.L, customLevelName: "Veteran");
        var otherName = NewClass(competition.Id, ClassLevel.Annat, customLevelName: "Nybörjare");
        db.Competitions.Add(competition);
        db.Classes.AddRange(source, sameName, otherName);
        await db.SaveChangesAsync();

        await CreateController(db, competition.OrganizerId)
            .Set(source.Id, new ClassAwardsController.SetAwardsRequest(Top3, AwardSetting.Unset, false, ApplyToSameLevel: true));

        Assert.Equal(Top3, await PrizeOfAsync(db, sameName));
        Assert.Equal(AwardSetting.Unset, await PrizeOfAsync(db, otherName));
    }

    [Fact]
    public async Task Set_WithApplyToSameLevel_NeverTouchesAFinishedClassOrAnotherCompetition()
    {
        using var db = CreateDb();
        var (organizerId, source) = await SeedClassAsync(db, ClassStatus.Draft);
        var finished = NewClass(source.CompetitionId, source.Level, size: SizeCategory.L, status: ClassStatus.Finished, prize: AllClear);
        var (_, elsewhere) = await SeedClassAsync(db, ClassStatus.Draft);
        db.Classes.Add(finished);
        await db.SaveChangesAsync();

        var result = await CreateController(db, organizerId)
            .Set(source.Id, new ClassAwardsController.SetAwardsRequest(Top3, Top3, false, ApplyToSameLevel: true));

        Assert.Equal(0, result.Value!.SpreadToClasses);
        Assert.Equal(AllClear, await PrizeOfAsync(db, finished));
        Assert.Equal(AwardSetting.Unset, await PrizeOfAsync(db, elsewhere));
    }

    [Fact]
    public async Task Set_WithApplyToSameLevel_ReplacesWhatTheOtherClassesHad()
    {
        using var db = CreateDb();
        var (organizerId, source) = await SeedClassAsync(db, ClassStatus.Draft);
        var other = NewClass(source.CompetitionId, source.Level, size: SizeCategory.L, prize: FiveClear);
        db.Classes.Add(other);
        await db.SaveChangesAsync();

        await CreateController(db, organizerId)
            .Set(source.Id, new ClassAwardsController.SetAwardsRequest(Top3, AwardSetting.Unset, false, ApplyToSameLevel: true));

        Assert.Equal(Top3, await PrizeOfAsync(db, other));
    }

    [Fact]
    public async Task Set_WithoutApplyToSameLevel_LeavesTheOtherClassesAlone()
    {
        using var db = CreateDb();
        var (organizerId, source) = await SeedClassAsync(db, ClassStatus.Draft);
        var other = NewClass(source.CompetitionId, source.Level, size: SizeCategory.L);
        db.Classes.Add(other);
        await db.SaveChangesAsync();

        var result = await CreateController(db, organizerId)
            .Set(source.Id, new ClassAwardsController.SetAwardsRequest(Top3, Top3, false));

        Assert.Equal(0, result.Value!.SpreadToClasses);
        Assert.Equal(AwardSetting.Unset, await PrizeOfAsync(db, other));
    }

    [Fact]
    public async Task Set_WithApplyToSameLevel_DoesNotSpreadACountOrADecline()
    {
        using var db = CreateDb();
        var (organizerId, source) = await SeedClassAsync(db, ClassStatus.Draft);
        var other = NewClass(source.CompetitionId, source.Level, size: SizeCategory.L, prize: AllClear);
        db.Classes.Add(other);
        await db.SaveChangesAsync();

        // The count stays with this class, the rosette is declined; nothing is left to copy.
        var result = await CreateController(db, organizerId)
            .Set(source.Id, new ClassAwardsController.SetAwardsRequest(FiveClear, AwardSetting.Unset, false, ApplyToSameLevel: true));

        Assert.Equal(0, result.Value!.SpreadToClasses);
        Assert.Equal(FiveClear, await PrizeOfAsync(db, source));
        Assert.Equal(AllClear, await PrizeOfAsync(db, other));
    }

    [Fact]
    public async Task Set_WithApplyToSameLevel_CopiesOnlyTheSettingThatCanBe()
    {
        using var db = CreateDb();
        var (organizerId, source) = await SeedClassAsync(db, ClassStatus.Draft);
        var other = NewClass(source.CompetitionId, source.Level, size: SizeCategory.L, prize: AllClear);
        db.Classes.Add(other);
        await db.SaveChangesAsync();

        await CreateController(db, organizerId)
            .Set(source.Id, new ClassAwardsController.SetAwardsRequest(FiveClear, Top3, false, ApplyToSameLevel: true));

        Assert.Equal(AllClear, await PrizeOfAsync(db, other));
        Assert.Equal(Top3, await RosetteOfAsync(db, other));
    }

    [Fact]
    public async Task Set_WithApplyToSameLevel_DoesNotCopyASettingThatIsNotChanged()
    {
        using var db = CreateDb();
        var (organizerId, source) = await SeedClassAsync(db, ClassStatus.Draft, prize: Top3);
        var other = NewClass(source.CompetitionId, source.Level, size: SizeCategory.L, prize: AllClear);
        db.Classes.Add(other);
        await db.SaveChangesAsync();

        // Only the rosette is new for this class; its prize was already Top3, and the other class's
        // own prize is not to be replaced because of that.
        await CreateController(db, organizerId)
            .Set(source.Id, new ClassAwardsController.SetAwardsRequest(Top3, AllClear, false, ApplyToSameLevel: true));

        Assert.Equal(AllClear, await PrizeOfAsync(db, other));
        Assert.Equal(AllClear, await RosetteOfAsync(db, other));
    }

    [Fact]
    public async Task Set_WhenAnotherOrganizerOwnsTheClass_ReturnsNotFound()
    {
        using var db = CreateDb();
        var (_, classEntity) = await SeedClassAsync(db, ClassStatus.Draft);

        var result = await CreateController(db, Guid.NewGuid())
            .Set(classEntity.Id, new ClassAwardsController.SetAwardsRequest(Top3, Top3, false));

        Assert.IsType<NotFoundResult>(result.Result);
    }

    [Fact]
    public async Task Set_WhenTheClassDoesNotExist_ReturnsNotFound()
    {
        using var db = CreateDb();

        var result = await CreateController(db, Guid.NewGuid())
            .Set(Guid.NewGuid(), new ClassAwardsController.SetAwardsRequest(Top3, Top3, false));

        Assert.IsType<NotFoundResult>(result.Result);
    }
}
