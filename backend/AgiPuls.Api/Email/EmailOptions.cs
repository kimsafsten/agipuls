namespace AgiPuls.Api.Email;

// Where outgoing email goes. On the HostUp VPS this is the server's own relay, which needs neither a
// user name nor a password. Left without a host, no email is sent (see NoopEmailSender).
public class EmailOptions
{
    public const string SectionName = "Smtp";

    public string? Host { get; set; }
    public int Port { get; set; } = 587;

    // The sender address. It must be on a domain whose DNS lets the relay send for it (the _hostup TXT
    // record and the SPF include), or the relay stops the email.
    public string? From { get; set; }
    public string FromName { get; set; } = "AgiPuls";
}
