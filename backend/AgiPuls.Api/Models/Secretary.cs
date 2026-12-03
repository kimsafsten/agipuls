namespace AgiPuls.Api.Models;

public class Secretary
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid OrganizerId { get; set; }
    public required string Username { get; set; }
    public required string PasswordHash { get; set; }
}
