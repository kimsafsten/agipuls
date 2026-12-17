using AgiPuls.Api.Controllers;
using AgiPuls.Api.Models;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace AgiPuls.Api.Tests;

public partial class EntriesControllerTests
{
    [Theory]
    [InlineData(ClassStatus.Draft)]
    [InlineData(ClassStatus.StartListPublished)]
    [InlineData(ClassStatus.Started)]
    public async Task Strike_KeepsTheEntryAndItsNumbers(ClassStatus status)
    {
        using var setup = await SeedMoveAsync();
        var classId = await setup.ClassAsync(ClassLevel.Blabar, status: status);
        var (entryId, _) = await SeedEntryAsync(setup.Db, classId, "Rex", startNumber: 3);
        var versionBefore = (await setup.Db.Classes.SingleAsync(c => c.Id == classId)).EntriesVersion;

        var response = await setup.Controller.Strike(entryId);

        Assert.True(response.Value!.IsStruck);
        var entry = await setup.Db.Entries.SingleAsync();
        Assert.True(entry.IsStruck);
        Assert.Equal((3, 3), (entry.StartNumber, entry.RunningOrder));
        Assert.NotEqual(versionBefore, (await setup.Db.Classes.SingleAsync(c => c.Id == classId)).EntriesVersion);
    }

    [Fact]
    public async Task Strike_InAFinishedClass_ReturnsConflict()
    {
        using var setup = await SeedMoveAsync();
        var classId = await setup.ClassAsync(ClassLevel.Blabar, status: ClassStatus.Finished);
        var (entryId, _) = await SeedEntryAsync(setup.Db, classId, "Rex", startNumber: 1);

        var response = await setup.Controller.Strike(entryId);

        Assert.IsType<ConflictObjectResult>(response.Result);
        Assert.False((await setup.Db.Entries.SingleAsync()).IsStruck);
    }

    [Fact]
    public async Task Strike_WhenAlreadyStruck_ChangesNothing()
    {
        using var setup = await SeedMoveAsync();
        var classId = await setup.ClassAsync(ClassLevel.Blabar, status: ClassStatus.StartListPublished);
        var (entryId, _) = await SeedEntryAsync(setup.Db, classId, "Rex", startNumber: 1);
        await setup.Controller.Strike(entryId);
        var version = (await setup.Db.Classes.SingleAsync(c => c.Id == classId)).EntriesVersion;

        var response = await setup.Controller.Strike(entryId);

        Assert.True(response.Value!.IsStruck);
        Assert.Equal(version, (await setup.Db.Classes.SingleAsync(c => c.Id == classId)).EntriesVersion);
    }

    [Fact]
    public async Task Unstrike_RestoresTheEntry()
    {
        using var setup = await SeedMoveAsync();
        var classId = await setup.ClassAsync(ClassLevel.Blabar, status: ClassStatus.Started);
        var (entryId, _) = await SeedEntryAsync(setup.Db, classId, "Rex", startNumber: 2);
        await setup.Controller.Strike(entryId);

        var response = await setup.Controller.Unstrike(entryId);

        Assert.False(response.Value!.IsStruck);
        var entry = await setup.Db.Entries.SingleAsync();
        Assert.False(entry.IsStruck);
        Assert.Equal(2, entry.StartNumber);
    }

    [Fact]
    public async Task Unstrike_OfAnEntryWithoutNumbersInADraft_LeavesItUnnumbered()
    {
        using var setup = await SeedMoveAsync();
        var classId = await setup.ClassAsync(ClassLevel.Blabar);
        var (entryId, _) = await SeedEntryAsync(setup.Db, classId, "Rex");
        await setup.Controller.Strike(entryId);

        await setup.Controller.Unstrike(entryId);

        Assert.Null((await setup.Db.Entries.SingleAsync()).StartNumber);
    }

    [Fact]
    public async Task StrikeAndUnstrike_WhenTheEntryIsNotTheOrganizers_ReturnNotFound()
    {
        using var setup = await SeedMoveAsync();
        var classId = await setup.ClassAsync(ClassLevel.Blabar);
        var (entryId, _) = await SeedEntryAsync(setup.Db, classId, "Rex");
        var stranger = CreateController(setup.Db, Guid.NewGuid());

        Assert.IsType<NotFoundResult>((await stranger.Strike(entryId)).Result);
        Assert.IsType<NotFoundResult>((await stranger.Unstrike(entryId)).Result);
        Assert.IsType<NotFoundResult>((await setup.Controller.Strike(Guid.NewGuid())).Result);
        Assert.False((await setup.Db.Entries.SingleAsync()).IsStruck);
    }

    [Fact]
    public async Task List_IncludesStruckEntriesWithTheHandlersEmail()
    {
        using var setup = await SeedMoveAsync();
        var classId = await setup.ClassAsync(ClassLevel.Blabar);
        var (entryId, _) = await SeedEntryAsync(setup.Db, classId, "Rex");
        await setup.Controller.Strike(entryId);

        var response = await setup.Controller.List(setup.CompetitionId);

        var dto = Assert.Single(response.Value!);
        Assert.True(dto.IsStruck);
        Assert.Equal("anna@example.com", dto.HandlerEmail);
    }

