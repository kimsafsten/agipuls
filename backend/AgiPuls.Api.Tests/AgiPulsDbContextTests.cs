using AgiPuls.Api.Data;
using AgiPuls.Api.Models;
using Microsoft.EntityFrameworkCore;

namespace AgiPuls.Api.Tests;

public class AgiPulsDbContextTests
{
    private static DbContextOptions<AgiPulsDbContext> CreateOptions(string databaseName) =>
        new DbContextOptionsBuilder<AgiPulsDbContext>()
            .UseInMemoryDatabase(databaseName)
            .Options;

    private static (Guid entryId, Guid resultId) SeedEntryWithResult(DbContextOptions<AgiPulsDbContext> options)
    {
        using var db = new AgiPulsDbContext(options);
        var handler = new Handler { Name = "H", Email = "h@example.com" };
        var dog = new Dog { Name = "D", Breed = "B", HandlerId = handler.Id, Handler = handler };
        var organizer = new Organizer { Name = "O", Email = "o@example.com", PasswordHash = "x" };
        var competition = new Competition { Name = "C", Location = "L", ContactEmail = "c@example.com", OrganizerId = organizer.Id };
        var ruleSet = new RuleSet { Name = "R" };
        var klass = new Class { CompetitionId = competition.Id, RuleSetId = ruleSet.Id, JudgeName = "J" };
        var entry = new Entry { DogId = dog.Id, Dog = dog, ClassId = klass.Id };
        var result = new Result { EntryId = entry.Id };

        db.AddRange(handler, dog, organizer, competition, ruleSet, klass, entry, result);
        db.SaveChanges();

        return (entry.Id, result.Id);
    }

    [Fact]
    public void SaveChanges_OnInsert_AssignsANonEmptyRowVersion()
    {
        var options = CreateOptions(Guid.NewGuid().ToString());

        var (_, resultId) = SeedEntryWithResult(options);

        using var db = new AgiPulsDbContext(options);
        var result = db.Results.Single(r => r.Id == resultId);
        Assert.NotEmpty(result.RowVersion);
    }

    [Fact]
    public void SaveChanges_OnUpdate_ChangesTheRowVersion()
    {
        var options = CreateOptions(Guid.NewGuid().ToString());
        var (_, resultId) = SeedEntryWithResult(options);

        byte[] rowVersionBeforeUpdate;
        using (var db = new AgiPulsDbContext(options))
        {
            rowVersionBeforeUpdate = db.Results.Single(r => r.Id == resultId).RowVersion;
        }

        using (var db = new AgiPulsDbContext(options))
        {
            var result = db.Results.Single(r => r.Id == resultId);
            result.Refusals = 1;
            db.SaveChanges();
        }

        using var verifyDb = new AgiPulsDbContext(options);
        var updated = verifyDb.Results.Single(r => r.Id == resultId);
        Assert.NotEqual(rowVersionBeforeUpdate, updated.RowVersion);
    }

    [Fact]
    public void SaveChanges_WhenAnotherProcessUpdatedTheRowFirst_ThrowsConcurrencyException()
    {
        var options = CreateOptions(Guid.NewGuid().ToString());
        var (_, resultId) = SeedEntryWithResult(options);

        using var firstDb = new AgiPulsDbContext(options);
        var firstLoad = firstDb.Results.Single(r => r.Id == resultId);

        using (var secondDb = new AgiPulsDbContext(options))
        {
            var secondLoad = secondDb.Results.Single(r => r.Id == resultId);
            secondLoad.Refusals = 1;
            secondDb.SaveChanges();
        }

        firstLoad.Refusals = 2;
        Assert.Throws<DbUpdateConcurrencyException>(() => firstDb.SaveChanges());
    }
}
