namespace AgiPuls.Api.Models;

public class Entry
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid DogId { get; set; }
    public Dog? Dog { get; set; }
    public Guid ClassId { get; set; }
    // Fixed when the start list is generated (or when a late entry is added) and never changed
    // afterwards.
    public int? StartNumber { get; set; }

    // The order the dogs actually run in. Starts out equal to StartNumber and is the only thing a
    // move changes. Set exactly when StartNumber is.
    public int? RunningOrder { get; set; }

    public Result? Result { get; set; }
}
