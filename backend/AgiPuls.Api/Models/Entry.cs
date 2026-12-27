namespace AgiPuls.Api.Models;

public class Entry
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid DogId { get; set; }
    public Dog? Dog { get; set; }
    public Guid ClassId { get; set; }
    // The entry's place in the start order until the start list is published: moving an entry
    // changes the order and the numbers follow. Publishing locks the number.
    public int? StartNumber { get; set; }

    // Before publishing this is the start order, so it equals StartNumber. After publishing it is
    // the running order, which a move can still change. Set exactly when StartNumber is.
    public int? RunningOrder { get; set; }

    // An entry is never deleted on its own: the organizer needs the handler's email and the class to refund
    // the fee. A struck entry stays in the database and keeps its numbers, but takes no part in the
    // class: no draw, no placement, no result. Struck entries go when their class or competition is
    // deleted, which the organizer confirms once the fees are refunded.
    public bool IsStruck { get; set; }

    public Result? Result { get; set; }
}
