using System.Globalization;
using AgiPuls.Api.Data;
using AgiPuls.Api.Models;
using ClosedXML.Excel;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace AgiPuls.Api.Controllers
{
    [ApiController]
    [Authorize(Roles = "Admin")]
    [Route("api")]
    public class EntriesController(AgiPulsDbContext db) : ControllerBase
    {
        public record SkippedRow(int Row, string Reason);

        public record ImportResultDto(int ImportedCount, IReadOnlyList<SkippedRow> SkippedRows);

        private static readonly string[] DateFormats =
        [
            "yyyy-MM-dd", "yyyy/MM/dd", "dd/MM/yyyy", "dd-MM-yyyy", "dd.MM.yyyy",
        ];

        private static readonly Dictionary<string, ClassLevel> LevelsByName = new(StringComparer.OrdinalIgnoreCase)
        {
            ["Blåbär"] = ClassLevel.Blabar,
            ["Hoppklass"] = ClassLevel.Hoppklass,
            ["Agilityklass"] = ClassLevel.Agilityklass,
            ["Hallon"] = ClassLevel.Hallon,
        };

        private static readonly Dictionary<string, SizeCategory> SizesByName = new(StringComparer.OrdinalIgnoreCase)
        {
            ["Small"] = SizeCategory.S,
            ["Medium"] = SizeCategory.M,
            ["Large"] = SizeCategory.L,
            ["XS"] = SizeCategory.XS,
            ["XL"] = SizeCategory.XL,
        };

        // Matched against the spreadsheet's header row by text, not by column position,
        // so a Timestamp column or a different column order (e.g. from a Google Forms
        // export) doesn't break the import.
        private static readonly string[] RequiredColumns =
        [
            "Förarens förnamn", "Förarens efternamn", "Epost", "Hundens tilltalsnamn",
            "Hundens ras (valfri)", "Född", "Hundens storlek", "Klasser",
        ];

        [HttpPost("competitions/{competitionId}/import")]
        public async Task<ActionResult<ImportResultDto>> Import(Guid competitionId, IFormFile file)
        {
            if (!await OwnsCompetition(competitionId))
            {
                return NotFound();
            }

            if (file is null || file.Length == 0)
            {
                return BadRequest("A file is required.");
            }

            if (!Path.GetExtension(file.FileName).Equals(".xlsx", StringComparison.OrdinalIgnoreCase))
            {
                return BadRequest("Only .xlsx files are supported.");
            }

            using var stream = file.OpenReadStream();
            using var workbook = new XLWorkbook(stream);
            var worksheet = workbook.Worksheets.First();

            var headerRow = worksheet.FirstRowUsed();
            if (headerRow is null)
            {
                return BadRequest("The spreadsheet is empty.");
            }

            if (!TryMapColumns(headerRow, out var columns, out var headerError))
            {
                return BadRequest(headerError);
            }

            var classes = await db.Classes
                .Where(c => c.CompetitionId == competitionId)
                .ToListAsync();

            var classIds = classes.Select(c => c.Id).ToList();

            // (ClassId, normalized dog name) pairs already entered, from earlier imports;
            // rows processed below add to this set so duplicates within the same file are
            // caught too.
            var seenDogNamesByClass = (await db.Entries
                    .Where(e => classIds.Contains(e.ClassId))
                    .Select(e => new { e.ClassId, DogName = e.Dog!.Name })
                    .ToListAsync())
                .Select(x => (x.ClassId, DogName: x.DogName.Trim().ToUpperInvariant()))
                .ToHashSet();

            var newHandlers = new List<Handler>();
            var newDogs = new List<Dog>();
            var newEntries = new List<Entry>();
            var skippedRows = new List<SkippedRow>();

            foreach (var row in worksheet.RowsUsed().Skip(1))
            {
                var dogName = row.Cell(columns["Hundens tilltalsnamn"]).GetString().Trim();
                if (dogName.Length == 0)
                {
                    continue;
                }

                var sizeText = row.Cell(columns["Hundens storlek"]).GetString().Trim();
                if (!TryParseSize(sizeText, out var size))
                {
                    skippedRows.Add(new SkippedRow(row.RowNumber(), $"Unknown size: '{sizeText}'"));
                    continue;
                }

                var dateOfBirthCell = row.Cell(columns["Född"]);
                if (!TryParseDateOfBirth(dateOfBirthCell, out var dateOfBirth))
                {
                    skippedRows.Add(new SkippedRow(row.RowNumber(), $"Unparseable date of birth: '{dateOfBirthCell.GetString().Trim()}'"));
                    continue;
                }

                var classTokens = row.Cell(columns["Klasser"]).GetString()
                    .Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);

                var matchedClasses = new List<Class>();

                foreach (var token in classTokens)
                {
                    if (!TryResolveClass(classes, token, size, out var classEntity))
                    {
                        skippedRows.Add(new SkippedRow(row.RowNumber(), $"Unknown class: '{token}'"));
                        continue;
                    }

                    if (!seenDogNamesByClass.Add((classEntity.Id, dogName.ToUpperInvariant())))
                    {
                        skippedRows.Add(new SkippedRow(row.RowNumber(), $"Duplicate: dog '{dogName}' already entered in '{token}'"));
                        continue;
                    }

                    matchedClasses.Add(classEntity);
                }

                if (matchedClasses.Count == 0)
                {
                    continue;
                }

                var handler = new Handler
                {
                    Name = $"{row.Cell(columns["Förarens förnamn"]).GetString().Trim()} {row.Cell(columns["Förarens efternamn"]).GetString().Trim()}".Trim(),
                    Email = row.Cell(columns["Epost"]).GetString().Trim(),
                };

                var dog = new Dog
                {
                    Name = dogName,
                    Breed = row.Cell(columns["Hundens ras (valfri)"]).GetString().Trim(),
                    DateOfBirth = dateOfBirth,
                    HandlerId = handler.Id,
                };

                newHandlers.Add(handler);
                newDogs.Add(dog);
                newEntries.AddRange(matchedClasses.Select(c => new Entry { DogId = dog.Id, ClassId = c.Id }));
            }

            db.Handlers.AddRange(newHandlers);
            db.Dogs.AddRange(newDogs);
            db.Entries.AddRange(newEntries);
            await db.SaveChangesAsync();

            return new ImportResultDto(newEntries.Count, skippedRows);
        }

        private static bool TryMapColumns(IXLRow headerRow, out Dictionary<string, int> columns, out string? error)
        {
            columns = new Dictionary<string, int>(StringComparer.OrdinalIgnoreCase);

            foreach (var cell in headerRow.CellsUsed())
            {
                var header = NormalizeHeader(cell.GetString());
                if (header.Length > 0)
                {
                    columns[header] = cell.Address.ColumnNumber;
                }
            }

            foreach (var required in RequiredColumns)
            {
                if (!columns.ContainsKey(required))
                {
                    error = $"Missing required column: '{required}'.";
                    return false;
                }
            }

            error = null;
            return true;
        }

        private static string NormalizeHeader(string header) => header.Trim().TrimEnd(':', '?').Trim();

        private static bool TryParseSize(string text, out SizeCategory size) =>
            SizesByName.TryGetValue(text, out size) || Enum.TryParse(text, true, out size);

        private static bool TryParseDateOfBirth(IXLCell cell, out DateOnly date)
        {
            if (cell.DataType == XLDataType.DateTime)
            {
                date = DateOnly.FromDateTime(cell.GetDateTime());
                return true;
            }

            var text = cell.GetString().Trim();

            if (DateOnly.TryParseExact(text, DateFormats, CultureInfo.InvariantCulture, DateTimeStyles.None, out date))
            {
                return true;
            }

            if (text.Length == 4 && int.TryParse(text, NumberStyles.None, CultureInfo.InvariantCulture, out var year))
            {
                date = new DateOnly(year, 1, 1);
                return true;
            }

            date = default;
            return false;
        }

        private static bool TryResolveClass(List<Class> classes, string token, SizeCategory size, out Class classEntity)
        {
            var trimmed = token.Trim();
            var lastSpace = trimmed.LastIndexOf(' ');

            if (lastSpace < 0 || !Enum.TryParse<ClassType>(trimmed[(lastSpace + 1)..], true, out var type))
            {
                classEntity = null!;
                return false;
            }

            var levelText = trimmed[..lastSpace].Trim();
            var level = LevelsByName.GetValueOrDefault(levelText, ClassLevel.Annat);
            var customLevelName = level == ClassLevel.Annat ? levelText : "";

            var match = classes.FirstOrDefault(c =>
                c.Type == type &&
                c.Level == level &&
                c.SizeCategory == size &&
                c.CustomLevelName.Equals(customLevelName, StringComparison.OrdinalIgnoreCase));

            classEntity = match!;
            return match is not null;
        }

        private async Task<bool> OwnsCompetition(Guid competitionId) =>
            await db.Competitions.AnyAsync(c => c.Id == competitionId && c.OrganizerId == GetOrganizerId());

        private Guid GetOrganizerId() => Guid.Parse(User.FindFirst("OrganizerId")!.Value);
    }
}
