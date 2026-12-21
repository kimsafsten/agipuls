namespace AgiPuls.Api.Models;

public class Secretary
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid OrganizerId { get; set; }
    public required string Username { get; set; }
    public required string PasswordHash { get; set; }
    // Copied into every token. A token stops working when this changes or the account is gone.
    public Guid SecurityStamp { get; set; } = Guid.NewGuid();
}
