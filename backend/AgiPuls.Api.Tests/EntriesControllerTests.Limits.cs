using System.IO.Compression;
using System.Xml.Linq;
using AgiPuls.Api.Controllers;
using AgiPuls.Api.Data;
using AgiPuls.Api.Models;
using AgiPuls.Api.Spreadsheets;
using ClosedXML.Excel;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace AgiPuls.Api.Tests;

// The limits on what an imported spreadsheet may cost.
public partial class EntriesControllerTests
{
    private static string?[] ValidRow(string? dogName = "Bella") =>
        ["Anna", "Andersson", "anna@example.com", dogName, "Border Collie", "2022-06-05", "Small", "Hoppklass A"];

    private static async Task<(EntriesController Controller, Guid CompetitionId)> SetUpImportAsync(AgiPulsDbContext db)
    {
        var organizerId = Guid.NewGuid();
        var competitionId = await SeedCompetitionAsync(db, organizerId);
        await SeedClassAsync(db, competitionId, ClassType.A, ClassLevel.Hoppklass, SizeCategory.S);

        return (CreateController(db, organizerId), competitionId);
    }

    private static byte[] ReadBytes(IFormFile file)
    {
        var stream = new MemoryStream();
        file.CopyTo(stream);
        return stream.ToArray();
    }

    private static IFormFile AsUpload(byte[] bytes) =>
        new FormFile(new MemoryStream(bytes), 0, bytes.Length, "file", "entries.xlsx");

    // Changes the XML of the sheet, for what ClosedXML can't or won't write itself.
    private static IFormFile EditSheetXml(IFormFile file, Action<XElement, XNamespace> edit)
    {
        var stream = new MemoryStream();
        stream.Write(ReadBytes(file));
        using (var zip = new ZipArchive(stream, ZipArchiveMode.Update, leaveOpen: true))
        {
            var entry = zip.Entries.Single(e => e.FullName.StartsWith("xl/worksheets/") && e.FullName.EndsWith(".xml"));
            XDocument sheet;
            using (var source = entry.Open())
            {
                sheet = XDocument.Load(source);
            }

            edit(sheet.Root!, sheet.Root!.Name.Namespace);

            using var target = entry.Open();
            target.SetLength(0);
            sheet.Save(target);
        }

        return AsUpload(stream.ToArray());
    }

    [Fact]
    public async Task Import_WithTooMuchUnpackedData_ReturnsBadRequest()
    {
        using var db = CreateDb();
        var (controller, competitionId) = await SetUpImportAsync(db);

        var stream = new MemoryStream();
        stream.Write(ReadBytes(BuildXlsxFile([ValidRow()])));
        using (var zip = new ZipArchive(stream, ZipArchiveMode.Update, leaveOpen: true))
        {
            using var padding = zip.CreateEntry("xl/padding.bin").Open();
            padding.Write(new byte[SpreadsheetLimits.MaxUnpackedBytes]);
        }

        var file = AsUpload(stream.ToArray());
        Assert.True(file.Length < SpreadsheetLimits.MaxFileBytes);

        var result = await controller.Import(competitionId, file);

        var badRequest = Assert.IsType<BadRequestObjectResult>(result.Result);
        Assert.Equal("The spreadsheet holds too much data.", badRequest.Value);
    }

    [Fact]
    public async Task Import_WithUnderstatedUnpackedSizes_ReturnsBadRequest()
    {
        using var db = CreateDb();
        var (controller, competitionId) = await SetUpImportAsync(db);
        var bytes = ReadBytes(BuildXlsxFile([ValidRow()]));

        // Rewrites the unpacked size that each part states, in the zip's directory and in front of
        // the part itself.
        for (var i = 0; i + 30 < bytes.Length; i++)
        {
            if (bytes[i] != 'P' || bytes[i + 1] != 'K')
            {
                continue;
            }

            var sizeAt = (bytes[i + 2], bytes[i + 3]) switch
            {
                (1, 2) => i + 24,
                (3, 4) => i + 22,
                _ => -1,
            };
            if (sizeAt >= 0)
            {
                BitConverter.GetBytes(10u).CopyTo(bytes, sizeAt);
            }
        }

        var result = await controller.Import(competitionId, AsUpload(bytes));

        var badRequest = Assert.IsType<BadRequestObjectResult>(result.Result);
        Assert.Equal("The file could not be read as a valid .xlsx spreadsheet.", badRequest.Value);
    }

    [Fact]
    public async Task Import_WithAsManyRowsAsAllowed_ReadsThem()
    {
        using var db = CreateDb();
        var (controller, competitionId) = await SetUpImportAsync(db);
        var rows = Enumerable.Range(0, SpreadsheetLimits.MaxRows).Select(_ => ValidRow(dogName: ""));

        var result = await controller.Import(competitionId, BuildXlsxFile(rows));

        Assert.Equal(SpreadsheetLimits.MaxRows, result.Value!.SkippedRows.Count);
    }

