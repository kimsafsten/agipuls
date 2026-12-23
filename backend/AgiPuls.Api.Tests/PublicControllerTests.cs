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
        string? handlerName = null, int? runningOrder = null)
    {
        var handler = new Handler { Name = handlerName ?? $"{dogName}s förare", Email = "secret@example.com" };
        var dog = new Dog
        {
            Name = dogName,
            Breed = "Border Collie",
            DateOfBirth = new DateOnly(2022, 1, 1),
            HandlerId = handler.Id,
        };
        var entry = new Entry { DogId = dog.Id, ClassId = classEntity.Id, StartNumber = startNumber, RunningOrder = runningOrder ?? startNumber };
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
    public async Task GetCompetitionClasses_does_not_count_struck_entries()
    {
        using var db = CreateDb();
        var competition = AddCompetition(db, "Club Championship", Today.AddDays(7));
        var draft = AddClass(db, competition, ClassStatus.Draft, SizeCategory.XS);
        AddEntry(db, draft, null, "Rex", new Result());
        AddEntry(db, draft, null, "Fly", new Result());
        await db.SaveChangesAsync();
        db.Entries.First(e => e.ClassId == draft.Id).IsStruck = true;
        await db.SaveChangesAsync();

        var response = await CreateController(db).GetCompetitionClasses(competition.Id);

        Assert.Equal(1, Assert.Single(response.Value!.Classes).EntryCount);
    }

    [Fact]
    public async Task GetStartList_marks_a_struck_entry_but_keeps_it_on_the_list()
    {
        using var db = CreateDb();
        var competition = AddCompetition(db, "Club Championship", Today.AddDays(7));
        var classEntity = AddClass(db, competition, ClassStatus.StartListPublished);
        AddEntry(db, classEntity, 1, "Rex", new Result());
        AddEntry(db, classEntity, 2, "Fly", new Result());
        await db.SaveChangesAsync();
        db.Entries.Single(e => e.StartNumber == 2).IsStruck = true;
        await db.SaveChangesAsync();

        var response = await CreateController(db).GetStartList(classEntity.Id);

        Assert.Equal([("Rex", false), ("Fly", true)], response.Value!.Entries.Select(e => (e.DogName, e.IsStruck)));
    }

    [Fact]
    public async Task GetClassResults_leaves_out_a_struck_entry_and_does_not_list_it_up_next()
    {
        using var db = CreateDb();
        var competition = AddCompetition(db, "Club Championship", Today);
        var classEntity = AddClass(db, competition, ClassStatus.Started);
        AddEntry(db, classEntity, 1, "Rex", Run(30));
        AddEntry(db, classEntity, 2, "Fly", new Result());
        AddEntry(db, classEntity, 3, "Zorro", new Result());
        await db.SaveChangesAsync();
        db.Entries.Single(e => e.StartNumber == 1).IsStruck = true;
        db.Entries.Single(e => e.StartNumber == 2).IsStruck = true;
        await db.SaveChangesAsync();

        var dto = await GetResultsAsync(db, classEntity.Id);

        Assert.Empty(dto.Entries);
        Assert.Equal(["Zorro"], dto.UpNext.Select(e => e.DogName));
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
        AddEntry(db, started, 1, "Rex", new Result());
        AddEntry(db, finished, 1, "Fly", new Result());
        await db.SaveChangesAsync();

        var response = await CreateController(db).GetCompetition(competition.Id);

        Assert.Equal([started.Id, finished.Id], response.Value!.Classes.Select(c => c.Id));
    }

    // A class without entries has no results to show, even when the secretariat has started or finished it.
    [Theory]
    [InlineData(ClassStatus.Started)]
    [InlineData(ClassStatus.Finished)]
    public async Task GetCompetition_leaves_out_a_class_without_entries(ClassStatus status)
    {
        using var db = CreateDb();
        var competition = AddCompetition(db, "Club Championship", Today);
        AddClass(db, competition, status, SizeCategory.S);
        var withEntry = AddClass(db, competition, status, SizeCategory.M);
        AddEntry(db, withEntry, 1, "Rex", new Result());
        await db.SaveChangesAsync();

        var response = await CreateController(db).GetCompetition(competition.Id);

        Assert.Equal([withEntry.Id], response.Value!.Classes.Select(c => c.Id));
    }

    [Fact]
    public async Task GetCompetition_leaves_out_a_class_where_every_entry_is_struck()
    {
        using var db = CreateDb();
        var competition = AddCompetition(db, "Club Championship", Today);
        var classEntity = AddClass(db, competition, ClassStatus.Finished);
        AddEntry(db, classEntity, 1, "Rex", new Result());
        await db.SaveChangesAsync();
        db.Entries.Single().IsStruck = true;
        await db.SaveChangesAsync();

        var response = await CreateController(db).GetCompetition(competition.Id);

        Assert.Empty(response.Value!.Classes);
    }

    // A hidden class may still get an entry, so it must keep the page polling until it is finished.
    [Fact]
    public async Task GetCompetition_still_says_the_results_may_change_when_only_an_empty_class_is_started()
    {
        using var db = CreateDb();
        var competition = AddCompetition(db, "Club Championship", Today);
        AddClass(db, competition, ClassStatus.Started);
        await db.SaveChangesAsync();

        var response = await CreateController(db).GetCompetition(competition.Id);

        Assert.Empty(response.Value!.Classes);
        Assert.True(response.Value.ResultsMayChange);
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

    // Three ranked runs (the faulty one is third) and a disqualified one, in a class that has the given settings.
    private static async Task<PublicController.PublicClassResultsDto> GetAwardResultsAsync(
        ClassStatus status, AwardSetting prize, AwardSetting rosette)
    {
        using var db = CreateDb();
        var competition = AddCompetition(db, "Cup", Today);
        var classEntity = AddClass(db, competition, status);
        classEntity.Prize = prize;
        classEntity.Rosette = rosette;
        AddEntry(db, classEntity, 1, "Clear", Run(30));
        AddEntry(db, classEntity, 2, "Faulty", Run(31, courseFaults: 1));
        AddEntry(db, classEntity, 3, "Slow clear", Run(36));
        AddEntry(db, classEntity, 4, "Out", new Result { IsDisqualified = true });

        return await GetResultsAsync(db, classEntity.Id);
    }

    [Fact]
    public async Task GetClassResults_marks_who_gets_a_prize_and_a_rosette_once_the_class_is_finished()
    {
        var results = await GetAwardResultsAsync(
            ClassStatus.Finished, new AwardSetting(AwardRule.Top3, null, true), new AwardSetting(AwardRule.AllFinished, null, false));

        Assert.Equal(["Clear", "Slow clear", "Faulty", "Out"], results.Entries.Select(e => e.DogName));
        Assert.Equal([true, true, false, false], results.Entries.Select(e => e.HasPrize));
        Assert.Equal([true, true, true, false], results.Entries.Select(e => e.HasRosette));
    }

    [Fact]
    public async Task GetClassResults_gives_no_awards_while_the_class_is_still_running()
    {
        var results = await GetAwardResultsAsync(
            ClassStatus.Started, new AwardSetting(AwardRule.AllFinished, null, false), new AwardSetting(AwardRule.AllFinished, null, false));

        Assert.All(results.Entries, e => Assert.False(e.HasPrize || e.HasRosette));
    }

    [Fact]
    public async Task GetClassResults_gives_no_awards_when_the_settings_are_unset()
    {
        var results = await GetAwardResultsAsync(ClassStatus.Finished, AwardSetting.Unset, AwardSetting.Unset);

        Assert.All(results.Entries, e => Assert.False(e.HasPrize || e.HasRosette));
        Assert.Equal(AwardSetting.Unset, results.ClassInfo.Prize);
    }

    [Fact]
    public async Task GetClassResults_tells_the_settings_so_the_list_can_say_what_they_are()
    {
        var prize = new AwardSetting(AwardRule.Count, 2, true);
        var rosette = new AwardSetting(AwardRule.BestPercent15, null, false);

        var results = await GetAwardResultsAsync(ClassStatus.Finished, prize, rosette);

        Assert.Equal(prize, results.ClassInfo.Prize);
        Assert.Equal(rosette, results.ClassInfo.Rosette);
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

    [Fact]
    public async Task GetClassResults_lists_the_next_three_dogs_in_running_order()
    {
        using var db = CreateDb();
        var competition = AddCompetition(db, "Club Championship", new DateOnly(2027, 5, 1));
        var classEntity = AddClass(db, competition, ClassStatus.Started);
        AddEntry(db, classEntity, 1, "Done", Run(35));
        AddEntry(db, classEntity, 2, "Next1", new Result(), handlerName: "Anna");
        AddEntry(db, classEntity, 3, "Next2", new Result());
        AddEntry(db, classEntity, 4, "Next3", new Result());
        AddEntry(db, classEntity, 5, "TooFarAhead", new Result());

        var results = await GetResultsAsync(db, classEntity.Id);

        Assert.Equal(["Next1", "Next2", "Next3"], results.UpNext.Select(e => e.DogName));
        Assert.Equal([2, 3, 4], results.UpNext.Select(e => e.StartNumber));
        Assert.Equal("Anna", results.UpNext[0].HandlerName);
    }

    [Fact]
    public async Task GetClassResults_up_next_follows_running_order_not_start_number()
    {
        using var db = CreateDb();
        var competition = AddCompetition(db, "Club Championship", new DateOnly(2027, 5, 1));
        var classEntity = AddClass(db, competition, ClassStatus.Started);
        AddEntry(db, classEntity, 1, "MovedLast", new Result(), runningOrder: 3);
        AddEntry(db, classEntity, 2, "MovedFirst", new Result(), runningOrder: 1);
        AddEntry(db, classEntity, 3, "Middle", new Result(), runningOrder: 2);

        var results = await GetResultsAsync(db, classEntity.Id);

        Assert.Equal(["MovedFirst", "Middle", "MovedLast"], results.UpNext.Select(e => e.DogName));
        Assert.Equal([2, 3, 1], results.UpNext.Select(e => e.StartNumber));
    }

    [Fact]
    public async Task GetClassResults_up_next_skips_dogs_that_are_over_or_absent_whatever_their_place_in_the_order()
    {
        using var db = CreateDb();
        var competition = AddCompetition(db, "Club Championship", new DateOnly(2027, 5, 1));
        var classEntity = AddClass(db, competition, ClassStatus.Started);
        AddEntry(db, classEntity, 1, "Absent", new Result { AttendanceStatus = AttendanceStatus.NotArrived });
        AddEntry(db, classEntity, 2, "Waiting", new Result());
        AddEntry(db, classEntity, 3, "ScoredOutOfOrder", Run(35));
        AddEntry(db, classEntity, 4, "Disqualified", new Result { IsDisqualified = true });
        AddEntry(db, classEntity, 5, "AlsoWaiting", new Result());

        var results = await GetResultsAsync(db, classEntity.Id);

        Assert.Equal(["Waiting", "AlsoWaiting"], results.UpNext.Select(e => e.DogName));
    }

    [Fact]
    public async Task GetClassResults_up_next_is_empty_when_every_dog_has_run()
    {
        using var db = CreateDb();
        var competition = AddCompetition(db, "Club Championship", new DateOnly(2027, 5, 1));
        var classEntity = AddClass(db, competition, ClassStatus.Started);
        AddEntry(db, classEntity, 1, "Done", Run(35));

        var results = await GetResultsAsync(db, classEntity.Id);

        Assert.Empty(results.UpNext);
    }

    [Fact]
    public async Task GetClassResults_latest_is_the_last_finished_dog_in_running_order()
    {
        using var db = CreateDb();
        var competition = AddCompetition(db, "Club Championship", new DateOnly(2027, 5, 1));
        var classEntity = AddClass(db, competition, ClassStatus.Started);
        AddEntry(db, classEntity, 1, "First", Run(35));
        AddEntry(db, classEntity, 2, "Second", Run(36));
        AddEntry(db, classEntity, 3, "Waiting", new Result());

        var results = await GetResultsAsync(db, classEntity.Id);

        var latest = Assert.Single(results.Entries, e => e.EntryId == results.LatestEntryId);
        Assert.Equal("Second", latest.DogName);
    }

    [Fact]
    public async Task GetClassResults_latest_can_be_a_disqualified_dog()
    {
        using var db = CreateDb();
        var competition = AddCompetition(db, "Club Championship", new DateOnly(2027, 5, 1));
        var classEntity = AddClass(db, competition, ClassStatus.Started);
        AddEntry(db, classEntity, 1, "Ranked", Run(35));
        AddEntry(db, classEntity, 2, "Disqualified", new Result { IsDisqualified = true });

        var results = await GetResultsAsync(db, classEntity.Id);

        var latest = Assert.Single(results.Entries, e => e.EntryId == results.LatestEntryId);
        Assert.Equal("Disqualified", latest.DogName);
    }

    [Fact]
    public async Task GetClassResults_has_no_latest_before_any_dog_has_finished()
    {
        using var db = CreateDb();
        var competition = AddCompetition(db, "Club Championship", new DateOnly(2027, 5, 1));
        var classEntity = AddClass(db, competition, ClassStatus.Started);
        AddEntry(db, classEntity, 1, "Waiting", new Result());

        var results = await GetResultsAsync(db, classEntity.Id);

        Assert.Null(results.LatestEntryId);
    }

    [Theory]
    [InlineData("2027-05-01", ClassStatus.Finished)]
    [InlineData("2026-12-13", ClassStatus.Started)] // left running on an old competition
    public async Task GetClassResults_shows_no_up_next_or_latest_when_the_class_is_not_running(
        string date, ClassStatus status)
    {
        using var db = CreateDb();
        var competition = AddCompetition(db, "Club Championship", DateOnly.Parse(date));
        var classEntity = AddClass(db, competition, status);
        AddEntry(db, classEntity, 1, "Done", Run(35));
        AddEntry(db, classEntity, 2, "Waiting", new Result());

        var results = await GetResultsAsync(db, classEntity.Id);

        Assert.Empty(results.UpNext);
        Assert.Null(results.LatestEntryId);
        Assert.Single(results.Entries);
    }

    [Fact]
    public async Task GetClassResults_up_next_never_exposes_more_than_start_number_dog_and_handler()
    {
        using var db = CreateDb();
        var competition = AddCompetition(db, "Club Championship", new DateOnly(2027, 5, 1));
        var classEntity = AddClass(db, competition, ClassStatus.Started);
        AddEntry(db, classEntity, 1, "Waiting", new Result());

        var json = JsonSerializer.Serialize((await GetResultsAsync(db, classEntity.Id)).UpNext);

        Assert.DoesNotContain("secret@example.com", json);
        Assert.DoesNotContain("2022-01-01", json);
        Assert.DoesNotContain("Border Collie", json);
    }
}
