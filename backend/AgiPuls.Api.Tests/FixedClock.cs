namespace AgiPuls.Api.Tests;

// Noon on the given date, with UTC as the local time zone.
internal sealed class FixedClock(DateOnly date) : TimeProvider
{
    public override DateTimeOffset GetUtcNow() => new(date.ToDateTime(new TimeOnly(12, 0)), TimeSpan.Zero);

    public override TimeZoneInfo LocalTimeZone => TimeZoneInfo.Utc;
}
