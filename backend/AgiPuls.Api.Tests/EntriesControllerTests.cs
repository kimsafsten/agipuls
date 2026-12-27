using System.Security.Claims;
using System.Text;
using AgiPuls.Api.Controllers;
using AgiPuls.Api.Data;
using AgiPuls.Api.Models;
using AgiPuls.Api.Spreadsheets;
using ClosedXML.Excel;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Npgsql;

namespace AgiPuls.Api.Tests;

public partial class EntriesControllerTests
{
    private static readonly string[] Headers =
    [
        "Förarens förnamn:", "Förarens efternamn:", "Epost:", "Hundens tilltalsnamn:",
        "Hundens ras (valfri):", "Född:", "Hundens storlek", "Klasser",
    ];

    private static AgiPulsDbContext CreateDb() => CreateDb(Guid.NewGuid().ToString());

    private static AgiPulsDbContext CreateDb(string name, params IInterceptor[] interceptors) =>
        new(new DbContextOptionsBuilder<AgiPulsDbContext>()
            .UseInMemoryDatabase(name)
            .AddInterceptors(interceptors)
            .Options);

    private static EntriesController CreateController(AgiPulsDbContext db, Guid organizerId)
    {
        var controller = new EntriesController(db);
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

    private static async Task<Guid> SeedCompetitionAsync(AgiPulsDbContext db, Guid organizerId)
    {
        var competition = new Competition
        {
            OrganizerId = organizerId,
            Name = "Club Championship",
            Location = "Malmö",
            Date = new DateOnly(2027, 5, 1),
            ContactEmail = "admin@example.com",
        };

        db.Competitions.Add(competition);
        await db.SaveChangesAsync();

        return competition.Id;
    }

    private static async Task<Guid> SeedClassAsync(
        AgiPulsDbContext db, Guid competitionId, ClassType type, ClassLevel level, SizeCategory size, string customLevelName = "",
        ClassStatus status = ClassStatus.Draft)
    {
        var classEntity = new Class
        {
            CompetitionId = competitionId,
            Type = type,
            Level = level,
            CustomLevelName = customLevelName,
            SizeCategory = size,
            RuleSetId = Guid.NewGuid(),
            Status = status,
        };

        db.Classes.Add(classEntity);
        await db.SaveChangesAsync();

        return classEntity.Id;
    }

    private static async Task<(Guid EntryId, Guid DogId)> SeedEntryAsync(
        AgiPulsDbContext db, Guid classId, string dogName, string handlerName = "Anna Andersson", string handlerEmail = "anna@example.com",
        int? startNumber = null)
    {
        var handler = new Handler { Name = handlerName, Email = handlerEmail };
        var dog = new Dog { Name = dogName, Breed = "Border Collie", DateOfBirth = new DateOnly(2022, 6, 5), HandlerId = handler.Id };
        var entry = new Entry { DogId = dog.Id, ClassId = classId, StartNumber = startNumber, RunningOrder = startNumber };

        db.Handlers.Add(handler);
        db.Dogs.Add(dog);
        db.Entries.Add(entry);
        await db.SaveChangesAsync();

        return (entry.Id, dog.Id);
    }

    private static FormFile BuildXlsxFile(
        IEnumerable<string?[]> rows, string[]? headers = null, string fileName = "entries.xlsx",
        Action<IXLWorksheet>? edit = null, SaveOptions? saveOptions = null)
    {
        using var workbook = new XLWorkbook();
        var worksheet = workbook.Worksheets.Add("Entries");

        var effectiveHeaders = headers ?? Headers;
        for (var i = 0; i < effectiveHeaders.Length; i++)
        {
            worksheet.Cell(1, i + 1).Value = effectiveHeaders[i];
        }

        var rowIndex = 2;
        foreach (var row in rows)
        {
            for (var i = 0; i < row.Length; i++)
            {
                worksheet.Cell(rowIndex, i + 1).Value = row[i] ?? "";
            }

            rowIndex++;
        }

        var stream = new MemoryStream();
        edit?.Invoke(worksheet);
        workbook.SaveAs(stream, saveOptions ?? new SaveOptions());
        stream.Position = 0;

        return new FormFile(stream, 0, stream.Length, "file", fileName);
    }

    private static FormFile BuildNonXlsxFile() =>
        new FormFile(new MemoryStream(Encoding.UTF8.GetBytes("not a spreadsheet")), 0, 18, "file", "entries.csv");

    private static FormFile BuildCorruptXlsxFile()
    {
        var bytes = Encoding.UTF8.GetBytes("this looks like an .xlsx file but isn't a valid zip/OOXML document");
        return new FormFile(new MemoryStream(bytes), 0, bytes.Length, "file", "entries.xlsx");
    }

    [Fact]
    public async Task Import_WithValidRow_CreatesHandlerDogAndEntry()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var competitionId = await SeedCompetitionAsync(db, organizerId);
        var classId = await SeedClassAsync(db, competitionId, ClassType.A, ClassLevel.Blabar, SizeCategory.M);

        var file = BuildXlsxFile([
            ["Anna", "Andersson", "anna@example.com", "Rex", "Border Collie", "2022-06-05", "Medium", "Blåbär A"],
        ]);

        var controller = CreateController(db, organizerId);
        var result = await controller.Import(competitionId, file);

        var dto = Assert.IsType<EntriesController.ImportResultDto>(result.Value);
        Assert.Equal(1, dto.ImportedCount);
        Assert.Empty(dto.SkippedRows);

        var handler = Assert.Single(db.Handlers);
        Assert.Equal("Anna Andersson", handler.Name);
        Assert.Equal("anna@example.com", handler.Email);

        var dog = Assert.Single(db.Dogs);
        Assert.Equal("Rex", dog.Name);
        Assert.Equal("Border Collie", dog.Breed);
        Assert.Equal(new DateOnly(2022, 6, 5), dog.DateOfBirth);
        Assert.Equal(handler.Id, dog.HandlerId);

        var entry = Assert.Single(db.Entries);
        Assert.Equal(dog.Id, entry.DogId);
        Assert.Equal(classId, entry.ClassId);
        Assert.Null(entry.StartNumber);
    }

    [Fact]
    public async Task Import_WithMultipleClassesInOneRow_CreatesOneEntryPerClass()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var competitionId = await SeedCompetitionAsync(db, organizerId);
        await SeedClassAsync(db, competitionId, ClassType.A, ClassLevel.Blabar, SizeCategory.M);
        await SeedClassAsync(db, competitionId, ClassType.A, ClassLevel.Hallon, SizeCategory.M);

        var file = BuildXlsxFile([
            ["Anna", "Andersson", "anna@example.com", "Rex", "Border Collie", "2022-06-05", "Medium", "Blåbär A, Hallon A"],
        ]);

        var controller = CreateController(db, organizerId);
        var result = await controller.Import(competitionId, file);

