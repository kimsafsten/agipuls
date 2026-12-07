using System.Security.Claims;
using System.Text;
using AgiPuls.Api.Controllers;
using AgiPuls.Api.Data;
using AgiPuls.Api.Models;
using ClosedXML.Excel;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace AgiPuls.Api.Tests;

public class EntriesControllerTests
{
    private static readonly string[] Headers =
    [
        "Förarens förnamn:", "Förarens efternamn:", "Epost:", "Hundens tilltalsnamn:",
        "Hundens ras (valfri):", "Född:", "Hundens storlek", "Klasser",
    ];

    private static AgiPulsDbContext CreateDb() =>
        new(new DbContextOptionsBuilder<AgiPulsDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString())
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
        AgiPulsDbContext db, Guid competitionId, ClassType type, ClassLevel level, SizeCategory size, string customLevelName = "")
    {
        var classEntity = new Class
        {
            CompetitionId = competitionId,
            Type = type,
            Level = level,
            CustomLevelName = customLevelName,
            SizeCategory = size,
            RuleSetId = Guid.NewGuid(),
        };

        db.Classes.Add(classEntity);
        await db.SaveChangesAsync();

        return classEntity.Id;
    }

    private static async Task<(Guid EntryId, Guid DogId)> SeedEntryAsync(
        AgiPulsDbContext db, Guid classId, string dogName, string handlerName = "Anna Andersson", string handlerEmail = "anna@example.com")
    {
        var handler = new Handler { Name = handlerName, Email = handlerEmail };
        var dog = new Dog { Name = dogName, Breed = "Border Collie", DateOfBirth = new DateOnly(2022, 6, 5), HandlerId = handler.Id };
        var entry = new Entry { DogId = dog.Id, ClassId = classId };

        db.Handlers.Add(handler);
        db.Dogs.Add(dog);
        db.Entries.Add(entry);
        await db.SaveChangesAsync();

        return (entry.Id, dog.Id);
    }

    private static IFormFile BuildXlsxFile(IEnumerable<string?[]> rows, string[]? headers = null, string fileName = "entries.xlsx")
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
        workbook.SaveAs(stream);
        stream.Position = 0;

        return new FormFile(stream, 0, stream.Length, "file", fileName);
    }

    private static IFormFile BuildNonXlsxFile() =>
        new FormFile(new MemoryStream(Encoding.UTF8.GetBytes("not a spreadsheet")), 0, 18, "file", "entries.csv");

    private static IFormFile BuildCorruptXlsxFile()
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
    public async Task Import_WithBlankBreed_StoresEmptyString()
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
        Assert.Equal("", dog.Breed);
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

        var oversized = new byte[6 * 1024 * 1024];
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

        var dtos = Assert.IsAssignableFrom<IEnumerable<EntriesController.EntryDto>>(result.Value).ToList();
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

        var dtos = Assert.IsAssignableFrom<IEnumerable<EntriesController.EntryDto>>(result.Value).ToList();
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

        var dtos = Assert.IsAssignableFrom<IEnumerable<EntriesController.EntryDto>>(result.Value).ToList();
        var dto = Assert.Single(dtos);
        Assert.Equal(classBId, dto.ClassId);

        Assert.Equal(2, db.Entries.Count());
        Assert.Contains(db.Entries, e => e.ClassId == classBId && e.DogId != existingDogId);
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

    [Fact]
    public async Task Delete_RemovesEntry()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var competitionId = await SeedCompetitionAsync(db, organizerId);
        var classId = await SeedClassAsync(db, competitionId, ClassType.A, ClassLevel.Blabar, SizeCategory.M);
        var (entryId, _) = await SeedEntryAsync(db, classId, "Rex");

        var controller = CreateController(db, organizerId);
        var result = await controller.Delete(entryId);

        Assert.IsType<NoContentResult>(result);
        Assert.Empty(db.Entries);
    }

    [Fact]
    public async Task Delete_WhenClassHasStarted_ReturnsConflict()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var competitionId = await SeedCompetitionAsync(db, organizerId);
        var classId = await SeedClassAsync(db, competitionId, ClassType.A, ClassLevel.Blabar, SizeCategory.M);
        var (entryId, _) = await SeedEntryAsync(db, classId, "Rex");

        var classEntity = await db.Classes.SingleAsync(c => c.Id == classId);
        classEntity.Status = ClassStatus.Started;
        await db.SaveChangesAsync();

        var controller = CreateController(db, organizerId);
        var result = await controller.Delete(entryId);

        Assert.IsType<ConflictObjectResult>(result);
        Assert.Single(db.Entries);
    }

    [Fact]
    public async Task Delete_WhenOrganizerDoesNotOwnCompetition_ReturnsNotFound()
    {
        using var db = CreateDb();
        var competitionId = await SeedCompetitionAsync(db, Guid.NewGuid());
        var classId = await SeedClassAsync(db, competitionId, ClassType.A, ClassLevel.Blabar, SizeCategory.M);
        var (entryId, _) = await SeedEntryAsync(db, classId, "Rex");

        var controller = CreateController(db, Guid.NewGuid());
        var result = await controller.Delete(entryId);

        Assert.IsType<NotFoundResult>(result);
        Assert.Single(db.Entries);
    }

    [Fact]
    public async Task Delete_WhenEntryDoesNotExist_ReturnsNotFound()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        await SeedCompetitionAsync(db, organizerId);

        var controller = CreateController(db, organizerId);
        var result = await controller.Delete(Guid.NewGuid());

        Assert.IsType<NotFoundResult>(result);
    }
}
