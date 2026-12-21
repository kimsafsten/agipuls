using System.IO.Compression;

namespace AgiPuls.Api.Spreadsheets;

// Bounds what an imported spreadsheet may cost. An .xlsx file is a zip, so the size of the upload
// alone says little about the memory it takes to read.
public static class SpreadsheetLimits
{
    // A thousand entries are about 60 kB packed and 0.8 MB unpacked.
    public const long MaxFileBytes = 1024 * 1024;
    public const long MaxUnpackedBytes = 5 * 1024 * 1024;

    // Above MaxFileBytes, so that a file that is a bit too large still gets an answer that says so.
    public const long MaxRequestBytes = 2 * 1024 * 1024;

    public const int MaxRows = 2000;

    // Room for MaxRows rows of 50 cells.
    public const int MaxCells = 100_000;

    // How far down and to the right a value may be. A workbook takes memory for every row and column
    // that is in use, so a few values far apart cost much more than many close together.
    public const int MaxRowNumber = 10_000;
    public const int MaxColumnNumber = 200;

    // The import repeats cell text in its answer, once per skipped row or class.
    public const int MaxCellLength = 500;

    // The sizes are the ones the zip file states itself. They can't be understated: .NET refuses to
    // read a part whose content doesn't match. Throws InvalidDataException if the file isn't a zip.
    public static bool FitsUnpacked(Stream stream)
    {
        using var zip = new ZipArchive(stream, ZipArchiveMode.Read, leaveOpen: true);
        return zip.Entries.Sum(entry => entry.Length) <= MaxUnpackedBytes;
    }
}