    [Fact]
    public async Task Import_WithMoreRowsThanAllowed_ReturnsBadRequest()
    {
        using var db = CreateDb();
        var (controller, competitionId) = await SetUpImportAsync(db);
        var rows = Enumerable.Range(0, SpreadsheetLimits.MaxRows + 1).Select(_ => ValidRow());

        var result = await controller.Import(competitionId, BuildXlsxFile(rows));

        var badRequest = Assert.IsType<BadRequestObjectResult>(result.Result);
        Assert.Equal("The spreadsheet has more than 2000 rows.", badRequest.Value);
        Assert.Empty(await db.Entries.ToListAsync());
    }

    [Fact]
    public async Task Import_WithTooLongCell_SkipsTheRowAndImportsTheRest()
    {
        using var db = CreateDb();
        var (controller, competitionId) = await SetUpImportAsync(db);
        var tooLong = new string('a', SpreadsheetLimits.MaxCellLength + 1);

        var result = await controller.Import(competitionId, BuildXlsxFile([ValidRow(tooLong), ValidRow()]));

        Assert.Equal(1, result.Value!.ImportedCount);
        var skipped = Assert.Single(result.Value.SkippedRows);
        Assert.Equal(new EntriesController.SkippedRow(2, "A cell is too long."), skipped);
    }

    // Each cell is the one above twice over. Calculating the last one fails, since a cell can't hold
    // that much text, so the import only gets through if it leaves the formulas alone.
    [Fact]
    public async Task Import_WithUncalculatedFormula_DoesNotCalculateIt()
    {
        using var db = CreateDb();
        var (controller, competitionId) = await SetUpImportAsync(db);
        var file = BuildXlsxFile([ValidRow()], edit: worksheet =>
        {
            worksheet.Cell(1, 10).Value = "aaaaaaaaaa";
            for (var row = 2; row <= 24; row++)
            {
                worksheet.Cell(row, 10).FormulaA1 = $"J{row - 1}&J{row - 1}";
            }

            worksheet.Cell(2, 4).FormulaA1 = "J24";
            worksheet.Cell(2, 6).FormulaA1 = "J24";
        });

        var result = await controller.Import(competitionId, file);

        Assert.Equal(0, result.Value!.ImportedCount);
        Assert.Contains(new EntriesController.SkippedRow(2, "Missing dog name."), result.Value.SkippedRows);
    }

    // A spreadsheet program saves what a formula gave, and that is what gets imported.
    [Fact]
    public async Task Import_WithCalculatedFormula_ImportsTheSavedValue()
    {
        using var db = CreateDb();
        var (controller, competitionId) = await SetUpImportAsync(db);
        var file = BuildXlsxFile(
            [ValidRow()],
            edit: worksheet => worksheet.Cell(2, 4).FormulaA1 = "UPPER(\"bella\")",
            saveOptions: new ClosedXML.Excel.SaveOptions { EvaluateFormulasBeforeSaving = true });

        var result = await controller.Import(competitionId, file);

        Assert.Equal(1, result.Value!.ImportedCount);
        Assert.Equal("BELLA", (await db.Dogs.SingleAsync()).Name);
    }

    // Each of these makes ClosedXML go through every cell or column that the file points out, which
    // takes all the memory or hours of processor time. The import only reads the values.
    [Theory]
    [InlineData("hyperlink")]
    [InlineData("array formula")]
    [InlineData("columns")]
    public async Task Import_WithSmallFileThatPointsOutHugeAreas_ReadsOnlyTheValues(string kind)
    {
        using var db = CreateDb();
        var (controller, competitionId) = await SetUpImportAsync(db);
        var file = EditSheetXml(BuildXlsxFile([ValidRow()]), (sheet, ns) =>
        {
            var data = sheet.Element(ns + "sheetData")!;
            switch (kind)
            {
                case "hyperlink":
                    data.AddAfterSelf(new XElement(ns + "hyperlinks",
                        new XElement(ns + "hyperlink",
                            new XAttribute("ref", "A1:XFD1048576"), new XAttribute("location", "Entries!A1"))));
                    break;
                case "array formula":
                    data.Add(new XElement(ns + "row", new XAttribute("r", 3),
                        new XElement(ns + "c", new XAttribute("r", "J3"),
                            new XElement(ns + "f", new XAttribute("t", "array"), new XAttribute("ref", "J3:XFD1048576"), "1"),
                            new XElement(ns + "v", "1"))));
                    break;
                default:
                    sheet.Element(ns + "cols")?.Remove();
                    data.AddBeforeSelf(new XElement(ns + "cols", Enumerable.Range(0, 50_000).Select(_ => new XElement(ns + "col",
                        new XAttribute("min", 1), new XAttribute("max", 16383), new XAttribute("width", 9)))));
                    break;
            }
        });

        var result = await controller.Import(competitionId, file);

        Assert.Equal(1, result.Value!.ImportedCount);
    }

