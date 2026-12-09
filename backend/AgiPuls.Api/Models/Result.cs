namespace AgiPuls.Api.Models;

public class Result
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid EntryId { get; set; }
    public int Refusals { get; set; }
    public int CourseFaults { get; set; }
    public decimal? TimeSeconds { get; set; }
    public bool IsDisqualified { get; set; }

    // The run is finished and may be ranked. Saving a time sets it (except under rule sets that
    // take no time); those rule sets use an explicit "mark as completed" action instead.
    public bool IsCompleted { get; set; }
    public AttendanceStatus AttendanceStatus { get; set; } = AttendanceStatus.Present;

    public byte[] RowVersion { get; set; } = [];
}
