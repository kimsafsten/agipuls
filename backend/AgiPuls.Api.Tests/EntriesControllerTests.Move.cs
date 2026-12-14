using System.Text.Json;
using AgiPuls.Api.Controllers;
using AgiPuls.Api.Data;
using AgiPuls.Api.Models;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace AgiPuls.Api.Tests;

public partial class EntriesControllerTests
{
    private sealed record MoveSetup(AgiPulsDbContext Db, Guid OrganizerId, Guid CompetitionId) : IDisposable
    {
        public EntriesController Controller => CreateController(Db, OrganizerId);

        public Task<Guid> ClassAsync(
            ClassLevel level, SizeCategory size = SizeCategory.S, ClassStatus status = ClassStatus.Draft) =>
            SeedClassAsync(Db, CompetitionId, ClassType.A, level, size, status: status);

        public void Dispose() => Db.Dispose();
    }

    private static async Task<MoveSetup> SeedMoveAsync(string? name = null)
    {
        var db = CreateDb(name ?? Guid.NewGuid().ToString());
        var organizerId = Guid.NewGuid();
        return new MoveSetup(db, organizerId, await SeedCompetitionAsync(db, organizerId));
    }

    private static async Task SeedResultAsync(AgiPulsDbContext db, Guid entryId, Action<Result>? change = null)
    {
        var result = new Result { EntryId = entryId };
        change?.Invoke(result);
        db.Results.Add(result);
        await db.SaveChangesAsync();
    }

    private static EntriesController.MoveBlockedDto Blocked(ActionResult<IEnumerable<EntriesController.EntryDto>> response) =>
        Assert.IsType<EntriesController.MoveBlockedDto>(Assert.IsType<ConflictObjectResult>(response.Result).Value);

    private static EntriesController.MoveToClassRequest To(Guid classId) => new(classId);

    private static EntriesController.ChangeSizeRequest ToSize(SizeCategory size) => new(size);

    [Fact]
    public async Task Move_ToAnotherClass_ReplacesTheEntry()
    {
        using var setup = await SeedMoveAsync();
        var sourceId = await setup.ClassAsync(ClassLevel.Blabar);
        var targetId = await setup.ClassAsync(ClassLevel.Hallon);
        var (entryId, dogId) = await SeedEntryAsync(setup.Db, sourceId, "Rex");

        var response = await setup.Controller.Move(entryId, To(targetId));

        var dto = Assert.Single(response.Value!);
        var entry = Assert.Single(setup.Db.Entries);
        Assert.NotEqual(entryId, entry.Id);
        Assert.Equal((targetId, dogId), (entry.ClassId, entry.DogId));
        Assert.Null(entry.StartNumber);
        Assert.Empty(setup.Db.Results);
        Assert.Equal((entry.Id, targetId, dogId), (dto.Id, dto.ClassId, dto.DogId));
    }

    [Theory]
    [InlineData(ClassStatus.StartListPublished, 0)]
    [InlineData(ClassStatus.Started, 1)]
    public async Task Move_ToAClassWithAStartList_PlacesTheEntryLast(ClassStatus status, int expectedResults)
    {
        using var setup = await SeedMoveAsync();
        var sourceId = await setup.ClassAsync(ClassLevel.Blabar);
        var targetId = await setup.ClassAsync(ClassLevel.Hallon, status: status);
        await SeedEntryAsync(setup.Db, targetId, "Fido", startNumber: 3);
        var (entryId, _) = await SeedEntryAsync(setup.Db, sourceId, "Rex", startNumber: 1);

        var response = await setup.Controller.Move(entryId, To(targetId));

        var dto = Assert.Single(response.Value!);
        Assert.Equal(4, dto.StartNumber);
        var entry = await setup.Db.Entries.SingleAsync(e => e.Id == dto.Id);
        Assert.Equal(4, entry.RunningOrder);
        Assert.Equal(expectedResults, setup.Db.Results.Count(r => r.EntryId == entry.Id));
    }

