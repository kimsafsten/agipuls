namespace AgiPuls.Api.Models;

public class Entry
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid DogId { get; set; }
    public Dog? Dog { get; set; }
    public Guid ClassId { get; set; }
    public int? StartNumber { get; set; }

    public Result? Result { get; set; }
}
