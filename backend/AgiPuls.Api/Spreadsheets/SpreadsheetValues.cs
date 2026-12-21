using System.Globalization;
using ClosedXML.Excel;
using DocumentFormat.OpenXml;
using DocumentFormat.OpenXml.Packaging;
using DocumentFormat.OpenXml.Spreadsheet;

namespace AgiPuls.Api.Spreadsheets;

// Reads an uploaded spreadsheet without letting ClosedXML open it. ClosedXML goes through every cell
// that a hyperlink, an array formula or a column setting points out, so a file of a few kilobytes can
// take all the memory or keep a processor busy for hours. Here only the values that the cells of the
// first sheet were saved with are read, one element at a time, and put in a new workbook. Formulas are
// never calculated.
public static class SpreadsheetValues
{
    // False if the file holds more than SpreadsheetLimits allows. Throws if it isn't a spreadsheet.
    public static bool TryLoad(Stream stream, out XLWorkbook workbook)
    {
        workbook = new XLWorkbook();
        if (!SpreadsheetLimits.FitsUnpacked(stream))
        {
            return false;
        }

        stream.Position = 0;
        using var document = SpreadsheetDocument.Open(stream, isEditable: false);
        var source = document.WorkbookPart ?? throw new InvalidDataException("The file has no workbook.");

        // The first one that is a worksheet: a sheet can also be a chart.
        var sheet = source.Workbook?.Sheets?.Elements<Sheet>()
            .Select(s => s.Id?.Value is { } id ? source.GetPartById(id) : null)
            .OfType<WorksheetPart>()
            .FirstOrDefault();

        return sheet is null || TryCopyCells(source, sheet, workbook.Worksheets.Add("Import"));
    }

    private static bool TryCopyCells(WorkbookPart source, WorksheetPart sheet, IXLWorksheet target)
    {
        var sharedStrings = ReadSharedStrings(source);
        var dateStyles = ReadDateStyles(source);
        var uses1904Dates = source.Workbook?.WorkbookProperties?.Date1904?.Value ?? false;

        // A cell and a row may leave out their address, and then follow the one before.
        var (row, column, count) = (0, 0, 0);
        using var reader = OpenXmlReader.Create(sheet);
        while (reader.Read())
        {
            if (!reader.IsStartElement)
            {
                continue;
            }

            if (reader.ElementType == typeof(Row))
            {
                var index = reader.Attributes.FirstOrDefault(a => a.LocalName == "r").Value;
                (row, column) = (index is null ? row + 1 : int.Parse(index, CultureInfo.InvariantCulture), 0);
            }
            else if (reader.ElementType == typeof(Cell))
            {
                if (++count > SpreadsheetLimits.MaxCells)
                {
                    return false;
                }

                var cell = (Cell)reader.LoadCurrentElement()!;
                var copy = cell.CellReference?.Value is { } address ? target.Cell(address) : target.Cell(row, column + 1);
                column = copy.Address.ColumnNumber;

                // An empty cell that only has a style is left out, wherever it is.
                var value = ReadValue(cell, sharedStrings, dateStyles, uses1904Dates);
                if (value.IsBlank)
                {
                    continue;
                }

                if (copy.Address.RowNumber > SpreadsheetLimits.MaxRowNumber || column > SpreadsheetLimits.MaxColumnNumber)
                {
                    return false;
                }

                copy.Value = value;
            }
        }

        return true;
    }

