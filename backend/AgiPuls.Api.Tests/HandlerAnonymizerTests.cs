using AgiPuls.Api.Data;
using AgiPuls.Api.Models;
using AgiPuls.Api.Privacy;
using Microsoft.EntityFrameworkCore;

namespace AgiPuls.Api.Tests;

public class HandlerAnonymizerTests
{
    private static readonly DateOnly Today = new(2026, 12, 21);

    private static AgiPulsDbContext CreateDb() =>
        new(new DbContextOptionsBuilder<AgiPulsDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString())
            .Options);

    private static Handler AddHandler(AgiPulsDbContext db, string name = "Anna Andersson")
    {
        var handler = new Handler { Name = name, Email = "anna@example.com" };
        db.Handlers.Add(handler);

        return handler;
    }

    // Enters one of the handler's dogs in a competition held that many days ago.
    private static void Enter(AgiPulsDbContext db, Handler handler, int daysAgo, bool struck = false)
    {
        var competition = new Competition
        {
            Name = "Club Championship",
            Location = "Malmö",
            Date = Today.AddDays(-daysAgo),
            ContactEmail = "club@example.com",
        };
        var classEntity = new Class { CompetitionId = competition.Id };
        var dog = new Dog { Name = "Bella", Breed = "", HandlerId = handler.Id, Handler = handler };

        db.Competitions.Add(competition);
        db.Classes.Add(classEntity);
        db.Entries.Add(new Entry { DogId = dog.Id, Dog = dog, ClassId = classEntity.Id, IsStruck = struck });
    }

    private static async Task<int> Anonymize(AgiPulsDbContext db)
    {
        await db.SaveChangesAsync();

        return await HandlerAnonymizer.AnonymizeExpiredAsync(db, new FixedClock(Today));
    }

    [Theory]
    [InlineData("Anna Andersson", "A.A.")]
    [InlineData("  anna-karin   berg ", "A.B.")]
    [InlineData("Åke östberg", "Å.Ö.")]
    [InlineData("Madonna", "M.")]
    [InlineData("Anna (Ankan) Berg", "A.A.B.")]
    [InlineData("123", "–")]
    public void Initials_are_the_first_letter_of_each_word(string name, string expected) =>
        Assert.Equal(expected, HandlerAnonymizer.Initials(name));

    [Theory]
    [InlineData(10)]
    [InlineData(400)]
    public async Task A_handler_is_anonymized_from_the_tenth_day_after_the_competition(int daysAgo)
    {
        using var db = CreateDb();
        var handler = AddHandler(db);
        Enter(db, handler, daysAgo);

        Assert.Equal(1, await Anonymize(db));

        Assert.Equal("A.A.", handler.Name);
        Assert.Equal("", handler.Email);
        Assert.NotNull(handler.AnonymizedAt);
    }

    [Theory]
    [InlineData(9)]
    [InlineData(0)]
    [InlineData(-30)] // upcoming
    public async Task A_handler_is_kept_until_then(int daysAgo)
    {
        using var db = CreateDb();
        var handler = AddHandler(db);
        Enter(db, handler, daysAgo);

        Assert.Equal(0, await Anonymize(db));

        Assert.Equal("Anna Andersson", handler.Name);
        Assert.Equal("anna@example.com", handler.Email);
    }

    [Fact]
    public async Task A_handler_with_a_recent_entry_is_kept_even_with_an_old_one()
    {
        using var db = CreateDb();
        var handler = AddHandler(db);
        Enter(db, handler, daysAgo: 100);
        Enter(db, handler, daysAgo: 1);

        Assert.Equal(0, await Anonymize(db));

        Assert.Equal("Anna Andersson", handler.Name);
    }

    [Fact]
    public async Task A_struck_entry_does_not_keep_the_data_any_longer()
    {
        using var db = CreateDb();
        var handler = AddHandler(db);
        Enter(db, handler, daysAgo: 10, struck: true);

        Assert.Equal(1, await Anonymize(db));
    }

    [Fact]
    public async Task A_handler_without_entries_is_anonymized()
    {
        using var db = CreateDb();
        var handler = AddHandler(db);

        Assert.Equal(1, await Anonymize(db));

        Assert.Equal("", handler.Email);
    }

    [Fact]
    public async Task A_second_run_changes_nothing()
    {
        using var db = CreateDb();
        var handler = AddHandler(db);
        Enter(db, handler, daysAgo: 10);
        await Anonymize(db);
        var first = handler.AnonymizedAt;

        Assert.Equal(0, await Anonymize(db));

        Assert.Equal(first, handler.AnonymizedAt);
    }
}
