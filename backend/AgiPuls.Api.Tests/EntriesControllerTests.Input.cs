using AgiPuls.Api.Controllers;
using AgiPuls.Api.Models;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace AgiPuls.Api.Tests;

// What an organizer may type for a handler and a dog, by hand and in an imported spreadsheet.
public partial class EntriesControllerTests
{
    private static string?[] RowWith(int column, string value)
    {
        var row = ValidRow();
        row[column] = value;
        return row;
    }

    [Theory]
    [InlineData("HandlerName", 100, true)]
    [InlineData("HandlerName", 101, false)]
    [InlineData("HandlerEmail", 254, true)]
    [InlineData("HandlerEmail", 255, false)]
    [InlineData("DogName", 50, true)]
    [InlineData("DogName", 51, false)]
    [InlineData("DogBreed", 50, true)]
    [InlineData("DogBreed", 51, false)]
    public async Task AddManual_LimitsTheLengthOfWhatIsTyped(string field, int length, bool accepted)
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var competitionId = await SeedCompetitionAsync(db, organizerId);
        var classId = await SeedClassAsync(db, competitionId, ClassType.A, ClassLevel.Blabar, SizeCategory.M);
        var controller = CreateController(db, organizerId);
        var value = new string('a', length);
        var request = new EntriesController.AddEntryRequest(
            field == "HandlerName" ? value : "Anna Andersson",
            field == "HandlerEmail" ? value : "anna@example.com",
            field == "DogName" ? value : "Rex",
            field == "DogBreed" ? value : "Border Collie",
            new DateOnly(2022, 6, 5),
            [classId]);

        var result = await controller.AddManual(competitionId, request);

        Assert.Equal(accepted, result.Result is null);
        Assert.Equal(accepted ? 1 : 0, await db.Entries.CountAsync());
    }

    [Theory]
    [InlineData("1900-01-01", true)]
    [InlineData("1899-12-31", false)]
    [InlineData("0001-01-01", false)]
    public async Task AddManual_RefusesADateOfBirthBefore1900(string dateOfBirth, bool accepted)
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var competitionId = await SeedCompetitionAsync(db, organizerId);
        var classId = await SeedClassAsync(db, competitionId, ClassType.A, ClassLevel.Blabar, SizeCategory.M);
        var controller = CreateController(db, organizerId);
        var request = new EntriesController.AddEntryRequest(
            "Anna Andersson", "anna@example.com", "Rex", "Border Collie", DateOnly.Parse(dateOfBirth), [classId]);

        var result = await controller.AddManual(competitionId, request);

        Assert.Equal(accepted, result.Result is null);
    }

    [Theory]
    [InlineData(0, 100, "HandlerName must be at most 100 characters.")]
    [InlineData(2, 255, "HandlerEmail must be at most 254 characters.")]
    [InlineData(3, 51, "DogName must be at most 50 characters.")]
    [InlineData(4, 51, "DogBreed must be at most 50 characters.")]
    public async Task Import_WithTooLongValue_SkipsTheRowAndImportsTheRest(int column, int length, string reason)
    {
        using var db = CreateDb();
        var (controller, competitionId) = await SetUpImportAsync(db);

        var result = await controller.Import(
            competitionId, BuildXlsxFile([RowWith(column, new string('a', length)), ValidRow()]));

        Assert.Equal(1, result.Value!.ImportedCount);
        Assert.Equal(new EntriesController.SkippedRow(2, reason), Assert.Single(result.Value.SkippedRows));
    }

    [Fact]
    public async Task Import_WithAHandlerNameMadeOfTwoCells_CountsThemTogether()
    {
        using var db = CreateDb();
        var (controller, competitionId) = await SetUpImportAsync(db);
        var row = ValidRow();
        row[0] = new string('a', 50);
        row[1] = new string('b', 50);

        var result = await controller.Import(competitionId, BuildXlsxFile([row]));

        Assert.Equal(0, result.Value!.ImportedCount);
        Assert.Equal("HandlerName must be at most 100 characters.", Assert.Single(result.Value.SkippedRows).Reason);
    }

    [Theory]
    [InlineData("0000")]
    [InlineData("0001")]
    [InlineData("1899")]
    [InlineData("1899-12-31")]
    public async Task Import_WithADateOfBirthBefore1900_SkipsTheRowInsteadOfFailing(string dateOfBirth)
    {
        using var db = CreateDb();
        var (controller, competitionId) = await SetUpImportAsync(db);

        var result = await controller.Import(
            competitionId, BuildXlsxFile([RowWith(5, dateOfBirth), ValidRow()]));

        Assert.Equal(1, result.Value!.ImportedCount);
        var skipped = Assert.Single(result.Value.SkippedRows);
        Assert.Equal(2, skipped.Row);
        Assert.StartsWith("Unparseable date of birth", skipped.Reason);
    }

    [Theory]
    [InlineData("1900")]
    [InlineData("1900-01-01")]
    public async Task Import_WithADateOfBirthFrom1900_ReadsIt(string dateOfBirth)
    {
        using var db = CreateDb();
        var (controller, competitionId) = await SetUpImportAsync(db);

        var result = await controller.Import(competitionId, BuildXlsxFile([RowWith(5, dateOfBirth)]));

        Assert.Equal(1, result.Value!.ImportedCount);
    }
}
