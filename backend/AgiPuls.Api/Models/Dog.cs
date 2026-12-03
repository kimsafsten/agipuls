namespace AgiPuls.Api.Models;

public class Dog
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public required string Name { get; set; }
    public required string Breed { get; set; }
    public DateOnly DateOfBirth { get; set; }
    public Guid HandlerId { get; set; }
    public Handler? Handler { get; set; }
}
