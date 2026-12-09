using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace AgiPuls.Api.Migrations;

/// <inheritdoc />
public partial class _20261209154146_AddResultIsCompleted : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<bool>(
            name: "IsCompleted",
            table: "Results",
            type: "boolean",
            nullable: false,
            defaultValue: false);

        // A saved time is what used to mark a run as finished, so keep those runs finished.
        migrationBuilder.Sql("""UPDATE "Results" SET "IsCompleted" = TRUE WHERE "TimeSeconds" IS NOT NULL;""");
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropColumn(
            name: "IsCompleted",
            table: "Results");
    }
}