    [Fact]
    public async Task Move_FromAStartedClassToAnUnstartedOne_LeavesOneResultPerEntryWhenThatClassStarts()
    {
        using var setup = await SeedMoveAsync();
        var sourceId = await setup.ClassAsync(ClassLevel.Blabar, status: ClassStatus.Started);
        var targetId = await setup.ClassAsync(ClassLevel.Hallon, status: ClassStatus.StartListPublished);
        var (entryId, _) = await SeedEntryAsync(setup.Db, sourceId, "Rex", startNumber: 1);
        await SeedResultAsync(setup.Db, entryId);

        await setup.Controller.Move(entryId, To(targetId));

        Assert.Empty(setup.Db.Results);

        var lifecycle = new ClassLifecycleController(setup.Db) { ControllerContext = setup.Controller.ControllerContext };
        await lifecycle.Start(targetId, new ClassLifecycleController.StartClassRequest(120, 35.5m));

        Assert.Equal(Assert.Single(setup.Db.Entries).Id, Assert.Single(setup.Db.Results).EntryId);
    }

    [Fact]
    public async Task Move_OfADogMarkedAsNotArrived_MakesItPresent()
    {
        using var setup = await SeedMoveAsync();
        var sourceId = await setup.ClassAsync(ClassLevel.Blabar, status: ClassStatus.Started);
        var targetId = await setup.ClassAsync(ClassLevel.Hallon, status: ClassStatus.Started);
        var (entryId, _) = await SeedEntryAsync(setup.Db, sourceId, "Rex", startNumber: 1);
        await SeedResultAsync(setup.Db, entryId, r => r.AttendanceStatus = AttendanceStatus.NotArrived);

        await setup.Controller.Move(entryId, To(targetId));

        var result = Assert.Single(setup.Db.Results);
        Assert.Equal(Assert.Single(setup.Db.Entries).Id, result.EntryId);
        Assert.Equal(AttendanceStatus.Present, result.AttendanceStatus);
    }

