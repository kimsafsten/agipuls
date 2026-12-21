namespace AgiPuls.Api.Models;

public class Entry
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid DogId { get; set; }
    public Dog? Dog { get; set; }
    public Guid ClassId { get; set; }
    // Set when the start order is drawn (or when a late entry is added after that). Moves can still
    // change it until the start list is published, then it is fixed.
    public int? StartNumber { get; set; }

    // The order the dogs actually run in. Starts out equal to StartNumber. Until publishing a move
    // changes both, after that only this one. Set exactly when StartNumber is.
    public int? RunningOrder { get; set; }

    // An entry is never deleted: the organizer needs the handler's email and the class to refund
    // the fee. A struck entry stays in the database and keeps its numbers, but takes no part in the
    // class: no draw, no placement, no result.
    public bool IsStruck { get; set; }

    public Result? Result { get; set; }
}
