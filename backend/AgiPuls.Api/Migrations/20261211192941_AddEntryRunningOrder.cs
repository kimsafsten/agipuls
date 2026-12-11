using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace AgiPuls.Api.Migrations;

/// <inheritdoc />
public partial class _20261211192941_AddEntryRunningOrder : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<int>(
            name: "RunningOrder",
            table: "Entries",
            type: "integer",
            nullable: true);

        // The running order starts out equal to the start number, also for entries that already
        // have one.
        migrationBuilder.Sql("""UPDATE "Entries" SET "RunningOrder" = "StartNumber";""");
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropColumn(
            name: "RunningOrder",
            table: "Entries");
    }
}
