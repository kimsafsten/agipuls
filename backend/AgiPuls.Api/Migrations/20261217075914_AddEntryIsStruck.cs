using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace AgiPuls.Api.Migrations;

/// <inheritdoc />
public partial class _20261217075914_AddEntryIsStruck : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<bool>(
            name: "IsStruck",
            table: "Entries",
            type: "boolean",
            nullable: false,
            defaultValue: false);
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropColumn(
            name: "IsStruck",
            table: "Entries");
    }
}
