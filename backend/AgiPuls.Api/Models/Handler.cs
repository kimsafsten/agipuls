namespace AgiPuls.Api.Models;

public class Handler
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public required string Name { get; set; }
    // Empty once the handler is anonymized.
    public required string Email { get; set; }

    // Set when the name was reduced to initials and the email deleted, see HandlerAnonymizer.
    public DateTimeOffset? AnonymizedAt { get; set; }
}
