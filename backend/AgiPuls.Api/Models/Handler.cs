namespace AgiPuls.Api.Models;

public class Handler
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public required string Name { get; set; }
    public required string Email { get; set; }
}
