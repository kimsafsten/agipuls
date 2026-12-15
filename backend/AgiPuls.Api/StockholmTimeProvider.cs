namespace AgiPuls.Api;

// "Today" for a competition means the date in Sweden, not in UTC: between midnight Swedish time
// and 01:00/02:00 UTC is still yesterday, which would put a competition in the wrong list.
public sealed class StockholmTimeProvider : TimeProvider
{
    private static readonly TimeZoneInfo Stockholm = TimeZoneInfo.FindSystemTimeZoneById("Europe/Stockholm");

    public override TimeZoneInfo LocalTimeZone => Stockholm;
}
