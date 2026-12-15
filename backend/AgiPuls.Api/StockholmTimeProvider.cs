namespace AgiPuls.Api;

// "Today" for a competition means the date in Sweden, not in UTC: between midnight Swedish time
// and 01:00/02:00 UTC is still yesterday, which would put a competition in the wrong list.
public sealed class StockholmTimeProvider : TimeProvider
{
    private static readonly TimeZoneInfo Stockholm = FindStockholm();

    public override TimeZoneInfo LocalTimeZone => Stockholm;

    // A missing zone must not take every public endpoint down with a type initializer failure,
    // so try the Windows id as well and fall back to UTC (an hour or two off) as a last resort.
    private static TimeZoneInfo FindStockholm()
    {
        foreach (var id in new[] { "Europe/Stockholm", "W. Europe Standard Time" })
        {
            try
            {
                return TimeZoneInfo.FindSystemTimeZoneById(id);
            }
            catch (TimeZoneNotFoundException)
            {
            }
            catch (InvalidTimeZoneException)
            {
            }
        }

        return TimeZoneInfo.Utc;
    }
}