    [Fact]
    public async Task Move_FromADraftClass_RemovesTheOriginal()
    {
        using var setup = await SeedMoveAsync();
        var sourceId = await setup.ClassAsync(ClassLevel.Blabar);
        var targetId = await setup.ClassAsync(ClassLevel.Hallon);
        var (entryId, _) = await SeedEntryAsync(setup.Db, sourceId, "Rex");

        await setup.Controller.Move(entryId, To(targetId));

        Assert.Equal(targetId, Assert.Single(setup.Db.Entries).ClassId);
    }

    [Fact]
    public async Task Move_FromAPublishedClass_StrikesTheOriginal()
    {
        using var setup = await SeedMoveAsync();
        var sourceId = await setup.ClassAsync(ClassLevel.Blabar, status: ClassStatus.StartListPublished);
        var targetId = await setup.ClassAsync(ClassLevel.Hallon);
        var (entryId, _) = await SeedEntryAsync(setup.Db, sourceId, "Rex", startNumber: 1);

        await setup.Controller.Move(entryId, To(targetId));

        var original = await setup.Db.Entries.SingleAsync(e => e.Id == entryId);
        Assert.True(original.IsStruck);
        Assert.Equal((sourceId, 1), (original.ClassId, original.StartNumber));
        var copy = await setup.Db.Entries.SingleAsync(e => e.ClassId == targetId);
        Assert.False(copy.IsStruck);
    }

    [Fact]
    public async Task MoveAndChangeSize_OfAStruckEntry_ReturnBadRequest()
    {
        using var setup = await SeedMoveAsync();
        var sourceId = await setup.ClassAsync(ClassLevel.Blabar, status: ClassStatus.StartListPublished);
        var targetId = await setup.ClassAsync(ClassLevel.Hallon, status: ClassStatus.StartListPublished);
        await setup.ClassAsync(ClassLevel.Blabar, SizeCategory.M);
        var (entryId, _) = await SeedEntryAsync(setup.Db, sourceId, "Rex", startNumber: 1);
        await setup.Controller.Strike(entryId);

        Assert.IsType<BadRequestObjectResult>((await setup.Controller.Move(entryId, To(targetId))).Result);
        Assert.IsType<BadRequestObjectResult>((await setup.Controller.ChangeSize(entryId, ToSize(SizeCategory.M))).Result);
    }

    [Fact]
    public async Task ChangeSize_LeavesTheDogsStruckEntriesWhereTheyAre()
    {
        using var setup = await SeedMoveAsync();
        var blabarS = await setup.ClassAsync(ClassLevel.Blabar);
        var hallonS = await setup.ClassAsync(ClassLevel.Hallon, status: ClassStatus.StartListPublished);
        var blabarM = await setup.ClassAsync(ClassLevel.Blabar, SizeCategory.M);
        await setup.ClassAsync(ClassLevel.Hallon, SizeCategory.M);
        var (entryId, dogId) = await SeedEntryAsync(setup.Db, blabarS, "Rex");
        setup.Db.Entries.Add(new Entry { DogId = dogId, ClassId = hallonS, StartNumber = 1, RunningOrder = 1, IsStruck = true });
        await setup.Db.SaveChangesAsync();

        await setup.Controller.ChangeSize(entryId, ToSize(SizeCategory.M));

        Assert.True((await setup.Db.Entries.SingleAsync(e => e.ClassId == hallonS)).IsStruck);
        Assert.Equal(dogId, (await setup.Db.Entries.SingleAsync(e => e.ClassId == blabarM)).DogId);
    }

    [Fact]
    public async Task AddManual_OfADogStruckFromTheClass_IsRejectedWithAMessageAboutTheStrike()
    {
        using var setup = await SeedMoveAsync();
        var classId = await setup.ClassAsync(ClassLevel.Blabar, SizeCategory.M);
        var (entryId, _) = await SeedEntryAsync(setup.Db, classId, "Rex");
        await setup.Controller.Strike(entryId);

        var response = await setup.Controller.AddManual(setup.CompetitionId, LateEntry(classId));

        var conflict = Assert.IsType<ConflictObjectResult>(response.Result);
        Assert.Contains("struck entry", (string)conflict.Value!);
        Assert.Single(setup.Db.Entries);
    }

    [Fact]
    public async Task Import_OfADogStruckFromTheClass_SkipsTheRowAsStruck()
    {
        using var setup = await SeedMoveAsync();
        await setup.ClassAsync(ClassLevel.Blabar, SizeCategory.M);
        var file = BuildXlsxFile([
            ["Annelie", "Pihlwret", "annelie@example.com", "Hilda", "Shetland Sheepdog", "2020-10-01", "Medium", "Blåbär A"],
        ]);
        await setup.Controller.Import(setup.CompetitionId, file);
        (await setup.Db.Entries.SingleAsync()).IsStruck = true;
        await setup.Db.SaveChangesAsync();

        var result = await setup.Controller.Import(setup.CompetitionId, file);

        var dto = Assert.IsType<EntriesController.ImportResultDto>(result.Value);
        Assert.Equal(0, dto.ImportedCount);
        Assert.StartsWith("Struck", Assert.Single(dto.SkippedRows).Reason);
    }
}