    private static XLCellValue ReadValue(Cell cell, List<string> sharedStrings, List<bool> dateStyles, bool uses1904Dates)
    {
        var type = cell.DataType?.Value;
        if (type == CellValues.InlineString)
        {
            return Shorten(PlainText(cell.InlineString));
        }

        var saved = cell.CellValue?.Text;
        if (string.IsNullOrEmpty(saved))
        {
            return Blank.Value;
        }

        if (type == CellValues.SharedString)
        {
            return sharedStrings[int.Parse(saved, CultureInfo.InvariantCulture)];
        }

        if (type == CellValues.Boolean)
        {
            return saved == "1";
        }

        if (type == CellValues.Date)
        {
            return DateTime.Parse(saved, CultureInfo.InvariantCulture);
        }

        // Text from a formula, or an error such as #REF!.
        if ((type is not null && type != CellValues.Number)
            || !double.TryParse(saved, NumberStyles.Float, CultureInfo.InvariantCulture, out var number))
        {
            return Shorten(saved);
        }

        // A date is saved as a number of days, and only the cell's format tells that it is one.
        var style = (int)(cell.StyleIndex?.Value ?? 0);
        const int LastDay = 2_958_465; // 9999-12-31
        const int DaysFrom1900To1904 = 1462;
        var days = uses1904Dates ? number + DaysFrom1900To1904 : number;

        return style < dateStyles.Count && dateStyles[style] && days is >= 0 and <= LastDay
            ? DateTime.FromOADate(days)
            : number;
    }

    // Cells that show the same text share one copy of it.
    private static List<string> ReadSharedStrings(WorkbookPart source)
    {
        var texts = new List<string>();
        if (source.SharedStringTablePart is not { } part)
        {
            return texts;
        }

        using var reader = OpenXmlReader.Create(part);
        while (reader.Read())
        {
            if (reader.IsStartElement && reader.ElementType == typeof(SharedStringItem))
            {
                texts.Add(Shorten(PlainText((SharedStringItem)reader.LoadCurrentElement()!)));
            }
        }

        return texts;
    }

    // The text without its formatting, and without the reading aids that some languages add.
    private static string PlainText(RstType? item) => item is null
        ? ""
        : item.GetFirstChild<Text>()?.Text ?? string.Concat(item.Elements<Run>().Select(run => run.Text?.Text));

    // Keeps one character more than is allowed, so that the import still sees that the text is too long.
    private static string Shorten(string text) => text.Length > SpreadsheetLimits.MaxCellLength
        ? text[..(SpreadsheetLimits.MaxCellLength + 1)]
        : text;

    // For each cell style, whether its number format shows a date.
    private static List<bool> ReadDateStyles(WorkbookPart source)
    {
        var styles = new List<bool>();
        if (source.WorkbookStylesPart is not { } part)
        {
            return styles;
        }

        // Looked through once per format: a file may use one long format in any number of styles.
        var customFormats = new Dictionary<uint, bool>();
        var inCellFormats = false;
        using var reader = OpenXmlReader.Create(part);
        while (reader.Read())
        {
            if (reader.ElementType == typeof(CellFormats))
            {
                inCellFormats = reader.IsStartElement;
            }
            else if (reader.IsStartElement && reader.ElementType == typeof(NumberingFormat))
            {
                var format = (NumberingFormat)reader.LoadCurrentElement()!;
                customFormats[format.NumberFormatId?.Value ?? 0] = IsDateFormat(format.FormatCode?.Value ?? "");
            }
            else if (reader.IsStartElement && inCellFormats && reader.ElementType == typeof(CellFormat))
            {
                // The number formats come before the cell formats in the file.
                var id = ((CellFormat)reader.LoadCurrentElement()!).NumberFormatId?.Value ?? 0;
                styles.Add(customFormats.TryGetValue(id, out var isDate) ? isDate : id is >= 14 and <= 17 or 22);
            }
        }

        return styles;
    }

    // A format shows a date if it names a year or a day outside of quoted text and [brackets].
    private static bool IsDateFormat(string code)
    {
        var (quoted, bracketed) = (false, false);
        for (var i = 0; i < code.Length; i++)
        {
            var c = code[i];
            if (c == '"')
            {
                quoted = !quoted;
            }
            else if (!quoted && c is '[' or ']')
            {
                bracketed = c == '[';
            }
            else if (!quoted && c == '\\')
            {
                i++;
            }
            else if (!quoted && !bracketed && c is 'y' or 'Y' or 'd' or 'D')
            {
                return true;
            }
        }

        return false;
    }
}