        var dto = Assert.IsType<EntriesController.ImportResultDto>(result.Value);
        Assert.Equal(2, dto.ImportedCount);
        Assert.Single(db.Dogs);
        Assert.Equal(2, db.Entries.Count());
    }

    [Fact]
    public async Task Import_WithDuplicateDogInSameClass_SkipsSecondOccurrenceOnly()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var competitionId = await SeedCompetitionAsync(db, organizerId);
        await SeedClassAsync(db, competitionId, ClassType.A, ClassLevel.Blabar, SizeCategory.M);

        var file = BuildXlsxFile([
            ["Annelie", "Pihlwret", "annelie@example.com", "Hilda", "Shetland Sheepdog", "2020-10-01", "Medium", "Blåbär A"],
            ["Annelie", "Pihlwret", "annelie@example.com", "Hilda", "Shetland Sheepdog", "2020-10-01", "Medium", "Blåbär A"],
        ]);

        var controller = CreateController(db, organizerId);
        var result = await controller.Import(competitionId, file);

        var dto = Assert.IsType<EntriesController.ImportResultDto>(result.Value);
        Assert.Equal(1, dto.ImportedCount);
        var skipped = Assert.Single(dto.SkippedRows);
        Assert.Contains("Duplicate", skipped.Reason);

        Assert.Single(db.Handlers);
        Assert.Single(db.Dogs);
        Assert.Single(db.Entries);
    }

    [Fact]
    public async Task Import_WithOneUnknownClassAmongTwo_ImportsKnownClassAndSkipsUnknown()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var competitionId = await SeedCompetitionAsync(db, organizerId);
        await SeedClassAsync(db, competitionId, ClassType.A, ClassLevel.Blabar, SizeCategory.M);

        var file = BuildXlsxFile([
            ["Anna", "Andersson", "anna@example.com", "Rex", "Border Collie", "2022-06-05", "Medium", "Blåbär A, Hallon A"],
        ]);

        var controller = CreateController(db, organizerId);
        var result = await controller.Import(competitionId, file);

        var dto = Assert.IsType<EntriesController.ImportResultDto>(result.Value);
        Assert.Equal(1, dto.ImportedCount);
        var skipped = Assert.Single(dto.SkippedRows);
        Assert.Contains("Unknown class", skipped.Reason);
        Assert.Single(db.Dogs);
    }

    [Fact]
    public async Task Import_WithOnlyUnknownClass_SkipsEntireRowWithoutCreatingHandlerOrDog()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var competitionId = await SeedCompetitionAsync(db, organizerId);
        await SeedClassAsync(db, competitionId, ClassType.A, ClassLevel.Blabar, SizeCategory.M);

        var file = BuildXlsxFile([
            ["Anna", "Andersson", "anna@example.com", "Rex", "Border Collie", "2022-06-05", "Medium", "Hallon A"],
        ]);

        var controller = CreateController(db, organizerId);
        var result = await controller.Import(competitionId, file);

        var dto = Assert.IsType<EntriesController.ImportResultDto>(result.Value);
        Assert.Equal(0, dto.ImportedCount);
        Assert.Single(dto.SkippedRows);
        Assert.Empty(db.Handlers);
        Assert.Empty(db.Dogs);
    }

    [Fact]
    public async Task Import_WithYearOnlyDateOfBirth_ParsesAsFirstOfJanuary()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var competitionId = await SeedCompetitionAsync(db, organizerId);
        await SeedClassAsync(db, competitionId, ClassType.A, ClassLevel.Blabar, SizeCategory.M);

        var file = BuildXlsxFile([
            ["Anna", "Andersson", "anna@example.com", "Rex", "Border Collie", "2019", "Medium", "Blåbär A"],
        ]);

        var controller = CreateController(db, organizerId);
        await controller.Import(competitionId, file);

        var dog = Assert.Single(db.Dogs);
        Assert.Equal(new DateOnly(2019, 1, 1), dog.DateOfBirth);
    }

    [Fact]
    public async Task Import_WithUnparseableDateOfBirth_SkipsRow()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var competitionId = await SeedCompetitionAsync(db, organizerId);
        await SeedClassAsync(db, competitionId, ClassType.A, ClassLevel.Blabar, SizeCategory.M);

        var file = BuildXlsxFile([
            ["Anna", "Andersson", "anna@example.com", "Rex", "Border Collie", "not a date", "Medium", "Blåbär A"],
        ]);

        var controller = CreateController(db, organizerId);
        var result = await controller.Import(competitionId, file);

        var dto = Assert.IsType<EntriesController.ImportResultDto>(result.Value);
        Assert.Equal(0, dto.ImportedCount);
        var skipped = Assert.Single(dto.SkippedRows);
        Assert.Contains("Unparseable date of birth", skipped.Reason);
        Assert.Empty(db.Dogs);
    }

    [Fact]
    public async Task Import_WithBlankBreed_StoresBlandras()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var competitionId = await SeedCompetitionAsync(db, organizerId);
        await SeedClassAsync(db, competitionId, ClassType.A, ClassLevel.Blabar, SizeCategory.M);

        var file = BuildXlsxFile([
            ["Anna", "Andersson", "anna@example.com", "Rex", "", "2022-06-05", "Medium", "Blåbär A"],
        ]);

        var controller = CreateController(db, organizerId);
        await controller.Import(competitionId, file);

        var dog = Assert.Single(db.Dogs);
        Assert.Equal("Blandras", dog.Breed);
    }

    [Fact]
    public async Task Import_WithBlankDogName_ReportsSkippedRow()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var competitionId = await SeedCompetitionAsync(db, organizerId);
        await SeedClassAsync(db, competitionId, ClassType.A, ClassLevel.Blabar, SizeCategory.M);

        var file = BuildXlsxFile([
            ["Anna", "Andersson", "anna@example.com", "", "Border Collie", "2022-06-05", "Medium", "Blåbär A"],
        ]);

        var controller = CreateController(db, organizerId);
        var result = await controller.Import(competitionId, file);

        var dto = Assert.IsType<EntriesController.ImportResultDto>(result.Value);
        Assert.Equal(0, dto.ImportedCount);
        var skipped = Assert.Single(dto.SkippedRows);
        Assert.Contains("Missing dog name", skipped.Reason);
        Assert.Empty(db.Dogs);
    }

    [Theory]
    [InlineData("")]
    [InlineData(" , ")]
    public async Task Import_WithoutAClass_ReportsSkippedRow(string classes)
    {
        var (db, organizerId, competitionId, _) = await SeedBlabarAsync();
        using var _db = db;
        var file = BuildXlsxFile([Row(classes: classes)]);

        var result = await CreateController(db, organizerId).Import(competitionId, file);

        Assert.Equal(0, result.Value!.ImportedCount);
        Assert.Equal(new EntriesController.SkippedRow(2, "Missing class."), Assert.Single(result.Value.SkippedRows));
        Assert.Empty(db.Dogs);
    }

    [Fact]
    public async Task Import_WithoutAHandlerName_ReportsSkippedRow()
    {
        var (db, organizerId, competitionId, _) = await SeedBlabarAsync();
        using var _db = db;
        var file = BuildXlsxFile([Row(firstName: "", lastName: " ")]);

        var result = await CreateController(db, organizerId).Import(competitionId, file);

        Assert.Equal(0, result.Value!.ImportedCount);
        Assert.Equal(
            new EntriesController.SkippedRow(2, "Missing handler name."), Assert.Single(result.Value.SkippedRows));
        Assert.Empty(db.Handlers);
        Assert.Empty(db.Dogs);
    }

    [Theory]
    [InlineData("Anna", "")]
    [InlineData("", "Andersson")]
    public async Task Import_WithOnlyOnePartOfTheHandlerName_ImportsTheRow(string firstName, string lastName)
    {
        var (db, organizerId, competitionId, _) = await SeedBlabarAsync();
        using var _db = db;
        var file = BuildXlsxFile([Row(firstName: firstName, lastName: lastName)]);

        var result = await CreateController(db, organizerId).Import(competitionId, file);

        Assert.Equal(1, result.Value!.ImportedCount);
        Assert.Equal(firstName + lastName, Assert.Single(db.Handlers).Name);
    }

    [Fact]
    public async Task Import_WithoutAnEmail_ReportsSkippedRow()
    {
        var (db, organizerId, competitionId, _) = await SeedBlabarAsync();
        using var _db = db;
        var file = BuildXlsxFile([Row(email: " ")]);

        var result = await CreateController(db, organizerId).Import(competitionId, file);

        Assert.Equal(0, result.Value!.ImportedCount);
        Assert.Equal(new EntriesController.SkippedRow(2, "Missing email."), Assert.Single(result.Value.SkippedRows));
        Assert.Empty(db.Handlers);
        Assert.Empty(db.Dogs);
    }

    [Fact]
    public async Task Import_WithNumericSizeValue_ReportsUnknownSize()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var competitionId = await SeedCompetitionAsync(db, organizerId);
        await SeedClassAsync(db, competitionId, ClassType.A, ClassLevel.Blabar, SizeCategory.XS);

        var file = BuildXlsxFile([
            ["Anna", "Andersson", "anna@example.com", "Rex", "Border Collie", "2022-06-05", "0", "Blåbär A"],
        ]);

        var controller = CreateController(db, organizerId);
        var result = await controller.Import(competitionId, file);

        var dto = Assert.IsType<EntriesController.ImportResultDto>(result.Value);
        Assert.Equal(0, dto.ImportedCount);
        var skipped = Assert.Single(dto.SkippedRows);
        Assert.Contains("Unknown size", skipped.Reason);
        Assert.Empty(db.Dogs);
    }

    [Fact]
    public async Task Import_WithCorruptFileContent_ReturnsBadRequest()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var competitionId = await SeedCompetitionAsync(db, organizerId);

        var controller = CreateController(db, organizerId);
        var result = await controller.Import(competitionId, BuildCorruptXlsxFile());

        Assert.IsType<BadRequestObjectResult>(result.Result);
    }

    [Fact]
    public async Task Import_WithFileExceedingSizeLimit_ReturnsBadRequest()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var competitionId = await SeedCompetitionAsync(db, organizerId);

        var oversized = new byte[SpreadsheetLimits.MaxFileBytes + 1];
        var file = new FormFile(new MemoryStream(oversized), 0, oversized.Length, "file", "entries.xlsx");

        var controller = CreateController(db, organizerId);
        var result = await controller.Import(competitionId, file);

        Assert.IsType<BadRequestObjectResult>(result.Result);
    }

    [Fact]
    public async Task Import_WithWrongFileExtension_ReturnsBadRequest()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var competitionId = await SeedCompetitionAsync(db, organizerId);

        var controller = CreateController(db, organizerId);
        var result = await controller.Import(competitionId, BuildNonXlsxFile());

        Assert.IsType<BadRequestObjectResult>(result.Result);
    }

    [Fact]
    public async Task Import_WithMissingRequiredColumn_ReturnsBadRequest()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var competitionId = await SeedCompetitionAsync(db, organizerId);

        var headersWithoutKlasser = Headers.Where(h => h != "Klasser").ToArray();
        var file = BuildXlsxFile([
            ["Anna", "Andersson", "anna@example.com", "Rex", "Border Collie", "2022-06-05", "Medium"],
        ], headersWithoutKlasser);

        var controller = CreateController(db, organizerId);
        var result = await controller.Import(competitionId, file);

        Assert.IsType<BadRequestObjectResult>(result.Result);
    }

    [Fact]
    public async Task Import_WhenOrganizerDoesNotOwnCompetition_ReturnsNotFound()
    {
        using var db = CreateDb();
        var competitionId = await SeedCompetitionAsync(db, Guid.NewGuid());

        var file = BuildXlsxFile([
            ["Anna", "Andersson", "anna@example.com", "Rex", "Border Collie", "2022-06-05", "Medium", "Blåbär A"],
        ]);

        var controller = CreateController(db, Guid.NewGuid());
        var result = await controller.Import(competitionId, file);

        Assert.IsType<NotFoundResult>(result.Result);
    }

    [Fact]
    public async Task List_ReturnsEntriesOrderedByClassThenDogName()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var competitionId = await SeedCompetitionAsync(db, organizerId);
        var classAId = await SeedClassAsync(db, competitionId, ClassType.A, ClassLevel.Blabar, SizeCategory.M);
        var classBId = await SeedClassAsync(db, competitionId, ClassType.B, ClassLevel.Hoppklass, SizeCategory.M);

        await SeedEntryAsync(db, classBId, "Zorro");
        await SeedEntryAsync(db, classAId, "Buster");
        await SeedEntryAsync(db, classAId, "Alfa");

        var controller = CreateController(db, organizerId);
        var result = await controller.List(competitionId);

        var dtos = Assert.IsType<IEnumerable<EntriesController.EntryDto>>(result.Value, exactMatch: false).ToList();
        Assert.Equal(["Alfa", "Buster", "Zorro"], dtos.Select(d => d.DogName));
    }

    [Fact]
    public async Task List_WhenOrganizerDoesNotOwnCompetition_ReturnsNotFound()
    {
        using var db = CreateDb();
        var competitionId = await SeedCompetitionAsync(db, Guid.NewGuid());

        var controller = CreateController(db, Guid.NewGuid());
        var result = await controller.List(competitionId);

        Assert.IsType<NotFoundResult>(result.Result);
    }

    [Fact]
    public async Task AddManual_CreatesHandlerDogAndOneEntryPerClass()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var competitionId = await SeedCompetitionAsync(db, organizerId);
        var classAId = await SeedClassAsync(db, competitionId, ClassType.A, ClassLevel.Blabar, SizeCategory.M);
        var classBId = await SeedClassAsync(db, competitionId, ClassType.B, ClassLevel.Hoppklass, SizeCategory.M);

        var controller = CreateController(db, organizerId);
        var request = new EntriesController.AddEntryRequest(
            "Anna Andersson", "anna@example.com", "Rex", "Border Collie", new DateOnly(2022, 6, 5), [classAId, classBId]);

        var result = await controller.AddManual(competitionId, request);

        var dtos = Assert.IsType<IEnumerable<EntriesController.EntryDto>>(result.Value, exactMatch: false).ToList();
        Assert.Equal(2, dtos.Count);

        var handler = Assert.Single(db.Handlers);
        Assert.Equal("Anna Andersson", handler.Name);

        var dog = Assert.Single(db.Dogs);
        Assert.Equal("Rex", dog.Name);
        Assert.Equal(handler.Id, dog.HandlerId);

        Assert.Equal(2, db.Entries.Count());
        Assert.Contains(db.Entries, e => e.ClassId == classAId && e.DogId == dog.Id);
        Assert.Contains(db.Entries, e => e.ClassId == classBId && e.DogId == dog.Id);
    }

    [Fact]
    public async Task AddManual_WhenDogAlreadyEnteredInClass_ReturnsConflict()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var competitionId = await SeedCompetitionAsync(db, organizerId);
        var classId = await SeedClassAsync(db, competitionId, ClassType.A, ClassLevel.Blabar, SizeCategory.M);
        await SeedEntryAsync(db, classId, "Rex");

        var controller = CreateController(db, organizerId);
        var request = new EntriesController.AddEntryRequest(
            "Anna Andersson", "anna@example.com", "Rex", "Border Collie", new DateOnly(2022, 6, 5), [classId]);

        var result = await controller.AddManual(competitionId, request);

        Assert.IsType<ConflictObjectResult>(result.Result);
    }

    [Fact]
    public async Task AddManual_WhenDogAlreadyEnteredInOnlyOneOfSeveralClasses_EntersTheOthers()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var competitionId = await SeedCompetitionAsync(db, organizerId);
        var classAId = await SeedClassAsync(db, competitionId, ClassType.A, ClassLevel.Blabar, SizeCategory.M);
        var classBId = await SeedClassAsync(db, competitionId, ClassType.B, ClassLevel.Hoppklass, SizeCategory.M);
        var (_, existingDogId) = await SeedEntryAsync(db, classAId, "Rex");

        var controller = CreateController(db, organizerId);
        var request = new EntriesController.AddEntryRequest(
            "Anna Andersson", "anna@example.com", "Rex", "Border Collie", new DateOnly(2022, 6, 5), [classAId, classBId]);

        var result = await controller.AddManual(competitionId, request);

        var dtos = Assert.IsType<IEnumerable<EntriesController.EntryDto>>(result.Value, exactMatch: false).ToList();
        var dto = Assert.Single(dtos);
        Assert.Equal(classBId, dto.ClassId);

        Assert.Equal(2, db.Entries.Count());
        Assert.Contains(db.Entries, e => e.ClassId == classBId && e.DogId == existingDogId);
        Assert.Single(db.Dogs);
    }

    [Theory]
    [InlineData("", "anna@example.com", "Rex")]
    [InlineData("Anna Andersson", "", "Rex")]
    [InlineData("Anna Andersson", "anna@example.com", "")]
    public async Task AddManual_WhenRequiredFieldMissing_ReturnsBadRequest(string handlerName, string handlerEmail, string dogName)
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var competitionId = await SeedCompetitionAsync(db, organizerId);
        var classId = await SeedClassAsync(db, competitionId, ClassType.A, ClassLevel.Blabar, SizeCategory.M);

        var controller = CreateController(db, organizerId);
        var request = new EntriesController.AddEntryRequest(
            handlerName, handlerEmail, dogName, "Border Collie", new DateOnly(2022, 6, 5), [classId]);

        var result = await controller.AddManual(competitionId, request);

        Assert.IsType<BadRequestObjectResult>(result.Result);
    }

    [Fact]
    public async Task AddManual_WhenNoClassIdsGiven_ReturnsBadRequest()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var competitionId = await SeedCompetitionAsync(db, organizerId);

        var controller = CreateController(db, organizerId);
        var request = new EntriesController.AddEntryRequest(
            "Anna Andersson", "anna@example.com", "Rex", "Border Collie", new DateOnly(2022, 6, 5), []);

        var result = await controller.AddManual(competitionId, request);

        Assert.IsType<BadRequestObjectResult>(result.Result);
    }

    [Fact]
    public async Task AddManual_WhenClassIdIsUnknown_ReturnsBadRequest()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var competitionId = await SeedCompetitionAsync(db, organizerId);

        var controller = CreateController(db, organizerId);
        var request = new EntriesController.AddEntryRequest(
            "Anna Andersson", "anna@example.com", "Rex", "Border Collie", new DateOnly(2022, 6, 5), [Guid.NewGuid()]);

        var result = await controller.AddManual(competitionId, request);

        Assert.IsType<BadRequestObjectResult>(result.Result);
    }

    [Fact]
    public async Task AddManual_WhenOrganizerDoesNotOwnCompetition_ReturnsNotFound()
    {
        using var db = CreateDb();
        var competitionId = await SeedCompetitionAsync(db, Guid.NewGuid());
        var classId = await SeedClassAsync(db, competitionId, ClassType.A, ClassLevel.Blabar, SizeCategory.M);

        var controller = CreateController(db, Guid.NewGuid());
        var request = new EntriesController.AddEntryRequest(
            "Anna Andersson", "anna@example.com", "Rex", "Border Collie", new DateOnly(2022, 6, 5), [classId]);

        var result = await controller.AddManual(competitionId, request);

        Assert.IsType<NotFoundResult>(result.Result);
    }

    private static EntriesController.AddEntryRequest LateEntry(params Guid[] classIds) =>
        new("Anna Andersson", "anna@example.com", "Rex", "Border Collie", new DateOnly(2022, 6, 5), classIds);

    private static string?[] RexRow() =>
        ["Anna", "Andersson", "anna@example.com", "Rex", "Border Collie", "2022-06-05", "Medium", "Blåbär A"];

    private static Task<Guid> SeedMediumClassAsync(AgiPulsDbContext db, Guid competitionId, ClassStatus status) =>
        SeedClassAsync(db, competitionId, ClassType.A, ClassLevel.Blabar, SizeCategory.M, status: status);

    [Fact]
    public async Task AddManual_ToStartedClass_CreatesPresentResult()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var competitionId = await SeedCompetitionAsync(db, organizerId);
        var classId = await SeedMediumClassAsync(db, competitionId, ClassStatus.Started);

        await CreateController(db, organizerId).AddManual(competitionId, LateEntry(classId));

        var result = Assert.Single(db.Results);
        Assert.Equal(Assert.Single(db.Entries).Id, result.EntryId);
        Assert.Equal(AttendanceStatus.Present, result.AttendanceStatus);
        Assert.NotEmpty(result.RowVersion);
    }

    // A started class without entries is left off the public results (#173); its first late entry puts it there (#278).
    [Fact]
    public async Task AddManual_ToAnEmptyStartedClass_PutsTheClassOnThePublicResults()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var competitionId = await SeedCompetitionAsync(db, organizerId);
        var classId = await SeedMediumClassAsync(db, competitionId, ClassStatus.Started);
        var publicController = new PublicController(db, TimeProvider.System);
        Assert.Empty((await publicController.GetCompetition(competitionId)).Value!.Classes);

        await CreateController(db, organizerId).AddManual(competitionId, LateEntry(classId));

        var listed = Assert.Single((await publicController.GetCompetition(competitionId)).Value!.Classes);
        Assert.Equal(classId, listed.Id);
    }

    [Theory]
    [InlineData(ClassStatus.Draft)]
    [InlineData(ClassStatus.StartListPublished)]
    public async Task AddManual_BeforeTheClassHasStarted_CreatesNoResult(ClassStatus status)
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var competitionId = await SeedCompetitionAsync(db, organizerId);
        var classId = await SeedMediumClassAsync(db, competitionId, status);

        await CreateController(db, organizerId).AddManual(competitionId, LateEntry(classId));

        Assert.Single(db.Entries);
        Assert.Empty(db.Results);
    }

    [Fact]
    public async Task AddManual_ToFinishedClass_ReturnsConflictAndAddsNothing()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var competitionId = await SeedCompetitionAsync(db, organizerId);
        var classId = await SeedMediumClassAsync(db, competitionId, ClassStatus.Finished);

        var response = await CreateController(db, organizerId).AddManual(competitionId, LateEntry(classId));

        Assert.IsType<ConflictObjectResult>(response.Result);
        Assert.Empty(db.Entries);
        Assert.Empty(db.Dogs);
        Assert.Empty(db.Handlers);
    }

    [Fact]
    public async Task Import_ToStartedClass_CreatesResult()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var competitionId = await SeedCompetitionAsync(db, organizerId);
        await SeedMediumClassAsync(db, competitionId, ClassStatus.Started);

        await CreateController(db, organizerId).Import(competitionId, BuildXlsxFile([RexRow()]));

        Assert.Equal(Assert.Single(db.Entries).Id, Assert.Single(db.Results).EntryId);
    }

    [Fact]
    public async Task Import_ToFinishedClass_SkipsTheRow()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var competitionId = await SeedCompetitionAsync(db, organizerId);
        await SeedMediumClassAsync(db, competitionId, ClassStatus.Finished);

        var response = await CreateController(db, organizerId).Import(competitionId, BuildXlsxFile([RexRow()]));

        Assert.Equal(0, response.Value!.ImportedCount);
        Assert.Equal("Class is finished: 'Blåbär A'", Assert.Single(response.Value.SkippedRows).Reason);
        Assert.Empty(db.Entries);
    }

    [Fact]
    public async Task Import_ToFinishedClass_TwoRowsForTheSameDog_BothSayFinished()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var competitionId = await SeedCompetitionAsync(db, organizerId);
        await SeedMediumClassAsync(db, competitionId, ClassStatus.Finished);

        var response = await CreateController(db, organizerId)
            .Import(competitionId, BuildXlsxFile([RexRow(), RexRow()]));

        Assert.All(response.Value!.SkippedRows, row => Assert.Equal("Class is finished: 'Blåbär A'", row.Reason));
        Assert.Equal(2, response.Value.SkippedRows.Count);
    }

    // A context that lets another device add a late entry just before its first save.
    private static AgiPulsDbContext CreateDbWithLateEntry(string name, Guid organizerId, Guid competitionId, Guid classId) =>
        CreateDb(name, new BeforeFirstSaveInterceptor(async () =>
        {
            using var otherDevice = CreateDb(name);
            var response = await CreateController(otherDevice, organizerId).AddManual(competitionId, LateEntry(classId));
            Assert.NotNull(response.Value);
        }));

    [Fact]
    public async Task Publish_WhenAnEntryIsAddedWhilePublishing_ReturnsConflict()
    {
        var name = Guid.NewGuid().ToString();
        var organizerId = Guid.NewGuid();
        using var seedDb = CreateDb(name);
        var competitionId = await SeedCompetitionAsync(seedDb, organizerId);
        var classId = await SeedMediumClassAsync(seedDb, competitionId, ClassStatus.Draft);
        await SeedEntryAsync(seedDb, classId, "Fido", startNumber: 1);

        using var db = CreateDbWithLateEntry(name, organizerId, competitionId, classId);
        var controller = new StartListController(db)
        {
            ControllerContext = CreateController(db, organizerId).ControllerContext,
        };

        var response = await controller.Publish(classId);

        Assert.IsType<ConflictObjectResult>(response.Result);
        using var checkDb = CreateDb(name);
        Assert.Equal(ClassStatus.Draft, (await checkDb.Classes.SingleAsync()).Status);
    }

    [Fact]
    public async Task Start_WhenAnEntryIsAddedWhileStarting_ReturnsConflict()
    {
        var name = Guid.NewGuid().ToString();
        var organizerId = Guid.NewGuid();
        using var seedDb = CreateDb(name);
        var competitionId = await SeedCompetitionAsync(seedDb, organizerId);
        var classId = await SeedMediumClassAsync(seedDb, competitionId, ClassStatus.StartListPublished);

        using var db = CreateDbWithLateEntry(name, organizerId, competitionId, classId);
        var controller = new ClassLifecycleController(db, TimeProvider.System)
        {
            ControllerContext = CreateController(db, organizerId).ControllerContext,
        };

        var response = await controller.Start(classId, new ClassLifecycleController.StartClassRequest(120, 35.5m));

        Assert.IsType<ConflictObjectResult>(response.Result);
        using var checkDb = CreateDb(name);
        Assert.Equal(ClassStatus.StartListPublished, (await checkDb.Classes.SingleAsync()).Status);
    }

    [Fact]
    public async Task UpdateClass_WhenAnEntryIsAddedWhileSaving_ReturnsConflict()
    {
        var name = Guid.NewGuid().ToString();
        var organizerId = Guid.NewGuid();
        using var seedDb = CreateDb(name);
        var competitionId = await SeedCompetitionAsync(seedDb, organizerId);
        var classId = await SeedMediumClassAsync(seedDb, competitionId, ClassStatus.Draft);
        var ruleSet = new RuleSet { Name = "Official rules" };
        seedDb.RuleSets.Add(ruleSet);
        await seedDb.SaveChangesAsync();

        using var db = CreateDbWithLateEntry(name, organizerId, competitionId, classId);
        var controller = new ClassesController(db)
        {
            ControllerContext = CreateController(db, organizerId).ControllerContext,
        };

        var response = await controller.Update(classId, new ClassesController.UpdateClassRequest(ruleSet.Id, "New Judge", null));

        Assert.IsType<ConflictObjectResult>(response.Result);
    }

    [Theory]
    [InlineData(ClassStatus.StartListPublished)]
    [InlineData(ClassStatus.Started)]
    public async Task AddManual_AfterTheStartListIsPublished_GivesTheNextStartNumber(ClassStatus status)
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var competitionId = await SeedCompetitionAsync(db, organizerId);
        var classId = await SeedMediumClassAsync(db, competitionId, status);
        await SeedEntryAsync(db, classId, "Fido", startNumber: 1);
        await SeedEntryAsync(db, classId, "Bella", startNumber: 4);

        await CreateController(db, organizerId).AddManual(competitionId, LateEntry(classId));

        var added = await db.Entries.SingleAsync(e => e.Dog!.Name == "Rex");
        Assert.Equal(5, added.StartNumber);
    }

    // A class published without entries stays open for late entries (#173), which are numbered from 1.
    [Fact]
    public async Task AddManual_InAnEmptyPublishedClass_GivesStartNumberOne()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var competitionId = await SeedCompetitionAsync(db, organizerId);
        var classId = await SeedMediumClassAsync(db, competitionId, ClassStatus.StartListPublished);

        await CreateController(db, organizerId).AddManual(competitionId, LateEntry(classId));

        var added = await db.Entries.SingleAsync();
        Assert.Equal(1, added.StartNumber);
        Assert.Equal(1, added.RunningOrder);
    }

    [Theory]
    [InlineData(ClassStatus.StartListPublished)]
    [InlineData(ClassStatus.Started)]
    public async Task AddManual_AfterTheStartListIsPublished_PlacesTheEntryLastInTheRunningOrder(ClassStatus status)
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var competitionId = await SeedCompetitionAsync(db, organizerId);
        var classId = await SeedMediumClassAsync(db, competitionId, status);
        await SeedEntryAsync(db, classId, "Fido", startNumber: 1);
        var (bellaId, _) = await SeedEntryAsync(db, classId, "Bella", startNumber: 2);

        // Bella has been moved to the front, so the highest running order (2) now belongs to
        // Fido while the highest start number (2) belongs to Bella.
        (await db.Entries.SingleAsync(e => e.Id == bellaId)).RunningOrder = 1;
        (await db.Entries.SingleAsync(e => e.Dog!.Name == "Fido")).RunningOrder = 2;
        await db.SaveChangesAsync();

        await CreateController(db, organizerId).AddManual(competitionId, LateEntry(classId));

        var added = await db.Entries.SingleAsync(e => e.Dog!.Name == "Rex");
        Assert.Equal(3, added.StartNumber);
        Assert.Equal(3, added.RunningOrder);
    }

    [Fact]
    public async Task AddManual_BeforeTheStartListIsPublished_GivesNoRunningOrder()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var competitionId = await SeedCompetitionAsync(db, organizerId);
        var classId = await SeedMediumClassAsync(db, competitionId, ClassStatus.Draft);

        await CreateController(db, organizerId).AddManual(competitionId, LateEntry(classId));

        Assert.Null(Assert.Single(db.Entries).RunningOrder);
    }

    [Fact]
    public async Task AddManual_ToAnEmptyPublishedClass_GivesStartNumberOne()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var competitionId = await SeedCompetitionAsync(db, organizerId);
        var classId = await SeedMediumClassAsync(db, competitionId, ClassStatus.StartListPublished);

        await CreateController(db, organizerId).AddManual(competitionId, LateEntry(classId));

        Assert.Equal(1, Assert.Single(db.Entries).StartNumber);
    }

    [Fact]
    public async Task AddManual_BeforeTheStartListIsPublished_GivesNoStartNumber()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var competitionId = await SeedCompetitionAsync(db, organizerId);
        var classId = await SeedMediumClassAsync(db, competitionId, ClassStatus.Draft);

        await CreateController(db, organizerId).AddManual(competitionId, LateEntry(classId));

        Assert.Null(Assert.Single(db.Entries).StartNumber);
    }

    [Fact]
    public async Task Import_ToPublishedClass_NumbersTheRowsInOrder()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var competitionId = await SeedCompetitionAsync(db, organizerId);
        var classId = await SeedMediumClassAsync(db, competitionId, ClassStatus.StartListPublished);
        await SeedEntryAsync(db, classId, "Fido", startNumber: 2);
        string?[] bellaRow = ["Bo", "Berg", "bo@example.com", "Bella", "", "2021-01-01", "Medium", "Blåbär A"];

        await CreateController(db, organizerId).Import(competitionId, BuildXlsxFile([RexRow(), bellaRow]));

        var numbers = await db.Entries.ToDictionaryAsync(e => e.Dog!.Name, e => e.StartNumber);
        Assert.Equal(3, numbers["Rex"]);
        Assert.Equal(4, numbers["Bella"]);
    }

    // The in-memory database has no unique indexes, so the Postgres error is thrown by hand.
    [Fact]
    public async Task AddManual_WhenTheStartNumberIsTakenWhileAdding_ReturnsConflict()
    {
        var name = Guid.NewGuid().ToString();
        var organizerId = Guid.NewGuid();
        using var seedDb = CreateDb(name);
        var competitionId = await SeedCompetitionAsync(seedDb, organizerId);
        var classId = await SeedMediumClassAsync(seedDb, competitionId, ClassStatus.StartListPublished);

        using var db = CreateDb(name, new BeforeFirstSaveInterceptor(() => throw new DbUpdateException(
            "Duplicate start number.",
            new PostgresException("duplicate key", "ERROR", "ERROR", PostgresErrorCodes.UniqueViolation))));

        var response = await CreateController(db, organizerId).AddManual(competitionId, LateEntry(classId));

        Assert.IsType<ConflictObjectResult>(response.Result);
    }

    [Fact]
    public async Task AddManual_WhenTheClassStartsWhileAdding_ReturnsConflict()
    {
        var name = Guid.NewGuid().ToString();
        var organizerId = Guid.NewGuid();
        using var seedDb = CreateDb(name);
        var competitionId = await SeedCompetitionAsync(seedDb, organizerId);
        var classId = await SeedMediumClassAsync(seedDb, competitionId, ClassStatus.StartListPublished);

        using var db = CreateDb(name, new BeforeFirstSaveInterceptor(async () =>
        {
            using var otherDevice = CreateDb(name);
            var classEntity = await otherDevice.Classes.SingleAsync(c => c.Id == classId);
            classEntity.Status = ClassStatus.Started;
            await otherDevice.SaveChangesAsync();
        }));
        var response = await CreateController(db, organizerId).AddManual(competitionId, LateEntry(classId));

        Assert.IsType<ConflictObjectResult>(response.Result);
    }

    // Reusing handlers and dogs.

    private static string?[] Row(
        string firstName = "Anna", string email = "anna@example.com", string dogName = "Rex",
        string breed = "Border Collie", string classes = "Blåbär A", string dateOfBirth = "2022-06-05",
        string lastName = "Andersson") =>
        [firstName, lastName, email, dogName, breed, dateOfBirth, "Medium", classes];

    private static async Task<(AgiPulsDbContext Db, Guid OrganizerId, Guid CompetitionId, Guid ClassId)> SeedBlabarAsync()
    {
        var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var competitionId = await SeedCompetitionAsync(db, organizerId);
        var classId = await SeedMediumClassAsync(db, competitionId, ClassStatus.Draft);

        return (db, organizerId, competitionId, classId);
    }

    private static EntriesController.AddEntryRequest ManualEntry(
        Guid classId, string handlerName = "Anna Andersson", string email = "anna@example.com", string dogName = "Rex",
        string breed = "Border Collie") =>
        new(handlerName, email, dogName, breed, new DateOnly(2022, 6, 5), [classId]);

    [Fact]
    public async Task Import_WithSameDogNameAndDifferentHandlers_EntersBothInTheClass()
    {
        var (db, organizerId, competitionId, _) = await SeedBlabarAsync();
        using var _db = db;
        var file = BuildXlsxFile([Row(), Row(firstName: "Berit", email: "berit@example.com")]);

        var result = await CreateController(db, organizerId).Import(competitionId, file);

        Assert.Equal(2, result.Value!.ImportedCount);
        Assert.Empty(result.Value.SkippedRows);
        Assert.Equal(2, db.Handlers.Count());
        Assert.Equal(2, db.Dogs.Count());
    }

    [Fact]
    public async Task AddManual_WithSameDogNameAndAnotherHandler_EntersTheDog()
    {
        var (db, organizerId, competitionId, classId) = await SeedBlabarAsync();
        using var _db = db;
        await SeedEntryAsync(db, classId, "Rex");

        var result = await CreateController(db, organizerId).AddManual(
            competitionId, ManualEntry(classId, "Berit Berg", "berit@example.com"));

        Assert.Single(result.Value!);
        Assert.Equal(2, db.Entries.Count());
    }

    [Fact]
    public async Task Import_WithSharedEmailAndDifferentHandlerNames_KeepsTheHandlersApart()
    {
        var (db, organizerId, competitionId, _) = await SeedBlabarAsync();
        using var _db = db;
        var file = BuildXlsxFile([Row(), Row(firstName: "Berit")]);

        var result = await CreateController(db, organizerId).Import(competitionId, file);

        Assert.Equal(2, result.Value!.ImportedCount);
        Assert.Equal(["Anna Andersson", "Berit Andersson"], db.Handlers.Select(h => h.Name).AsEnumerable().Order());
    }

    [Fact]
    public async Task Import_IntoAnotherCompetition_NeitherReusesNorChangesItsRows()
    {
        var (db, organizerId, competitionId, classId) = await SeedBlabarAsync();
        using var _db = db;
        var (_, earlierDogId) = await SeedEntryAsync(db, classId, "Rex");
        var otherCompetitionId = await SeedCompetitionAsync(db, organizerId);
        await SeedMediumClassAsync(db, otherCompetitionId, ClassStatus.Draft);
        var file = BuildXlsxFile([Row(breed: "")]);

        var result = await CreateController(db, organizerId).Import(otherCompetitionId, file);

        Assert.Equal(1, result.Value!.ImportedCount);
        Assert.Equal(2, db.Handlers.Count());
        Assert.Equal("Border Collie", db.Dogs.Single(d => d.Id == earlierDogId).Breed);
        Assert.Equal("Blandras", db.Dogs.Single(d => d.Id != earlierDogId).Breed);
    }

    [Fact]
    public async Task Import_WithAllLowercaseSpelling_ReusesTheCapitalisedRows()
    {
        var (db, organizerId, competitionId, _) = await SeedBlabarAsync();
        using var _db = db;
        var otherClassId = await SeedClassAsync(db, competitionId, ClassType.A, ClassLevel.Hallon, SizeCategory.M);
        var (_, dogId) = await SeedEntryAsync(db, otherClassId, "Rex");
        var file = BuildXlsxFile(
            [Row(firstName: "anna", lastName: "andersson", email: "Anna@Example.com", dogName: "rex", breed: "border collie")]);

        var result = await CreateController(db, organizerId).Import(competitionId, file);

        Assert.Equal(1, result.Value!.ImportedCount);
        Assert.Equal("Anna Andersson", Assert.Single(db.Handlers).Name);
        Assert.Equal(dogId, Assert.Single(db.Dogs).Id);
        Assert.All(db.Entries, e => Assert.Equal(dogId, e.DogId));
    }

    [Theory]
    [InlineData("2022", 1)]
    [InlineData("2021", 2)]
    public async Task Import_WithOnlyTheBirthYear_ReusesAnExactDateFromThatYear(string year, int expectedDogs)
    {
        var (db, organizerId, competitionId, _) = await SeedBlabarAsync();
        using var _db = db;
        var otherClassId = await SeedClassAsync(db, competitionId, ClassType.A, ClassLevel.Hallon, SizeCategory.M);
        var (_, dogId) = await SeedEntryAsync(db, otherClassId, "Rex");
        var file = BuildXlsxFile([Row(dateOfBirth: year)]);

        await CreateController(db, organizerId).Import(competitionId, file);

        Assert.Equal(expectedDogs, db.Dogs.Count());
        Assert.Equal(new DateOnly(2022, 6, 5), db.Dogs.Single(d => d.Id == dogId).DateOfBirth);
    }

    [Fact]
    public async Task Import_WithExtraSpacesInTheName_SkipsTheRowAsADuplicate()
    {
        var (db, organizerId, competitionId, classId) = await SeedBlabarAsync();
        using var _db = db;
        await SeedEntryAsync(db, classId, "Rex", handlerName: "Anna Maria Andersson");
        var file = BuildXlsxFile([Row(firstName: "Anna   Maria")]);

        var result = await CreateController(db, organizerId).Import(competitionId, file);

        Assert.Equal(0, result.Value!.ImportedCount);
        Assert.Single(result.Value.SkippedRows);
    }

    [Fact]
    public async Task Import_WithASkippedDuplicate_AddsAndChangesNothing()
    {
        var (db, organizerId, competitionId, classId) = await SeedBlabarAsync();
        using var _db = db;
        await SeedEntryAsync(db, classId, "Rex");
        var file = BuildXlsxFile([Row(breed: "Kelpie")]);

        var result = await CreateController(db, organizerId).Import(competitionId, file);

        Assert.Single(result.Value!.SkippedRows);
        Assert.Single(db.Handlers);
        Assert.Equal("Border Collie", Assert.Single(db.Dogs).Breed);
    }

    [Fact]
    public async Task Import_WithTwoDogsForOneHandler_CreatesOneHandler()
    {
        var (db, organizerId, competitionId, _) = await SeedBlabarAsync();
        using var _db = db;
        var file = BuildXlsxFile([Row(), Row(dogName: "Bella")]);

        await CreateController(db, organizerId).Import(competitionId, file);

        var handler = Assert.Single(db.Handlers);
        Assert.Equal(2, db.Dogs.Count(d => d.HandlerId == handler.Id));
    }

    [Fact]
    public async Task Import_WithOneRowPerClass_SharesTheDog()
    {
        var (db, organizerId, competitionId, _) = await SeedBlabarAsync();
        using var _db = db;
        await SeedClassAsync(db, competitionId, ClassType.A, ClassLevel.Hallon, SizeCategory.M);
        var file = BuildXlsxFile([Row(), Row(classes: "Hallon A")]);

        await CreateController(db, organizerId).Import(competitionId, file);

        var dog = Assert.Single(db.Dogs);
        Assert.Equal(2, db.Entries.Count(e => e.DogId == dog.Id));
    }

    [Fact]
    public async Task AddManual_WhenTheDogIsAlreadyEnteredOnADuplicatedRow_ReturnsConflict()
    {
        var (db, organizerId, competitionId, classId) = await SeedBlabarAsync();
        using var _db = db;
        // The same person and dog twice, as rows created before they were reused.
        var otherClassId = await SeedClassAsync(db, competitionId, ClassType.A, ClassLevel.Hallon, SizeCategory.M);
        await SeedEntryAsync(db, otherClassId, "Rex");
        await SeedEntryAsync(db, classId, "Rex");

        var result = await CreateController(db, organizerId).AddManual(competitionId, ManualEntry(classId));

        Assert.IsType<ConflictObjectResult>(result.Result);
        Assert.Equal(2, db.Dogs.Count());
    }

    [Fact]
    public async Task AddManual_WithDuplicatedHandlerRows_FindsTheDogUnderEitherOne()
    {
        var (db, organizerId, competitionId, classId) = await SeedBlabarAsync();
        using var _db = db;
        var otherClassId = await SeedClassAsync(db, competitionId, ClassType.A, ClassLevel.Hallon, SizeCategory.M);
        var (_, rexId) = await SeedEntryAsync(db, otherClassId, "Rex");
        var (_, bellaId) = await SeedEntryAsync(db, otherClassId, "Bella");
        var controller = CreateController(db, organizerId);

        await controller.AddManual(competitionId, ManualEntry(classId, dogName: "Rex"));
        await controller.AddManual(competitionId, ManualEntry(classId, dogName: "Bella"));

        Assert.Equal(2, db.Handlers.Count());
        Assert.Equal(2, db.Dogs.Count());
        Assert.Equal(
            new[] { rexId, bellaId }.Order(),
            db.Entries.Where(e => e.ClassId == classId).Select(e => e.DogId).AsEnumerable().Order());
    }

    [Theory]
    [InlineData("Rex", "Kelpie", 2022)]
    [InlineData("Rex", "Border Collie", 2021)]
    [InlineData("REX", "Border Collie", 2022)]
    public async Task AddManual_WithOtherDetails_LeavesTheEarlierRowsAsTheyWere(string dogName, string breed, int birthYear)
    {
        var (db, organizerId, competitionId, classId) = await SeedBlabarAsync();
        using var _db = db;
        var finishedClassId = await SeedClassAsync(
            db, competitionId, ClassType.A, ClassLevel.Hallon, SizeCategory.M, status: ClassStatus.Finished);
        var (_, earlierDogId) = await SeedEntryAsync(db, finishedClassId, "Rex");
        var request = ManualEntry(classId, dogName: dogName, breed: breed) with
        {
            DateOfBirth = new DateOnly(birthYear, 6, 5),
        };

        var result = await CreateController(db, organizerId).AddManual(competitionId, request);

        var dto = Assert.Single(result.Value!);
        Assert.Equal((dogName, breed, new DateOnly(birthYear, 6, 5)), (dto.DogName, dto.DogBreed, dto.DateOfBirth));
        var earlier = db.Dogs.Single(d => d.Id == earlierDogId);
        Assert.Equal(("Rex", "Border Collie", new DateOnly(2022, 6, 5)), (earlier.Name, earlier.Breed, earlier.DateOfBirth));
        Assert.Equal(2, db.Dogs.Count());
        Assert.Single(db.Handlers);
    }

    [Fact]
    public async Task AddManual_WithABlankBreedForANewDog_StoresBlandras()
    {
        var (db, organizerId, competitionId, classId) = await SeedBlabarAsync();
        using var _db = db;

        var result = await CreateController(db, organizerId).AddManual(competitionId, ManualEntry(classId, breed: ""));

        Assert.Equal("Blandras", Assert.Single(result.Value!).DogBreed);
        Assert.Equal("Blandras", Assert.Single(db.Dogs).Breed);
    }

    [Fact]
    public async Task AddManual_WithABlankBreed_ReusesTheDogAndItsBreed()
    {
        var (db, organizerId, competitionId, classId) = await SeedBlabarAsync();
        using var _db = db;
        var otherClassId = await SeedClassAsync(db, competitionId, ClassType.A, ClassLevel.Hallon, SizeCategory.M);
        var (_, dogId) = await SeedEntryAsync(db, otherClassId, "Rex");

        var result = await CreateController(db, organizerId).AddManual(competitionId, ManualEntry(classId, breed: ""));

        Assert.Equal("Border Collie", Assert.Single(result.Value!).DogBreed);
        Assert.Equal(dogId, Assert.Single(db.Dogs).Id);
    }

    [Fact]
    public async Task AddManual_WithABlankBreed_PrefersTheRowWithAKnownBreed()
    {
        var (db, organizerId, competitionId, classId) = await SeedBlabarAsync();
        using var _db = db;
        var otherClassId = await SeedClassAsync(db, competitionId, ClassType.A, ClassLevel.Hallon, SizeCategory.M);
        var handler = new Handler { Name = "Anna Andersson", Email = "anna@example.com" };
        db.Handlers.Add(handler);

        // The lowest id is looked at first, so without the preference the blank breed would win.
        foreach (var (id, breed) in new[] { (1, ""), (2, "Border Collie") })
        {
            var dog = new Dog
            {
                Id = new Guid($"00000000-0000-0000-0000-00000000000{id}"),
                Name = "Rex",
                Breed = breed,
                DateOfBirth = new DateOnly(2022, 6, 5),
                HandlerId = handler.Id,
            };
            db.Dogs.Add(dog);
            db.Entries.Add(new Entry { DogId = dog.Id, ClassId = otherClassId });
        }

        await db.SaveChangesAsync();

        var result = await CreateController(db, organizerId).AddManual(competitionId, ManualEntry(classId, breed: ""));

        Assert.Equal("Border Collie", Assert.Single(result.Value!).DogBreed);
    }

    [Fact]
    public async Task AddManual_WithAnotherSpellingOfTheHandler_AddsANewHandler()
    {
        var (db, organizerId, competitionId, classId) = await SeedBlabarAsync();
        using var _db = db;
        var otherClassId = await SeedClassAsync(db, competitionId, ClassType.A, ClassLevel.Hallon, SizeCategory.M);
        await SeedEntryAsync(db, otherClassId, "Rex");

        var result = await CreateController(db, organizerId).AddManual(
            competitionId, ManualEntry(classId, handlerName: "ANNA ANDERSSON", dogName: "Bella"));

        Assert.Equal("ANNA ANDERSSON", Assert.Single(result.Value!).HandlerName);
        Assert.Equal(2, db.Handlers.Count());
    }
}
