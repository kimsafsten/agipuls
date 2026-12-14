namespace AgiPuls.Api.Scoring;

public static class Seconds
{
    private const decimal Max = 9999.99m; // the columns are decimal(6,2)

    public static bool IsValid(decimal value) => value > 0 && value <= Max && decimal.Round(value, 2) == value;
}