    [Fact]
    public async Task Import_WithMoreCellsThanAllowed_ReturnsBadRequest()
    {
        using var db = CreateDb();
        var (controller, competitionId) = await SetUpImportAsync(db);
        var file = EditSheetXml(BuildXlsxFile([ValidRow()]), (sheet, ns) =>
            sheet.Element(ns + "sheetData")!.Add(Enumerable.Range(3, 10).Select(row =>
                new XElement(ns + "row", new XAttribute("r", row),
                    Enumerable.Range(0, SpreadsheetLimits.MaxCells / 10).Select(_ => new XElement(ns + "c"))))));

        var result = await controller.Import(competitionId, file);

        var badRequest = Assert.IsType<BadRequestObjectResult>(result.Result);
        Assert.Equal("The spreadsheet holds too much data.", badRequest.Value);
    }

    [Theory]
    [InlineData(SpreadsheetLimits.MaxRowNumber + 1, 1)]
    [InlineData(1, SpreadsheetLimits.MaxColumnNumber + 1)]
    public async Task Import_WithValueFarAway_ReturnsBadRequest(int row, int column)
    {
        using var db = CreateDb();
        var (controller, competitionId) = await SetUpImportAsync(db);
        var file = BuildXlsxFile([ValidRow()], edit: worksheet => worksheet.Cell(row, column).Value = "x");

        var result = await controller.Import(competitionId, file);

        var badRequest = Assert.IsType<BadRequestObjectResult>(result.Result);
        Assert.Equal("The spreadsheet holds too much data.", badRequest.Value);
    }

    // A spreadsheet with formatting far down has cells there that hold nothing.
    [Fact]
    public async Task Import_WithStyledEmptyCellFarAway_ImportsTheRows()
    {
        using var db = CreateDb();
        var (controller, competitionId) = await SetUpImportAsync(db);
        var file = BuildXlsxFile([ValidRow()], edit: worksheet =>
            worksheet.Cell(1_000_000, 1000).Style.Font.SetBold());

        var result = await controller.Import(competitionId, file);

        Assert.Equal(1, result.Value!.ImportedCount);
    }

    // A date typed in a spreadsheet program is saved as a number, and only the cell's format tells
    // that it is a date.
    [Theory]
    [InlineData(null)]
    [InlineData("yyyy-mm-dd")]
    [InlineData("[$-41D]d mmmm yyyy;@")]
    public async Task Import_WithDateCell_ImportsTheDate(string? format)
    {
        using var db = CreateDb();
        var (controller, competitionId) = await SetUpImportAsync(db);
        var file = BuildXlsxFile([ValidRow()], edit: worksheet =>
        {
            worksheet.Cell(2, 6).Value = new DateTime(2022, 6, 5);
            if (format is not null)
            {
                worksheet.Cell(2, 6).Style.NumberFormat.Format = format;
            }
        });

        var result = await controller.Import(competitionId, file);

        Assert.Equal(1, result.Value!.ImportedCount);
        Assert.Equal(new DateOnly(2022, 6, 5), (await db.Dogs.SingleAsync()).DateOfBirth);
    }

    [Fact]
    public async Task Import_WithBirthYearAsNumber_ImportsTheYear()
    {
        using var db = CreateDb();
        var (controller, competitionId) = await SetUpImportAsync(db);
        var file = BuildXlsxFile([ValidRow()], edit: worksheet => worksheet.Cell(2, 6).Value = 2022);

        await controller.Import(competitionId, file);

        Assert.Equal(new DateOnly(2022, 1, 1), (await db.Dogs.SingleAsync()).DateOfBirth);
    }

    [Fact]
    public async Task Import_WithFormattedText_ImportsThePlainText()
    {
        using var db = CreateDb();
        var (controller, competitionId) = await SetUpImportAsync(db);
        var file = BuildXlsxFile([ValidRow()], edit: worksheet =>
        {
            worksheet.Cell(2, 4).Value = "";
            var text = worksheet.Cell(2, 4).CreateRichText();
            text.AddText("Bel").SetBold();
            text.AddText("la");
        });

        await controller.Import(competitionId, file);

        Assert.Equal("Bella", (await db.Dogs.SingleAsync()).Name);
    }

    // The file format lets rows and cells leave out their address.
    [Fact]
    public async Task Import_WithoutCellAddresses_ReadsTheCellsInOrder()
    {
        using var db = CreateDb();
        var (controller, competitionId) = await SetUpImportAsync(db);
        var file = EditSheetXml(BuildXlsxFile([ValidRow()]), (sheet, _) =>
            sheet.Descendants().Attributes("r").Remove());

        var result = await controller.Import(competitionId, file);

        Assert.Equal(1, result.Value!.ImportedCount);
        Assert.Equal("Bella", (await db.Dogs.SingleAsync()).Name);
    }
}
