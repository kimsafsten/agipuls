using System.Globalization;
using System.Text.Json.Serialization;
using AgiPuls.Api.Data;
using AgiPuls.Api.Models;
using ClosedXML.Excel;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace AgiPuls.Api.Controllers
{
    [Route("api")]
    public class EntriesController(AgiPulsDbContext db) : AdminControllerBase(db)
    {
        private const long MaxFileSizeBytes = 5 * 1024 * 1024;
        private const string ClassChangedMessage = "A class changed while the entries were being added. Try again.";

        public record SkippedRow(int Row, string Reason);

        public record ImportResultDto(int ImportedCount, IReadOnlyList<SkippedRow> SkippedRows);

        public record EntryDto(
            Guid Id,
            Guid ClassId,
            ClassType ClassType,
            ClassLevel ClassLevel,
            string ClassCustomLevelName,
            SizeCategory ClassSizeCategory,
            ClassStatus ClassStatus,
            string DogName,
            string DogBreed,
            DateOnly DateOfBirth,
            string HandlerName,
            string HandlerEmail,
            int? StartNumber);

        public record AddEntryRequest(
            string HandlerName,
            string HandlerEmail,
            string DogName,
            string? DogBreed,
            [property: JsonRequired] DateOnly DateOfBirth,
            IReadOnlyList<Guid> ClassIds);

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

        [HttpGet("competitions/{competitionId}/entries")]
        public async Task<ActionResult<IEnumerable<EntryDto>>> List(Guid competitionId)
        {
            if (!await OwnsCompetition(competitionId))
            {
                return NotFound();
            }

            var classes = await Db.Classes
                .Where(c => c.CompetitionId == competitionId)
                .ToDictionaryAsync(c => c.Id);

            var classIds = classes.Keys.ToList();

            var entries = await Db.Entries
                .Where(e => classIds.Contains(e.ClassId))
                .Include(e => e.Dog).ThenInclude(d => d!.Handler)
                .ToListAsync();

            return entries
                .Select(e =>
                {
                    var c = classes[e.ClassId];
                    return new EntryDto(
                        e.Id, c.Id, c.Type, c.Level, c.CustomLevelName, c.SizeCategory, c.Status,
                        e.Dog!.Name, e.Dog!.Breed, e.Dog!.DateOfBirth,
                        e.Dog!.Handler!.Name, e.Dog!.Handler!.Email, e.StartNumber);
                })
                .OrderBy(d => d.ClassType).ThenBy(d => d.ClassLevel).ThenBy(d => d.ClassSizeCategory).ThenBy(d => d.DogName)
                .ToList();
        }

        [HttpPost("competitions/{competitionId}/entries")]
        public async Task<ActionResult<IEnumerable<EntryDto>>> AddManual(Guid competitionId, AddEntryRequest request)
        {
            if (!await OwnsCompetition(competitionId))
            {
                return NotFound();
            }

            if (!TryValidate(request, out var error))
            {
                return BadRequest(error);
            }

            var classes = await Db.Classes
                .Where(c => c.CompetitionId == competitionId && request.ClassIds.Contains(c.Id))
                .ToListAsync();

            if (classes.Count != request.ClassIds.Distinct().Count())
            {
                return BadRequest("One or more ClassIds are unknown for this competition.");
            }

            var dogName = request.DogName.Trim();
            var normalizedDogName = dogName.ToUpperInvariant();
            var classIds = classes.Select(c => c.Id).ToList();

            var existingDogNamesByClass = (await Db.Entries
                    .Where(e => classIds.Contains(e.ClassId))
                    .Select(e => new { e.ClassId, DogName = e.Dog!.Name })
                    .ToListAsync())
                .Select(x => (x.ClassId, DogName: x.DogName.Trim().ToUpperInvariant()))
                .ToHashSet();

            var classesToEnter = classes.Where(c => !existingDogNamesByClass.Contains((c.Id, normalizedDogName))).ToList();
            if (classesToEnter.Count == 0)
            {
                return Conflict($"Dog '{dogName}' is already entered in all of the selected classes.");
            }

            if (classesToEnter.Any(c => c.Status == ClassStatus.Finished))
            {
                return Conflict("Entries can no longer be added to a finished class.");
            }

            var handler = new Handler
            {
                Name = request.HandlerName.Trim(),
                Email = request.HandlerEmail.Trim(),
            };

            var dog = new Dog
            {
                Name = dogName,
                Breed = (request.DogBreed ?? "").Trim(),
                DateOfBirth = request.DateOfBirth,
                HandlerId = handler.Id,
            };

            var lastStartNumbers = await GetLastStartNumbersAsync(classIds);
            var entries = classesToEnter.Select(c => CreateEntry(dog.Id, c, lastStartNumbers)).ToList();

            Db.Handlers.Add(handler);
            Db.Dogs.Add(dog);
            Db.Entries.AddRange(entries);
            if (!await TrySaveEntriesAsync())
            {
                return Conflict(ClassChangedMessage);
            }

            return entries.Select(e =>
            {
                var c = classes.First(x => x.Id == e.ClassId);
                return new EntryDto(
                    e.Id, c.Id, c.Type, c.Level, c.CustomLevelName, c.SizeCategory, c.Status,
                    dog.Name, dog.Breed, dog.DateOfBirth, handler.Name, handler.Email, e.StartNumber);
            }).ToList();
        }

        // The highest start number in use per class. Classes without any numbered entry are
        // either missing or 0.
        private async Task<Dictionary<Guid, int>> GetLastStartNumbersAsync(List<Guid> classIds) =>
            await Db.Entries
                .Where(e => classIds.Contains(e.ClassId))
                .GroupBy(e => e.ClassId)
                .Select(g => new { ClassId = g.Key, Last = g.Max(e => e.StartNumber) })
                .ToDictionaryAsync(x => x.ClassId, x => x.Last ?? 0);

        // Publishing numbers the start list and starting a class creates the Results, both only
        // for the entries that exist at that moment, so a late entry gets its own here: last in
        // the start order. Changing EntriesVersion makes the save fail if the class has moved on
        // since it was loaded, and makes a publish or start that missed this entry fail too.
        private Entry CreateEntry(Guid dogId, Class classEntity, Dictionary<Guid, int> lastStartNumbers)
        {
            var entry = new Entry { DogId = dogId, ClassId = classEntity.Id };
            if (classEntity.Status is ClassStatus.StartListPublished or ClassStatus.Started)
            {
                entry.StartNumber = lastStartNumbers.GetValueOrDefault(classEntity.Id) + 1;
                lastStartNumbers[classEntity.Id] = entry.StartNumber.Value;
            }

            if (classEntity.Status == ClassStatus.Started)
            {
                entry.Result = new Result { EntryId = entry.Id, AttendanceStatus = AttendanceStatus.Present };
            }

            classEntity.EntriesVersion = Guid.NewGuid();
            return entry;
        }

        private async Task<bool> TrySaveEntriesAsync()
        {
            try
            {
                await Db.SaveChangesAsync();
                return true;
            }
            catch (DbUpdateException ex) when (ex is DbUpdateConcurrencyException
                || ex.InnerException is PostgresException { SqlState: PostgresErrorCodes.UniqueViolation })
            {
                return false;
            }
        }

        private static bool TryValidate(AddEntryRequest request, out string? error)
        {
            if (string.IsNullOrWhiteSpace(request.HandlerName))
            {
                error = "HandlerName is required.";
                return false;
            }

            if (string.IsNullOrWhiteSpace(request.HandlerEmail))
            {
                error = "HandlerEmail is required.";
                return false;
            }

            if (string.IsNullOrWhiteSpace(request.DogName))
            {
                error = "DogName is required.";
                return false;
            }

            if (request.DateOfBirth == default)
            {
                error = "DateOfBirth is required.";
                return false;
            }

            if (request.ClassIds is null || request.ClassIds.Count == 0)
            {
                error = "At least one ClassId is required.";
                return false;
            }

            error = null;
            return true;
        }

        [HttpDelete("entries/{id}")]
        public async Task<IActionResult> Delete(Guid id)
        {
            var entry = await Db.Entries.SingleOrDefaultAsync(e => e.Id == id);
            if (entry is null)
            {
                return NotFound();
            }

            var classEntity = await Db.Classes.SingleOrDefaultAsync(c => c.Id == entry.ClassId);
            if (classEntity is null || !await OwnsCompetition(classEntity.CompetitionId))
            {
                return NotFound();
            }

            if (classEntity.Status is ClassStatus.Started or ClassStatus.Finished)
            {
                return Conflict("Entries can no longer be deleted once the class has started.");
            }

            Db.Entries.Remove(entry);
            await Db.SaveChangesAsync();

            return NoContent();
        }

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

            if (file.Length > MaxFileSizeBytes)
            {
                return BadRequest("The file is too large. Maximum allowed size is 5 MB.");
            }

            if (!Path.GetExtension(file.FileName).Equals(".xlsx", StringComparison.OrdinalIgnoreCase))
            {
                return BadRequest("Only .xlsx files are supported.");
            }

            using var stream = file.OpenReadStream();

            XLWorkbook workbook;
            IXLWorksheet? worksheet;
            try
            {
                workbook = new XLWorkbook(stream);
                worksheet = workbook.Worksheets.FirstOrDefault();
            }
            catch (Exception)
            {
                return BadRequest("The file could not be read as a valid .xlsx spreadsheet.");
            }

            using (workbook)
            {
                if (worksheet is null)
                {
                    return BadRequest("The spreadsheet has no worksheets.");
                }

                var headerRow = worksheet.FirstRowUsed();
                if (headerRow is null)
                {
                    return BadRequest("The spreadsheet is empty.");
                }

                if (!TryMapColumns(headerRow, out var columns, out var headerError))
                {
                    return BadRequest(headerError);
                }

                var classes = await Db.Classes
                    .Where(c => c.CompetitionId == competitionId)
                    .ToListAsync();

                var classIds = classes.Select(c => c.Id).ToList();

                // (ClassId, normalized dog name) pairs already entered, from earlier imports;
                // rows processed below add to this set so duplicates within the same file are
                // caught too.
                var seenDogNamesByClass = (await Db.Entries
                        .Where(e => classIds.Contains(e.ClassId))
                        .Select(e => new { e.ClassId, DogName = e.Dog!.Name })
                        .ToListAsync())
                    .Select(x => (x.ClassId, DogName: x.DogName.Trim().ToUpperInvariant()))
                    .ToHashSet();

                var lastStartNumbers = await GetLastStartNumbersAsync(classIds);

                var newHandlers = new List<Handler>();
                var newDogs = new List<Dog>();
                var newEntries = new List<Entry>();
                var skippedRows = new List<SkippedRow>();

                foreach (var row in worksheet.RowsUsed().Skip(1))
                {
                    var dogName = row.Cell(columns["Hundens tilltalsnamn"]).GetString().Trim();
                    if (dogName.Length == 0)
                    {
                        skippedRows.Add(new SkippedRow(row.RowNumber(), "Missing dog name."));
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

                        var key = (classEntity.Id, dogName.ToUpperInvariant());
                        if (seenDogNamesByClass.Contains(key))
                        {
                            skippedRows.Add(new SkippedRow(row.RowNumber(), $"Duplicate: dog '{dogName}' already entered in '{token}'"));
                            continue;
                        }

                        if (classEntity.Status == ClassStatus.Finished)
                        {
                            skippedRows.Add(new SkippedRow(row.RowNumber(), $"Class is finished: '{token}'"));
                            continue;
                        }

                        seenDogNamesByClass.Add(key);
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
                    newEntries.AddRange(matchedClasses.Select(c => CreateEntry(dog.Id, c, lastStartNumbers)));
                }

                Db.Handlers.AddRange(newHandlers);
                Db.Dogs.AddRange(newDogs);
                Db.Entries.AddRange(newEntries);
                if (!await TrySaveEntriesAsync())
                {
                    return Conflict(ClassChangedMessage);
                }

                return new ImportResultDto(newEntries.Count, skippedRows);
            }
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
            SizesByName.TryGetValue(text, out size) || TryParseEnumByName(text, out size);

        // Enum.TryParse alone also accepts numeric strings (e.g. "0" for XS), which is never
        // a valid spreadsheet value here, so only match actual enum member names.
        private static bool TryParseEnumByName<TEnum>(string text, out TEnum value) where TEnum : struct, Enum
        {
            if (Enum.GetNames<TEnum>().Contains(text, StringComparer.OrdinalIgnoreCase))
            {
                return Enum.TryParse(text, true, out value);
            }

            value = default;
            return false;
        }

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

            if (lastSpace < 0 || !TryParseEnumByName<ClassType>(trimmed[(lastSpace + 1)..], out var type))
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
    }
}
