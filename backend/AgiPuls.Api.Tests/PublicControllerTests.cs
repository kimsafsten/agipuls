using System.Text.Json;
using AgiPuls.Api.Controllers;
using AgiPuls.Api.Data;
using AgiPuls.Api.Models;
using AgiPuls.Api.Scoring;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace AgiPuls.Api.Tests;

public class PublicControllerTests
{
    private static AgiPulsDbContext CreateDb() =>
        new(new DbContextOptionsBuilder<AgiPulsDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString())
            .Options);

    private static Competition AddCompetition(AgiPulsDbContext db, string name, DateOnly date)
    {
        var competition = new Competition
        {
            OrganizerId = Guid.NewGuid(),
            Name = name,
            Location = "Malmö",
            Date = date,
            ContactEmail = "club@example.com",
        };
        db.Competitions.Add(competition);
        return competition;
    }

    private static Class AddClass(
        AgiPulsDbContext db, Competition competition, ClassStatus status,
        SizeCategory size = SizeCategory.M, bool allowNoTimeResults = false)
    {
        var ruleSet = new RuleSet
        {
            Name = "Test rules",
            RefusalCounts = true,
            RefusalPenaltyValue = 5,
            CourseFaultPenaltyValue = 5,
            TimeFaultsEnabled = true,
            AllowNoTimeResults = allowNoTimeResults,
        };
        var classEntity = new Class
        {
            CompetitionId = competition.Id,
            RuleSetId = ruleSet.Id,
            SizeCategory = size,
            Status = status,
            ReferenceTime = 40,
        };
        db.RuleSets.Add(ruleSet);
        db.Classes.Add(classEntity);
        return classEntity;
    }

    private static void AddEntry(
        AgiPulsDbContext db, Class classEntity, int? startNumber, string dogName, Result result,
        string? handlerName = null)
    {
        var handler = new Handler { Name = handlerName ?? $"{dogName}s förare", Email = "secret@example.com" };
        var dog = new Dog
        {
            Name = dogName,
            Breed = "Border Collie",
            DateOfBirth = new DateOnly(2022, 1, 1),
            HandlerId = handler.Id,
        };
        var entry = new Entry { DogId = dog.Id, ClassId = classEntity.Id, StartNumber = startNumber, RunningOrder = startNumber };
        result.EntryId = entry.Id;

        db.Handlers.Add(handler);
        db.Dogs.Add(dog);
        db.Entries.Add(entry);
        db.Results.Add(result);
    }

    private static readonly DateOnly Today = new(2026, 12, 15);

    // Noon UTC on the given date, so the date is the same in Sweden.
    private sealed class FixedTimeProvider(DateOnly date) : TimeProvider
    {
        public override DateTimeOffset GetUtcNow() =>
            new(date.ToDateTime(new TimeOnly(12, 0)), TimeSpan.Zero);

        public override TimeZoneInfo LocalTimeZone => TimeZoneInfo.Utc;
    }

    // A given UTC moment seen in Swedish time, to tell the Swedish date apart from the UTC date.
    private sealed class StockholmClock(DateTimeOffset utcNow) : TimeProvider
    {
        public override DateTimeOffset GetUtcNow() => utcNow;

        public override TimeZoneInfo LocalTimeZone => new StockholmTimeProvider().LocalTimeZone;
    }

    private static PublicController CreateController(AgiPulsDbContext db) =>
        new(db, new FixedTimeProvider(Today));

    [Theory]
    [InlineData("2026-12-14T23:30:00Z", "2026-12-15")] // winter, UTC+1: already the 15th in Sweden
    [InlineData("2026-06-14T22:30:00Z", "2026-06-15")] // summer, UTC+2: already the 15th in Sweden
    [InlineData("2026-12-15T22:30:00Z", "2026-12-15")] // winter: 23:30 in Sweden, still the 15th
    [InlineData("2026-06-15T22:30:00Z", "2026-06-16")] // summer: 00:30 in Sweden, already the 16th
    public async Task ListTodaysCompetitions_follows_the_date_in_Sweden_not_in_UTC(string utcNow, string swedishDate)
    {
        using var db = CreateDb();
        var date = DateOnly.Parse(swedishDate);
        AddCompetition(db, "Yesterday", date.AddDays(-1));
        AddCompetition(db, "Today", date);
        AddCompetition(db, "Tomorrow", date.AddDays(1));
        await db.SaveChangesAsync();
        var controller = new PublicController(db, new StockholmClock(DateTimeOffset.Parse(utcNow)));

        var response = await controller.ListTodaysCompetitions();

        Assert.Equal(["Today"], response.Value!.Select(c => c.Name));
    }

    [Fact]
    public void StockholmTimeProvider_is_one_hour_ahead_of_UTC_in_winter_and_two_in_summer()
    {
        var zone = new StockholmTimeProvider().LocalTimeZone;

        Assert.Equal(TimeSpan.FromHours(1), zone.GetUtcOffset(new DateTimeOffset(2026, 12, 15, 12, 0, 0, TimeSpan.Zero)));
        Assert.Equal(TimeSpan.FromHours(2), zone.GetUtcOffset(new DateTimeOffset(2026, 6, 15, 12, 0, 0, TimeSpan.Zero)));
    }

    private static Result Run(decimal time, int courseFaults = 0) =>
        new() { TimeSeconds = time, CourseFaults = courseFaults, IsCompleted = true };

    private static async Task<PublicController.PublicClassResultsDto> GetResultsAsync(
        AgiPulsDbContext db, Guid classId)
    {
        await db.SaveChangesAsync();
        var response = await CreateController(db).GetClassResults(classId);
        return response.Value!;
    }

    [Fact]
    public void Controller_requires_no_login()
    {
        Assert.Empty(typeof(PublicController).GetCustomAttributes(typeof(AuthorizeAttribute), inherit: true));
    }

    [Fact]
    public async Task ListCompetitions_returns_today_and_later_soonest_first()
    {
        using var db = CreateDb();
        AddCompetition(db, "Yesterday", Today.AddDays(-1));
        AddCompetition(db, "Later", Today.AddDays(30));
        AddCompetition(db, "Today", Today);
        await db.SaveChangesAsync();

        var response = await CreateController(db).ListCompetitions();

        Assert.Equal(["Today", "Later"], response.Value!.Select(c => c.Name));
    }

    [Fact]
    public async Task ListResultCompetitions_returns_today_and_earlier_latest_first()
    {
        using var db = CreateDb();
        AddCompetition(db, "Tomorrow", Today.AddDays(1));
        AddCompetition(db, "Old", Today.AddDays(-30));
        AddCompetition(db, "Today", Today);
        await db.SaveChangesAsync();

        var response = await CreateController(db).ListResultCompetitions();

        Assert.Equal(["Today", "Old"], response.Value!.Select(c => c.Name));
    }

    [Fact]
    public async Task ListTodaysCompetitions_returns_only_competitions_dated_today()
    {
        using var db = CreateDb();
        AddCompetition(db, "Yesterday", Today.AddDays(-1));
        AddCompetition(db, "Tomorrow", Today.AddDays(1));
        AddCompetition(db, "Second", Today);
        AddCompetition(db, "First", Today);
        await db.SaveChangesAsync();

        var response = await CreateController(db).ListTodaysCompetitions();

        Assert.Equal(["First", "Second"], response.Value!.Select(c => c.Name));
    }

    [Fact]
    public async Task ListTodaysCompetitions_is_empty_when_nothing_runs_today()
    {
        using var db = CreateDb();
        AddCompetition(db, "Tomorrow", Today.AddDays(1));
        await db.SaveChangesAsync();

        var response = await CreateController(db).ListTodaysCompetitions();

        Assert.Empty(response.Value!);
    }

    [Fact]
    public async Task GetCompetitionClasses_lists_every_class_with_its_entry_count()
    {
        using var db = CreateDb();
        var competition = AddCompetition(db, "Club Championship", Today.AddDays(7));
        var draft = AddClass(db, competition, ClassStatus.Draft, SizeCategory.XS);
        var started = AddClass(db, competition, ClassStatus.Started, SizeCategory.M);
        AddEntry(db, draft, null, "Rex", new Result());
        AddEntry(db, draft, null, "Fly", new Result());
        await db.SaveChangesAsync();

        var response = await CreateController(db).GetCompetitionClasses(competition.Id);

        var classes = response.Value!.Classes;
        Assert.Equal([draft.Id, started.Id], classes.Select(c => c.Id));
        Assert.Equal([2, 0], classes.Select(c => c.EntryCount));
    }

    [Fact]
    public async Task GetCompetitionClasses_returns_NotFound_for_unknown_competition()
    {
        using var db = CreateDb();

        var response = await CreateController(db).GetCompetitionClasses(Guid.NewGuid());

        Assert.IsType<NotFoundResult>(response.Result);
    }

    [Fact]
    public async Task GetStartList_lists_a_draft_class_alphabetically_without_start_numbers()
    {
        using var db = CreateDb();
        var competition = AddCompetition(db, "Club Championship", Today.AddDays(7));
        var classEntity = AddClass(db, competition, ClassStatus.Draft);
        // The order may already be generated while the class is a draft, and must not leak.
        AddEntry(db, classEntity, 1, "Zeta", new Result());
        AddEntry(db, classEntity, 2, "Åsa", new Result());
        AddEntry(db, classEntity, 3, "Alma", new Result());
        await db.SaveChangesAsync();

        var response = await CreateController(db).GetStartList(classEntity.Id);

        var startList = response.Value!;
        Assert.False(startList.StartListPublished);
        Assert.Equal(["Alma", "Zeta", "Åsa"], startList.Entries.Select(e => e.DogName));
        Assert.All(startList.Entries, e => Assert.Null(e.StartNumber));
    }

    [Fact]
    public async Task GetStartList_orders_a_draft_class_by_dog_name_then_handler_name()
    {
        using var db = CreateDb();
        var competition = AddCompetition(db, "Club Championship", Today.AddDays(7));
        var classEntity = AddClass(db, competition, ClassStatus.Draft);
        // The handler order (Anna, Zorro, Berit) differs from the dog order (Alma, Alma, Zeta).
        AddEntry(db, classEntity, null, "Zeta", new Result(), handlerName: "Anna");
        AddEntry(db, classEntity, null, "Alma", new Result(), handlerName: "Zorro");
        AddEntry(db, classEntity, null, "Alma", new Result(), handlerName: "Berit");
        await db.SaveChangesAsync();

        var response = await CreateController(db).GetStartList(classEntity.Id);

        var entries = response.Value!.Entries;
        Assert.Equal(["Alma", "Alma", "Zeta"], entries.Select(e => e.DogName));
        Assert.Equal(["Berit", "Zorro", "Anna"], entries.Select(e => e.HandlerName));
    }

    [Theory]
    [InlineData(ClassStatus.StartListPublished)]
    [InlineData(ClassStatus.Started)]
    [InlineData(ClassStatus.Finished)]
    public async Task GetStartList_lists_a_published_class_in_running_order_with_start_numbers(ClassStatus status)
    {
        using var db = CreateDb();
        var competition = AddCompetition(db, "Club Championship", Today.AddDays(7));
        var classEntity = AddClass(db, competition, status);
        AddEntry(db, classEntity, 1, "First", new Result());
        AddEntry(db, classEntity, 2, "Second", new Result());
        AddEntry(db, classEntity, 3, "Third", new Result());
        await db.SaveChangesAsync();

        // The organizer moves Third to the front: the start number stays, the running order changes.
        var third = await db.Entries.SingleAsync(e => e.StartNumber == 3);
        third.RunningOrder = 0;
        await db.SaveChangesAsync();

        var response = await CreateController(db).GetStartList(classEntity.Id);

        var startList = response.Value!;
        Assert.True(startList.StartListPublished);
        Assert.Equal(["Third", "First", "Second"], startList.Entries.Select(e => e.DogName));
        Assert.Equal([3, 1, 2], startList.Entries.Select(e => e.StartNumber));
    }

    [Fact]
    public async Task GetStartList_returns_NotFound_for_unknown_class()
    {
        using var db = CreateDb();

        var response = await CreateController(db).GetStartList(Guid.NewGuid());

        Assert.IsType<NotFoundResult>(response.Result);
    }

    [Theory]
    [InlineData(ClassStatus.Draft)]
    [InlineData(ClassStatus.StartListPublished)]
    public async Task GetStartList_never_exposes_the_handler_email_or_dog_birth_date(ClassStatus status)
    {
        using var db = CreateDb();
        var competition = AddCompetition(db, "Club Championship", Today.AddDays(7));
        var classEntity = AddClass(db, competition, status);
        AddEntry(db, classEntity, 1, "Rex", new Result());
        await db.SaveChangesAsync();

        var response = await CreateController(db).GetStartList(classEntity.Id);
        var json = JsonSerializer.Serialize(response.Value);

        Assert.DoesNotContain("secret@example.com", json);
        Assert.DoesNotContain("2022-01-01", json);
    }

    [Fact]
    public async Task GetCompetition_lists_only_started_and_finished_classes()
    {
        using var db = CreateDb();
        var competition = AddCompetition(db, "Club Championship", new DateOnly(2027, 5, 1));
        AddClass(db, competition, ClassStatus.Draft, SizeCategory.XS);
        AddClass(db, competition, ClassStatus.StartListPublished, SizeCategory.S);
        var started = AddClass(db, competition, ClassStatus.Started, SizeCategory.M);
        var finished = AddClass(db, competition, ClassStatus.Finished, SizeCategory.L);
        await db.SaveChangesAsync();

        var response = await CreateController(db).GetCompetition(competition.Id);

        Assert.Equal([started.Id, finished.Id], response.Value!.Classes.Select(c => c.Id));
    }

    // Today is 2026-12-15 in these tests.
    [Theory]
    [InlineData("2026-12-15", ClassStatus.Draft, true)]            // a class that has not started may still start
    [InlineData("2026-12-15", ClassStatus.StartListPublished, true)]
    [InlineData("2026-12-15", ClassStatus.Started, true)]
    [InlineData("2026-12-15", ClassStatus.Finished, false)]        // every class is finished
    [InlineData("2026-12-14", ClassStatus.Started, true)]          // yesterday: a class may run past midnight
    [InlineData("2026-12-13", ClassStatus.Draft, false)]           // an abandoned draft must not poll forever
    [InlineData("2026-12-13", ClassStatus.Started, false)]
    public async Task GetCompetition_says_whether_the_results_may_still_change(
        string date, ClassStatus otherClass, bool expected)
    {
        using var db = CreateDb();
        var competition = AddCompetition(db, "Club Championship", DateOnly.Parse(date));
        AddClass(db, competition, ClassStatus.Finished, SizeCategory.L);
        AddClass(db, competition, otherClass, SizeCategory.M);
        await db.SaveChangesAsync();

        var response = await CreateController(db).GetCompetition(competition.Id);

        Assert.Equal(expected, response.Value!.ResultsMayChange);
    }

    [Fact]
    public async Task GetCompetition_says_the_results_may_change_when_the_competition_has_no_classes_yet()
    {
        using var db = CreateDb();
        var competition = AddCompetition(db, "Club Championship", Today);
        await db.SaveChangesAsync();

        var response = await CreateController(db).GetCompetition(competition.Id);

        Assert.True(response.Value!.ResultsMayChange);
    }

    [Fact]
    public async Task GetCompetition_returns_NotFound_for_unknown_competition()
    {
        using var db = CreateDb();

        var response = await CreateController(db).GetCompetition(Guid.NewGuid());

        Assert.IsType<NotFoundResult>(response.Result);
    }

    [Theory]
    [InlineData(ClassStatus.Draft)]
    [InlineData(ClassStatus.StartListPublished)]
    public async Task GetClassResults_returns_NotFound_before_the_class_has_started(ClassStatus status)
    {
        using var db = CreateDb();
        var competition = AddCompetition(db, "Club Championship", new DateOnly(2027, 5, 1));
        var classEntity = AddClass(db, competition, status);
        await db.SaveChangesAsync();

        var response = await CreateController(db).GetClassResults(classEntity.Id);

        Assert.IsType<NotFoundResult>(response.Result);
    }

    // Today is 2026-12-15 in these tests.
    [Theory]
    [InlineData("2026-12-15", ClassStatus.Started, true)]
    [InlineData("2026-12-14", ClassStatus.Started, true)]      // yesterday: a class may run past midnight
    [InlineData("2026-12-13", ClassStatus.Started, false)]     // a class nobody finished long ago
    [InlineData("2026-12-15", ClassStatus.Finished, false)]
    public async Task GetClassResults_says_whether_the_results_may_still_change(
        string date, ClassStatus status, bool expected)
    {
        using var db = CreateDb();
        var competition = AddCompetition(db, "Club Championship", DateOnly.Parse(date));
        var classEntity = AddClass(db, competition, status);

        var results = await GetResultsAsync(db, classEntity.Id);

        Assert.Equal(expected, results.ClassInfo.ResultsMayChange);
    }

    [Fact]
    public async Task GetClassResults_orders_ranked_before_disqualified()
    {
        using var db = CreateDb();
        var competition = AddCompetition(db, "Club Championship", new DateOnly(2027, 5, 1));
        var classEntity = AddClass(db, competition, ClassStatus.Started);
        AddEntry(db, classEntity, 1, "Unscored", new Result { CourseFaults = 1 });
        AddEntry(db, classEntity, 2, "Disqualified", new Result { IsDisqualified = true });
        AddEntry(db, classEntity, 3, "Second", Run(35, courseFaults: 1));
        AddEntry(db, classEntity, 4, "First", Run(38));

        var results = await GetResultsAsync(db, classEntity.Id);

        Assert.Equal(["First", "Second", "Disqualified"], results.Entries.Select(e => e.DogName));
        Assert.Equal([1, 2, null], results.Entries.Select(e => e.Placement));
    }

    [Fact]
    public async Task GetClassResults_shows_no_numbers_for_disqualified_runs()
    {
        using var db = CreateDb();
        var competition = AddCompetition(db, "Club Championship", new DateOnly(2027, 5, 1));
        var classEntity = AddClass(db, competition, ClassStatus.Started);
        AddEntry(db, classEntity, 2, "Disqualified", new Result { IsDisqualified = true, TimeSeconds = 30 });

        var results = await GetResultsAsync(db, classEntity.Id);

        var entry = Assert.Single(results.Entries);
        Assert.Null(entry.TimeSeconds);
        Assert.Null(entry.CourseFaultPoints);
        Assert.Null(entry.TimeFaults);
        Assert.Null(entry.TotalFaults);
    }

    [Theory]
    [InlineData(ClassStatus.Started)]
    [InlineData(ClassStatus.Finished)]
    public async Task GetClassResults_leaves_out_runs_that_are_not_finished(ClassStatus status)
    {
        using var db = CreateDb();
        var competition = AddCompetition(db, "Club Championship", new DateOnly(2027, 5, 1));
        var classEntity = AddClass(db, competition, status);
        AddEntry(db, classEntity, 1, "Waiting", new Result());
        AddEntry(db, classEntity, 2, "Running", new Result { CourseFaults = 1 });

        var results = await GetResultsAsync(db, classEntity.Id);

        Assert.Empty(results.Entries);
    }

    [Fact]
    public async Task GetClassResults_lists_entries_without_a_start_number_last()
    {
        using var db = CreateDb();
        var competition = AddCompetition(db, "Club Championship", new DateOnly(2027, 5, 1));
        var classEntity = AddClass(db, competition, ClassStatus.Finished);
        AddEntry(db, classEntity, null, "Unnumbered", new Result { IsDisqualified = true });
        AddEntry(db, classEntity, 1, "Numbered", new Result { IsDisqualified = true });

        var results = await GetResultsAsync(db, classEntity.Id);

        Assert.Equal(["Numbered", "Unnumbered"], results.Entries.Select(e => e.DogName));
    }

    [Theory]
    [InlineData(ClassStatus.Started)]
    [InlineData(ClassStatus.Finished)]
    public async Task GetClassResults_leaves_out_entries_that_did_not_arrive(ClassStatus status)
    {
        using var db = CreateDb();
        var competition = AddCompetition(db, "Club Championship", new DateOnly(2027, 5, 1));
        var classEntity = AddClass(db, competition, status);
        AddEntry(db, classEntity, 1, "Absent", new Result { AttendanceStatus = AttendanceStatus.NotArrived });
        AddEntry(db, classEntity, 2, "Present", Run(35));

        var results = await GetResultsAsync(db, classEntity.Id);

        var entry = Assert.Single(results.Entries);
        Assert.Equal("Present", entry.DogName);
        Assert.Equal(ScoreState.Ranked, entry.State);
    }

    [Fact]
    public async Task GetClassResults_shows_no_time_when_the_rule_set_takes_none()
    {
        using var db = CreateDb();
        var competition = AddCompetition(db, "Club Championship", new DateOnly(2027, 5, 1));
        var classEntity = AddClass(db, competition, ClassStatus.Started, allowNoTimeResults: true);
        AddEntry(db, classEntity, 1, "Clear", Run(35));

        var results = await GetResultsAsync(db, classEntity.Id);

        Assert.False(results.ClassInfo.TimeTaken);
        Assert.Null(Assert.Single(results.Entries).TimeSeconds);
    }

    [Fact]
    public async Task GetClassResults_never_exposes_the_handler_email_or_dog_birth_date()
    {
        using var db = CreateDb();
        var competition = AddCompetition(db, "Club Championship", new DateOnly(2027, 5, 1));
        var classEntity = AddClass(db, competition, ClassStatus.Finished);
        AddEntry(db, classEntity, 1, "Rex", Run(35));

        var json = JsonSerializer.Serialize(await GetResultsAsync(db, classEntity.Id));

        Assert.DoesNotContain("secret@example.com", json);
        Assert.DoesNotContain("2022-01-01", json);
    }
}
