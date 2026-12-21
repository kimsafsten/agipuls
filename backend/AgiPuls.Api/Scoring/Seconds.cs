namespace AgiPuls.Api.Scoring;

public static class Seconds
{
    // Official rules disqualify at twice the reference time, so longer times than this don't occur.
    private const decimal Max = 999.99m;

    public static bool IsValid(decimal value) => value > 0 && value <= Max && decimal.Round(value, 2) == value;
}