    [Theory]
    [InlineData("time")]
    [InlineData("courseFaults")]
    [InlineData("refusals")]
    [InlineData("completed")]
    [InlineData("disqualified")]
    public async Task Move_WhenTheRunHasBeenScored_IsRejected(string recorded)
    {
        using var setup = await SeedMoveAsync();
        var sourceId = await setup.ClassAsync(ClassLevel.Blabar, status: ClassStatus.Started);
        var targetId = await setup.ClassAsync(ClassLevel.Hallon);
        var (entryId, _) = await SeedEntryAsync(setup.Db, sourceId, "Rex", startNumber: 1);
        await SeedResultAsync(setup.Db, entryId, r =>
        {
            r.TimeSeconds = recorded == "time" ? 31.2m : null;
            r.CourseFaults = recorded == "courseFaults" ? 1 : 0;
            r.Refusals = recorded == "refusals" ? 1 : 0;
            r.IsCompleted = recorded == "completed";
            r.IsDisqualified = recorded == "disqualified";
        });

        var response = await setup.Controller.Move(entryId, To(targetId));

        Assert.Equal(new(EntriesController.MoveBlockReason.HasResult, sourceId), Blocked(response));
        Assert.Equal(sourceId, Assert.Single(setup.Db.Entries).ClassId);
        Assert.Single(setup.Db.Results);
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task Move_FromOrToAFinishedClass_IsRejected(bool sourceIsFinished)
    {
        using var setup = await SeedMoveAsync();
        var sourceId = await setup.ClassAsync(
            ClassLevel.Blabar, status: sourceIsFinished ? ClassStatus.Finished : ClassStatus.Draft);
        var targetId = await setup.ClassAsync(
            ClassLevel.Hallon, status: sourceIsFinished ? ClassStatus.Draft : ClassStatus.Finished);
        var (entryId, _) = await SeedEntryAsync(setup.Db, sourceId, "Rex");

        var response = await setup.Controller.Move(entryId, To(targetId));

        var finishedId = sourceIsFinished ? sourceId : targetId;
        Assert.Equal(new(EntriesController.MoveBlockReason.ClassFinished, finishedId), Blocked(response));
        Assert.Equal(sourceId, Assert.Single(setup.Db.Entries).ClassId);
    }

    [Fact]
    public async Task Move_WhenTheDogIsAlreadyInTheTargetClass_IsRejected()
    {
        using var setup = await SeedMoveAsync();
        var sourceId = await setup.ClassAsync(ClassLevel.Blabar);
        var targetId = await setup.ClassAsync(ClassLevel.Hallon);
        var (entryId, _) = await SeedEntryAsync(setup.Db, sourceId, "Rex");
        // A separate Dog row for the same handler and dog.
        await SeedEntryAsync(setup.Db, targetId, "Rex");

        var response = await setup.Controller.Move(entryId, To(targetId));

        Assert.Equal(new(EntriesController.MoveBlockReason.AlreadyEntered, targetId), Blocked(response));
        Assert.Equal(2, setup.Db.Entries.Count());
    }

    [Fact]
    public async Task Move_ToTheSameClassOrAnotherSizeOrAnUnknownClass_ReturnsBadRequest()
    {
        using var setup = await SeedMoveAsync();
        var sourceId = await setup.ClassAsync(ClassLevel.Blabar);
        var otherSizeId = await setup.ClassAsync(ClassLevel.Hallon, SizeCategory.M);
        var otherCompetitionId = await SeedCompetitionAsync(setup.Db, setup.OrganizerId);
        var foreignId = await SeedClassAsync(setup.Db, otherCompetitionId, ClassType.A, ClassLevel.Hallon, SizeCategory.S);
        var (entryId, _) = await SeedEntryAsync(setup.Db, sourceId, "Rex");

        foreach (var targetId in new[] { sourceId, otherSizeId, foreignId })
        {
            var response = await setup.Controller.Move(entryId, To(targetId));
            Assert.IsType<BadRequestObjectResult>(response.Result);
        }

        Assert.Equal(sourceId, Assert.Single(setup.Db.Entries).ClassId);
    }

    [Fact]
    public async Task MoveAndChangeSize_WhenTheEntryIsNotTheOrganizers_ReturnNotFound()
    {
        using var setup = await SeedMoveAsync();
        var sourceId = await setup.ClassAsync(ClassLevel.Blabar);
        var targetId = await setup.ClassAsync(ClassLevel.Hallon);
        var (entryId, _) = await SeedEntryAsync(setup.Db, sourceId, "Rex");
        var stranger = CreateController(setup.Db, Guid.NewGuid());

        Assert.IsType<NotFoundResult>((await stranger.Move(entryId, To(targetId))).Result);
        Assert.IsType<NotFoundResult>((await stranger.ChangeSize(entryId, ToSize(SizeCategory.M))).Result);
        Assert.IsType<NotFoundResult>((await setup.Controller.Move(Guid.NewGuid(), To(targetId))).Result);
        Assert.Equal(sourceId, Assert.Single(setup.Db.Entries).ClassId);
    }

    [Fact]
    public async Task ChangeSize_MovesEveryClassOfTheDog()
    {
        using var setup = await SeedMoveAsync();
        var blabarS = await setup.ClassAsync(ClassLevel.Blabar, status: ClassStatus.Started);
        var hallonS = await setup.ClassAsync(ClassLevel.Hallon);
        var blabarM = await setup.ClassAsync(ClassLevel.Blabar, SizeCategory.M, ClassStatus.Started);
        var hallonM = await setup.ClassAsync(ClassLevel.Hallon, SizeCategory.M);
        var (entryId, dogId) = await SeedEntryAsync(setup.Db, blabarS, "Rex", startNumber: 1);
        await SeedResultAsync(setup.Db, entryId);
        setup.Db.Entries.Add(new Entry { DogId = dogId, ClassId = hallonS });
        var (otherEntryId, _) = await SeedEntryAsync(setup.Db, hallonS, "Fido");

        var response = await setup.Controller.ChangeSize(entryId, ToSize(SizeCategory.M));

        Assert.Equal(2, response.Value!.Count());
        var rexClasses = setup.Db.Entries.Where(e => e.DogId == dogId).Select(e => e.ClassId).ToList();
        Assert.Equivalent(new[] { blabarM, hallonM }, rexClasses, strict: true);
        Assert.Equal(hallonS, (await setup.Db.Entries.SingleAsync(e => e.Id == otherEntryId)).ClassId);
        var moved = await setup.Db.Entries.SingleAsync(e => e.ClassId == blabarM);
        Assert.Equal(moved.Id, Assert.Single(setup.Db.Results).EntryId);
    }

    [Fact]
    public async Task ChangeSize_LeavesTheClassesAlreadyInThatSize()
    {
        using var setup = await SeedMoveAsync();
        var blabarS = await setup.ClassAsync(ClassLevel.Blabar);
        var blabarM = await setup.ClassAsync(ClassLevel.Blabar, SizeCategory.M);
        var hallonM = await setup.ClassAsync(ClassLevel.Hallon, SizeCategory.M, ClassStatus.Finished);
        var (entryId, dogId) = await SeedEntryAsync(setup.Db, blabarS, "Rex");
        var alreadyRight = new Entry { DogId = dogId, ClassId = hallonM };
        setup.Db.Entries.Add(alreadyRight);
        await setup.Db.SaveChangesAsync();

        var response = await setup.Controller.ChangeSize(entryId, ToSize(SizeCategory.M));

        Assert.Equal(blabarM, Assert.Single(response.Value!).ClassId);
        Assert.Equal(hallonM, (await setup.Db.Entries.SingleAsync(e => e.Id == alreadyRight.Id)).ClassId);
    }

    [Fact]
    public async Task ChangeSize_WhenOneClassStopsIt_ChangesNothing()
    {
        using var setup = await SeedMoveAsync();
        var blabarS = await setup.ClassAsync(ClassLevel.Blabar);
        var hallonS = await setup.ClassAsync(ClassLevel.Hallon, status: ClassStatus.Finished);
        await setup.ClassAsync(ClassLevel.Blabar, SizeCategory.M);
        await setup.ClassAsync(ClassLevel.Hallon, SizeCategory.M);
        var (entryId, dogId) = await SeedEntryAsync(setup.Db, blabarS, "Rex");
        setup.Db.Entries.Add(new Entry { DogId = dogId, ClassId = hallonS });
        await setup.Db.SaveChangesAsync();

        var response = await setup.Controller.ChangeSize(entryId, ToSize(SizeCategory.M));

        Assert.Equal(new(EntriesController.MoveBlockReason.ClassFinished, hallonS), Blocked(response));
        var classIds = setup.Db.Entries.Select(e => e.ClassId).ToList();
        Assert.Equivalent(new[] { blabarS, hallonS }, classIds, strict: true);
    }

    [Fact]
    public async Task ChangeSize_WhenAClassHasNoMatchInThatSize_IsRejected()
    {
        using var setup = await SeedMoveAsync();
        var blabarS = await setup.ClassAsync(ClassLevel.Blabar);
        var (entryId, _) = await SeedEntryAsync(setup.Db, blabarS, "Rex");

        var response = await setup.Controller.ChangeSize(entryId, ToSize(SizeCategory.M));

        Assert.Equal(new(EntriesController.MoveBlockReason.NoMatchingClass, blabarS), Blocked(response));
    }

    [Fact]
    public async Task ChangeSize_WhenTwoEntriesWouldLandInTheSameClass_IsRejected()
    {
        using var setup = await SeedMoveAsync();
        var blabarXs = await setup.ClassAsync(ClassLevel.Blabar, SizeCategory.XS);
        var blabarS = await setup.ClassAsync(ClassLevel.Blabar);
        var blabarM = await setup.ClassAsync(ClassLevel.Blabar, SizeCategory.M);
        var (entryId, dogId) = await SeedEntryAsync(setup.Db, blabarXs, "Rex");
        setup.Db.Entries.Add(new Entry { DogId = dogId, ClassId = blabarS });
        await setup.Db.SaveChangesAsync();

        var response = await setup.Controller.ChangeSize(entryId, ToSize(SizeCategory.M));

        Assert.Equal(new(EntriesController.MoveBlockReason.AlreadyEntered, blabarM), Blocked(response));
        Assert.DoesNotContain(setup.Db.Entries, e => e.ClassId == blabarM);
    }

    [Theory]
    [InlineData(SizeCategory.S)]
    [InlineData((SizeCategory)42)]
    public async Task ChangeSize_ToTheSameOrAnUnknownSize_ReturnsBadRequest(SizeCategory size)
    {
        using var setup = await SeedMoveAsync();
        var blabarS = await setup.ClassAsync(ClassLevel.Blabar);
        var (entryId, _) = await SeedEntryAsync(setup.Db, blabarS, "Rex");

        var response = await setup.Controller.ChangeSize(entryId, ToSize(size));

        Assert.IsType<BadRequestObjectResult>(response.Result);
    }

    [Fact]
    public async Task Move_WhenTheTargetClassStartsWhileMoving_ReturnsConflict()
    {
        var name = Guid.NewGuid().ToString();
        using var setup = await SeedMoveAsync(name);
        var sourceId = await setup.ClassAsync(ClassLevel.Blabar);
        var targetId = await setup.ClassAsync(ClassLevel.Hallon, status: ClassStatus.StartListPublished);
        var (entryId, _) = await SeedEntryAsync(setup.Db, sourceId, "Rex");

        using var db = CreateDb(name, new BeforeFirstSaveInterceptor(async () =>
        {
            using var otherDevice = CreateDb(name);
            (await otherDevice.Classes.SingleAsync(c => c.Id == targetId)).Status = ClassStatus.Started;
            await otherDevice.SaveChangesAsync();
        }));
        var response = await CreateController(db, setup.OrganizerId).Move(entryId, To(targetId));

        Assert.IsType<ConflictObjectResult>(response.Result);
    }

    [Fact]
    public async Task Move_WhenAResultIsSavedWhileMoving_ReturnsConflict()
    {
        var name = Guid.NewGuid().ToString();
        using var setup = await SeedMoveAsync(name);
        var sourceId = await setup.ClassAsync(ClassLevel.Blabar, status: ClassStatus.Started);
        var targetId = await setup.ClassAsync(ClassLevel.Hallon);
        var (entryId, _) = await SeedEntryAsync(setup.Db, sourceId, "Rex", startNumber: 1);
        await SeedResultAsync(setup.Db, entryId);

        using var db = CreateDb(name, new BeforeFirstSaveInterceptor(async () =>
        {
            using var secretary = CreateDb(name);
            (await secretary.Results.SingleAsync()).Refusals = 1;
            await secretary.SaveChangesAsync();
        }));
        var response = await CreateController(db, setup.OrganizerId).Move(entryId, To(targetId));

        Assert.IsType<ConflictObjectResult>(response.Result);
    }

    [Fact]
    public async Task Start_WhenAnEntryIsMovedAwayWhileStarting_ReturnsConflict()
    {
        var name = Guid.NewGuid().ToString();
        using var setup = await SeedMoveAsync(name);
        var sourceId = await setup.ClassAsync(ClassLevel.Blabar, status: ClassStatus.StartListPublished);
        var targetId = await setup.ClassAsync(ClassLevel.Hallon);
        var (entryId, _) = await SeedEntryAsync(setup.Db, sourceId, "Rex", startNumber: 1);

        using var db = CreateDb(name, new BeforeFirstSaveInterceptor(async () =>
        {
            using var otherDevice = CreateDb(name);
            var moved = await CreateController(otherDevice, setup.OrganizerId).Move(entryId, To(targetId));
            Assert.NotNull(moved.Value);
        }));
        var lifecycle = new ClassLifecycleController(db) { ControllerContext = setup.Controller.ControllerContext };

        var response = await lifecycle.Start(sourceId, new ClassLifecycleController.StartClassRequest(120, 35.5m));

        Assert.IsType<ConflictObjectResult>(response.Result);
    }

    [Theory]
    [InlineData(ClassStatus.Draft, null, 0)]
    [InlineData(ClassStatus.StartListPublished, 4, 0)]
    [InlineData(ClassStatus.Started, 4, 1)]
    public async Task Duplicate_EntersTheSameDogInOneMoreClass(ClassStatus status, int? startNumber, int newResults)
    {
        using var setup = await SeedMoveAsync();
        var sourceId = await setup.ClassAsync(ClassLevel.Blabar);
        var targetId = await setup.ClassAsync(ClassLevel.Hallon, status: status);
        await SeedEntryAsync(setup.Db, targetId, "Fido", startNumber: status == ClassStatus.Draft ? null : 3);
        var (entryId, dogId) = await SeedEntryAsync(setup.Db, sourceId, "Rex");

        var response = await setup.Controller.Duplicate(entryId, To(targetId));

        var dto = Assert.Single(response.Value!);
        Assert.Equal((targetId, dogId, startNumber), (dto.ClassId, dto.DogId, dto.StartNumber));
        var copy = await setup.Db.Entries.SingleAsync(e => e.Id == dto.Id);
        Assert.Equal(startNumber, copy.RunningOrder);
        Assert.Equal(newResults, setup.Db.Results.Count(r => r.EntryId == copy.Id));
        Assert.Equal(sourceId, (await setup.Db.Entries.SingleAsync(e => e.Id == entryId)).ClassId);
    }

    [Fact]
    public async Task Duplicate_OfARunThatIsOverInAFinishedClass_LeavesItAsItWas()
    {
        using var setup = await SeedMoveAsync();
        var sourceId = await setup.ClassAsync(ClassLevel.Blabar, status: ClassStatus.Finished);
        var targetId = await setup.ClassAsync(ClassLevel.Hallon);
        var (entryId, _) = await SeedEntryAsync(setup.Db, sourceId, "Rex", startNumber: 1);
        await SeedResultAsync(setup.Db, entryId, r => (r.TimeSeconds, r.IsCompleted) = (31.2m, true));

        var response = await setup.Controller.Duplicate(entryId, To(targetId));

        Assert.Single(response.Value!);
        Assert.Equal(2, setup.Db.Entries.Count());
        var result = Assert.Single(setup.Db.Results);
        Assert.Equal((entryId, 31.2m), (result.EntryId, result.TimeSeconds));
    }

    [Fact]
    public async Task Duplicate_ToAFinishedClass_IsRejected()
    {
        using var setup = await SeedMoveAsync();
        var sourceId = await setup.ClassAsync(ClassLevel.Blabar);
        var targetId = await setup.ClassAsync(ClassLevel.Hallon, status: ClassStatus.Finished);
        var (entryId, _) = await SeedEntryAsync(setup.Db, sourceId, "Rex");

        var response = await setup.Controller.Duplicate(entryId, To(targetId));

        Assert.Equal(new(EntriesController.MoveBlockReason.ClassFinished, targetId), Blocked(response));
        Assert.Single(setup.Db.Entries);
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task Duplicate_ToAClassTheDogIsAlreadyIn_IsRejected(bool ownClass)
    {
        using var setup = await SeedMoveAsync();
        var sourceId = await setup.ClassAsync(ClassLevel.Blabar);
        var otherId = await setup.ClassAsync(ClassLevel.Hallon);
        var (entryId, dogId) = await SeedEntryAsync(setup.Db, sourceId, "Rex");
        setup.Db.Entries.Add(new Entry { DogId = dogId, ClassId = otherId });
        await setup.Db.SaveChangesAsync();
        var targetId = ownClass ? sourceId : otherId;

        var response = await setup.Controller.Duplicate(entryId, To(targetId));

        Assert.Equal(new(EntriesController.MoveBlockReason.AlreadyEntered, targetId), Blocked(response));
        Assert.Equal(2, setup.Db.Entries.Count());
    }

    [Fact]
    public async Task Duplicate_ToAnotherSizeOrAnUnknownClass_ReturnsBadRequest()
    {
        using var setup = await SeedMoveAsync();
        var sourceId = await setup.ClassAsync(ClassLevel.Blabar);
        var otherSizeId = await setup.ClassAsync(ClassLevel.Hallon, SizeCategory.M);
        var (entryId, _) = await SeedEntryAsync(setup.Db, sourceId, "Rex");

        foreach (var targetId in new[] { otherSizeId, Guid.NewGuid() })
        {
            var response = await setup.Controller.Duplicate(entryId, To(targetId));
            Assert.IsType<BadRequestObjectResult>(response.Result);
        }

        Assert.Single(setup.Db.Entries);
    }

    [Fact]
    public async Task Duplicate_WhenTheEntryIsNotTheOrganizers_ReturnsNotFound()
    {
        using var setup = await SeedMoveAsync();
        var sourceId = await setup.ClassAsync(ClassLevel.Blabar);
        var targetId = await setup.ClassAsync(ClassLevel.Hallon);
        var (entryId, _) = await SeedEntryAsync(setup.Db, sourceId, "Rex");

        var response = await CreateController(setup.Db, Guid.NewGuid()).Duplicate(entryId, To(targetId));

        Assert.IsType<NotFoundResult>(response.Result);
        Assert.Single(setup.Db.Entries);
    }

    [Fact]
    public async Task Duplicate_WhenTheTargetClassStartsWhileAdding_ReturnsConflict()
    {
        var name = Guid.NewGuid().ToString();
        using var setup = await SeedMoveAsync(name);
        var sourceId = await setup.ClassAsync(ClassLevel.Blabar);
        var targetId = await setup.ClassAsync(ClassLevel.Hallon, status: ClassStatus.StartListPublished);
        var (entryId, _) = await SeedEntryAsync(setup.Db, sourceId, "Rex");

        using var db = CreateDb(name, new BeforeFirstSaveInterceptor(async () =>
        {
            using var otherDevice = CreateDb(name);
            (await otherDevice.Classes.SingleAsync(c => c.Id == targetId)).Status = ClassStatus.Started;
            await otherDevice.SaveChangesAsync();
        }));
        var response = await CreateController(db, setup.OrganizerId).Duplicate(entryId, To(targetId));

        Assert.IsType<ConflictObjectResult>(response.Result);
    }

    // The frontend reads these names.
    [Fact]
    public void MoveBlockedDto_SerializesTheReasonByName()
    {
        var classId = Guid.NewGuid();

        var json = JsonSerializer.Serialize(
            new EntriesController.MoveBlockedDto(EntriesController.MoveBlockReason.HasResult, classId),
            JsonSerializerOptions.Web);

        Assert.Equal($$"""{"reason":"HasResult","classId":"{{classId}}"}""", json);
    }
}
