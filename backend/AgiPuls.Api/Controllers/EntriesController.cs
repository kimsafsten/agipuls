using System.Globalization;
using System.Text.Json.Serialization;
using AgiPuls.Api.Data;
using AgiPuls.Api.Models;
using AgiPuls.Api.Spreadsheets;
using ClosedXML.Excel;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace AgiPuls.Api.Controllers
{
    [Route("api")]
    public partial class EntriesController(AgiPulsDbContext db) : AdminControllerBase(db)
    {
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
            Guid DogId,
            string DogName,
            string DogBreed,
            DateOnly DateOfBirth,
            string HandlerName,
            string HandlerEmail,
            int? StartNumber,
            bool IsStruck);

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
                .Select(e => ToDto(e, classes[e.ClassId], e.Dog!))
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

            var handlerName = request.HandlerName.Trim();
            var email = request.HandlerEmail.Trim();
            var dogName = request.DogName.Trim();
            var identity = DogIdentity.From(email, handlerName, dogName);
            var classIds = classes.Select(c => c.Id).ToList();

            var entered = await GetEnteredDogsAsync(classIds);
            var classesToEnter = classes.Where(c => !entered.Contains((c.Id, identity))).ToList();
            if (classesToEnter.Count == 0)
            {
                var struck = await GetStruckDogsAsync(classIds);
                return struck.Overlaps(classIds.Select(id => (id, identity)))
                    ? Conflict($"Dog '{dogName}' has a struck entry in one of the selected classes. Undo the strike first.")
                    : Conflict($"Dog '{dogName}' is already entered in all of the selected classes.");
            }

            if (classesToEnter.Any(c => c.Status == ClassStatus.Finished))
            {
                return Conflict("Entries can no longer be added to a finished class.");
            }

            var registry = await HandlerDogRegistry.LoadAsync(Db, competitionId);
            var dog = registry.FindOrAdd(
                new DogRegistration(handlerName, email, dogName, request.DogBreed ?? "", request.DateOfBirth));

            var lastNumbers = await GetLastNumbersAsync(classIds);
            var entries = classesToEnter.Select(c => CreateEntry(dog.Id, c, lastNumbers)).ToList();

            Db.Entries.AddRange(entries);
            if (!await TrySaveEntriesAsync())
            {
                return Conflict(ClassChangedMessage);
            }

            return entries.Select(e => ToDto(e, classes.First(c => c.Id == e.ClassId), dog)).ToList();
        }

        private static EntryDto ToDto(Entry e, Class c, Dog dog) => new(
            e.Id, c.Id, c.Type, c.Level, c.CustomLevelName, c.SizeCategory, c.Status,
            dog.Id, dog.Name, dog.Breed, dog.DateOfBirth, dog.Handler!.Name, dog.Handler.Email, e.StartNumber, e.IsStruck);

        // Which dogs each class already has.
        private async Task<HashSet<(Guid ClassId, DogIdentity Dog)>> GetEnteredDogsAsync(List<Guid> classIds)
        {
            var entries = await Db.Entries
                .Where(e => classIds.Contains(e.ClassId))
                .Select(e => new { e.ClassId, e.Dog!.Handler!.Email, HandlerName = e.Dog.Handler.Name, DogName = e.Dog.Name })
                .ToListAsync();

            return entries
                .Select(e => (e.ClassId, DogIdentity.From(e.Email, e.HandlerName, e.DogName)))
                .ToHashSet();
        }

        // Which dogs have a struck entry in each class: they can't be entered again, the strike has to
        // be undone.
        private async Task<HashSet<(Guid ClassId, DogIdentity Dog)>> GetStruckDogsAsync(List<Guid> classIds)
        {
            var entries = await Db.Entries
                .Where(e => e.IsStruck && classIds.Contains(e.ClassId))
                .Select(e => new { e.ClassId, e.Dog!.Handler!.Email, HandlerName = e.Dog.Handler.Name, DogName = e.Dog.Name })
                .ToListAsync();

            return entries
                .Select(e => (e.ClassId, DogIdentity.From(e.Email, e.HandlerName, e.DogName)))
                .ToHashSet();
        }

        // The highest start number and running order in use per class. They can differ once an
        // entry has been moved or deleted. Classes without any numbered entry are either missing
        // or 0.
        private async Task<Dictionary<Guid, (int StartNumber, int RunningOrder)>> GetLastNumbersAsync(
            List<Guid> classIds)
        {
            var rows = await Db.Entries
                .Where(e => classIds.Contains(e.ClassId))
                .GroupBy(e => e.ClassId)
                .Select(g => new
                {
                    ClassId = g.Key,
                    LastStartNumber = g.Max(e => e.StartNumber),
                    LastRunningOrder = g.Max(e => e.RunningOrder),
                })
                .ToListAsync();

            return rows.ToDictionary(x => x.ClassId, x => (x.LastStartNumber ?? 0, x.LastRunningOrder ?? 0));
        }

        // The draw numbers the start list and starting a class creates the Results, both only
        // for the entries that exist at that moment, so a late entry gets its own here: last in
        // the start order. Changing EntriesVersion makes the save fail if the class has moved on
        // since it was loaded, and makes a draw, publish or start that missed this entry fail too.
        private Entry CreateEntry(
            Guid dogId, Class classEntity, Dictionary<Guid, (int StartNumber, int RunningOrder)> lastNumbers)
        {
            var entry = new Entry { DogId = dogId, ClassId = classEntity.Id };
            NumberLast(entry, classEntity.Status, lastNumbers);

            if (classEntity.Status == ClassStatus.Started)
            {
                entry.Result = new Result { EntryId = entry.Id, AttendanceStatus = AttendanceStatus.Present };
            }

            classEntity.EntriesVersion = Guid.NewGuid();
            return entry;
        }

        // Gives an entry the next start number and place in the running order of its class. A
        // draft class is only numbered once it has been drawn, a finished one not at all.
        private static void NumberLast(
            Entry entry, ClassStatus status, Dictionary<Guid, (int StartNumber, int RunningOrder)> lastNumbers)
        {
            var (lastStartNumber, lastRunningOrder) = lastNumbers.GetValueOrDefault(entry.ClassId);
            if (status == ClassStatus.Finished || (status == ClassStatus.Draft && lastStartNumber == 0))
            {
                return;
            }

            entry.StartNumber = lastStartNumber + 1;
            entry.RunningOrder = lastRunningOrder + 1;
            lastNumbers[entry.ClassId] = (entry.StartNumber.Value, entry.RunningOrder.Value);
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

        [HttpPost("competitions/{competitionId}/import")]
        [RequestSizeLimit(SpreadsheetLimits.MaxRequestBytes)]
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

            if (file.Length > SpreadsheetLimits.MaxFileBytes)
            {
                return BadRequest("The file is too large. Maximum allowed size is 1 MB.");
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
                if (!SpreadsheetValues.TryLoad(stream, out workbook))
                {
                    return BadRequest("The spreadsheet holds too much data.");
                }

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

                if (worksheet.RowsUsed().Skip(1).Count() > SpreadsheetLimits.MaxRows)
                {
                    return BadRequest($"The spreadsheet has more than {SpreadsheetLimits.MaxRows} rows.");
                }

                var classes = await Db.Classes
                    .Where(c => c.CompetitionId == competitionId)
                    .ToListAsync();

                var classIds = classes.Select(c => c.Id).ToList();

                // Rows processed below add to this set, so duplicates within the same file are
                // caught too.
                var entered = await GetEnteredDogsAsync(classIds);
                var struckDogs = await GetStruckDogsAsync(classIds);
                var registry = await HandlerDogRegistry.LoadAsync(Db, competitionId);

                var lastNumbers = await GetLastNumbersAsync(classIds);

                var newEntries = new List<Entry>();
                var skippedRows = new List<SkippedRow>();

                foreach (var row in worksheet.RowsUsed().Skip(1))
                {
                    if (RequiredColumns.Any(c => row.Cell(columns[c]).GetString().Length > SpreadsheetLimits.MaxCellLength))
                    {
                        skippedRows.Add(new SkippedRow(row.RowNumber(), "A cell is too long."));
                        continue;
                    }

                    var dogName = row.Cell(columns["Hundens tilltalsnamn"]).GetString().Trim();
                    if (dogName.Length == 0)
                    {
                        skippedRows.Add(new SkippedRow(row.RowNumber(), "Missing dog name."));
                        continue;
                    }

                    var handlerName = $"{row.Cell(columns["Förarens förnamn"]).GetString().Trim()} {row.Cell(columns["Förarens efternamn"]).GetString().Trim()}".Trim();
                    if (handlerName.Length == 0)
                    {
                        skippedRows.Add(new SkippedRow(row.RowNumber(), "Missing handler name."));
                        continue;
                    }

                    var email = row.Cell(columns["Epost"]).GetString().Trim();
                    if (email.Length == 0)
                    {
                        skippedRows.Add(new SkippedRow(row.RowNumber(), "Missing email."));
                        continue;
                    }

                    var sizeText = row.Cell(columns["Hundens storlek"]).GetString().Trim();
                    if (!TryParseSize(sizeText, out var size))
                    {
                        skippedRows.Add(new SkippedRow(row.RowNumber(), $"Unknown size: '{sizeText}'"));
                        continue;
                    }

                    var dateOfBirthCell = row.Cell(columns["Född"]);
                    if (!TryParseDateOfBirth(dateOfBirthCell, out var dateOfBirth, out var onlyBirthYear))
                    {
                        skippedRows.Add(new SkippedRow(row.RowNumber(), $"Unparseable date of birth: '{dateOfBirthCell.GetString().Trim()}'"));
                        continue;
                    }

                    var classTokens = row.Cell(columns["Klasser"]).GetString()
                        .Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
                    if (classTokens.Length == 0)
                    {
                        skippedRows.Add(new SkippedRow(row.RowNumber(), "Missing class."));
                        continue;
                    }

                    var identity = DogIdentity.From(email, handlerName, dogName);

                    var matchedClasses = new List<Class>();

                    foreach (var token in classTokens)
                    {
                        if (!TryResolveClass(classes, token, size, out var classEntity))
                        {
                            skippedRows.Add(new SkippedRow(row.RowNumber(), $"Unknown class: '{token}'"));
                            continue;
                        }

                        var key = (classEntity.Id, identity);
                        if (entered.Contains(key))
                        {
                            var reason = struckDogs.Contains(key)
                                ? $"Struck: dog '{dogName}' has a struck entry in '{token}'"
                                : $"Duplicate: dog '{dogName}' already entered in '{token}'";
                            skippedRows.Add(new SkippedRow(row.RowNumber(), reason));
                            continue;
                        }

                        if (classEntity.Status == ClassStatus.Finished)
                        {
                            skippedRows.Add(new SkippedRow(row.RowNumber(), $"Class is finished: '{token}'"));
                            continue;
                        }

                        entered.Add(key);
                        matchedClasses.Add(classEntity);
                    }

                    if (matchedClasses.Count == 0)
                    {
                        continue;
                    }

                    var breed = row.Cell(columns["Hundens ras (valfri)"]).GetString().Trim();
                    var dog = registry.FindOrAdd(
                        new DogRegistration(handlerName, email, dogName, breed, dateOfBirth, onlyBirthYear));
                    newEntries.AddRange(matchedClasses.Select(c => CreateEntry(dog.Id, c, lastNumbers)));
                }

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

        private static bool TryParseDateOfBirth(IXLCell cell, out DateOnly date, out bool onlyYear)
        {
            onlyYear = false;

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
                onlyYear = true;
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
