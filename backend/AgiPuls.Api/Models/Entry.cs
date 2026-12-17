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

    // An entry is never deleted: the organizer needs the handler's email and the class to refund
    // the fee. A struck entry stays in the database and keeps its numbers, but takes no part in the
    // class: no draw, no placement, no result.
    public bool IsStruck { get; set; }

    public Result? Result { get; set; }
}
