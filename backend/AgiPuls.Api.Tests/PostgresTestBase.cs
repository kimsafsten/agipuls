using System.Security.Claims;
using AgiPuls.Api.Controllers;
using AgiPuls.Api.Data;
using AgiPuls.Api.Models;
using AgiPuls.Api.Ordering;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Npgsql;

namespace AgiPuls.Api.Tests;

// Gives each test its own PostgreSQL database, built by the real migrations, with an organizer, a
// rule set and a competition in it. xUnit makes a new instance per test, so no test sees the data of
// another and they can run in parallel. The database is dropped when the test is done.
//
// Foreign keys are on here, unlike in DraftStartOrderTests, so everything a test adds needs the rows
// it points at.
public abstract class PostgresTestBase : IAsyncLifetime
{
    private readonly string _databaseName = $"agipuls_test_{Guid.NewGuid():N}";
    private string _serverConnectionString = "";
    private string _connectionString = "";

    protected Guid OrganizerId { get; private set; }
    protected Guid RuleSetId { get; private set; }
    protected Guid CompetitionId { get; private set; }

    public async Task InitializeAsync()
    {
        _serverConnectionString = await PostgresServer.GetConnectionStringAsync();
        await ExecuteOnServerAsync($"CREATE DATABASE \"{_databaseName}\"");

        // xUnit may not call DisposeAsync when InitializeAsync fails, so a failure from here on
        // drops the database itself. Otherwise it would stay on a server that is not a throwaway.
        try
        {
            await SetUpDatabaseAsync();
        }
        catch
        {
            await DisposeAsync();
            throw;
        }
    }

    private async Task SetUpDatabaseAsync()
    {
        // Pooling is off, so that no open connection can keep the database from being dropped.
        _connectionString = new NpgsqlConnectionStringBuilder(_serverConnectionString)
        {
            Database = _databaseName,
            Pooling = false,
        }.ConnectionString;

        await using var db = CreateDb();
        await db.Database.MigrateAsync();

        var organizer = new Organizer { Name = "Test organizer", Email = "organizer@example.com", PasswordHash = "x" };
        var ruleSet = new RuleSet { Name = "Official rules" };
        var competition = new Competition
        {
            OrganizerId = organizer.Id,
            Name = "Club Championship",
            Location = "Malmö",
            Date = new DateOnly(2027, 5, 1),
            ContactEmail = "admin@example.com",
        };
        db.AddRange(organizer, ruleSet, competition);
        await db.SaveChangesAsync();

        OrganizerId = organizer.Id;
        RuleSetId = ruleSet.Id;
        CompetitionId = competition.Id;
    }

    public async Task DisposeAsync() =>
        await ExecuteOnServerAsync($"DROP DATABASE IF EXISTS \"{_databaseName}\" WITH (FORCE)");

    private async Task ExecuteOnServerAsync(string sql)
    {
        await using var connection = new NpgsqlConnection(_serverConnectionString);
        await connection.OpenAsync();
        await using var command = new NpgsqlCommand(sql, connection);
        await command.ExecuteNonQueryAsync();
    }

    // A context of its own, like each request gets in the app.
    protected AgiPulsDbContext CreateDb(params IInterceptor[] interceptors) =>
        new(new DbContextOptionsBuilder<AgiPulsDbContext>()
            .UseNpgsql(_connectionString)
            .AddInterceptors(interceptors)
            .Options);

    // A controller signed in as the organizer, on a context of its own.
    protected T Controller<T>(Func<AgiPulsDbContext, T> create, params IInterceptor[] interceptors)
        where T : ControllerBase
    {
        var controller = create(CreateDb(interceptors));
        var user = new ClaimsPrincipal(new ClaimsIdentity(
        [
            new Claim(ClaimTypes.Role, "Admin"),
            new Claim("OrganizerId", OrganizerId.ToString()),
        ]));
        controller.ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext { User = user } };
        return controller;
    }

    protected async Task<Guid> SeedClassAsync(
        ClassType type = ClassType.A, SizeCategory size = SizeCategory.M, ClassStatus status = ClassStatus.Draft)
    {
        await using var db = CreateDb();
        var classEntity = new Class
        {
            CompetitionId = CompetitionId,
            RuleSetId = RuleSetId,
            Type = type,
            Level = ClassLevel.Blabar,
            SizeCategory = size,
            Status = status,
        };
        db.Classes.Add(classEntity);
        await db.SaveChangesAsync();
        return classEntity.Id;
    }

    // Each dog gets its own handler.
    protected async Task<Guid> SeedEntryAsync(Guid classId, string dogName, int? number = null)
    {
        await using var db = CreateDb();
        var handler = new Handler { Name = "Anna Andersson", Email = $"{dogName}@example.com" };
        var dog = new Dog
        {
            Name = dogName,
            Breed = "Border Collie",
            DateOfBirth = new DateOnly(2022, 6, 5),
            HandlerId = handler.Id,
        };
        var entry = new Entry { DogId = dog.Id, ClassId = classId, StartNumber = number, RunningOrder = number };
        db.AddRange(handler, dog, entry);
        await db.SaveChangesAsync();
        return entry.Id;
    }

    // Dog name, start number and running order, in running order.
    protected async Task<List<(string, int?, int?)>> NumbersAsync(Guid classId)
    {
        await using var db = CreateDb();
        var entries = await db.Entries.Where(e => e.ClassId == classId).Include(e => e.Dog).ToListAsync();
        return RunningOrderMover.InRunningOrder(entries)
            .Select(e => (e.Dog!.Name, e.StartNumber, e.RunningOrder))
            .ToList();
    }
}
