using AgiPuls.Api.Controllers;
using AgiPuls.Api.Models;
using ClosedXML.Excel;
using Microsoft.AspNetCore.Http;

namespace AgiPuls.Api.Tests;

public partial class EntriesControllerTests
{
    // The template the entries page offers for download. It is a file in the frontend, so this is
    // what keeps its header row in step with the columns the import asks for.
    [Fact]
    public async Task Import_WithTheDownloadableTemplateFilledIn_ImportsTheRow()
    {
        using var db = CreateDb();
        var organizerId = Guid.NewGuid();
        var competitionId = await SeedCompetitionAsync(db, organizerId);
        var classId = await SeedClassAsync(db, competitionId, ClassType.A, ClassLevel.Hoppklass, SizeCategory.M);

        var controller = CreateController(db, organizerId);
        var result = await controller.Import(competitionId, FillInTemplate(
            ["Anna", "Andersson", "anna@example.com", "Rex", "Border Collie", "2022-06-05", "M", "Hoppklass A"]));

        var dto = Assert.IsType<EntriesController.ImportResultDto>(result.Value);
        Assert.Equal(1, dto.ImportedCount);
        Assert.Empty(dto.SkippedRows);
        Assert.Equal(classId, Assert.Single(db.Entries).ClassId);
    }

    private static IFormFile FillInTemplate(string[] values)
    {
        using var workbook = new XLWorkbook(FindTemplate());
        var worksheet = workbook.Worksheets.First();
        for (var i = 0; i < values.Length; i++)
        {
            worksheet.Cell(2, i + 1).Value = values[i];
        }

        var stream = new MemoryStream();
        workbook.SaveAs(stream);
        stream.Position = 0;
        return new FormFile(stream, 0, stream.Length, "file", "anmalningsmall.xlsx");
    }

    private static string FindTemplate()
    {
        for (var dir = new DirectoryInfo(AppContext.BaseDirectory); dir is not null; dir = dir.Parent)
        {
            var path = Path.Combine(dir.FullName, "frontend", "public", "anmalningsmall.xlsx");
            if (File.Exists(path))
            {
                return path;
            }
        }

        throw new FileNotFoundException("frontend/public/anmalningsmall.xlsx was not found above the test output folder.");
    }
}
