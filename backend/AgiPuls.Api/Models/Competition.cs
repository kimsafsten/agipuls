namespace AgiPuls.Api.Models;

public class Competition
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid OrganizerId { get; set; }
    public required string Name { get; set; }
    public required string Location { get; set; }
    public DateOnly Date { get; set; }
    public required string ContactEmail { get; set; }
}
