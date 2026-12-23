namespace AgiPuls.Api.Models;

public class Organizer
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public required string Name { get; set; }
    public required string Email { get; set; }
    public required string PasswordHash { get; set; }
    // Copied into every token. A token stops working when this changes or the account is gone.
    public Guid SecurityStamp { get; set; } = Guid.NewGuid();
}
