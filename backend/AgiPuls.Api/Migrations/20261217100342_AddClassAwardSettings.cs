using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace AgiPuls.Api.Migrations;

/// <inheritdoc />
public partial class _20261217100342_AddClassAwardSettings : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<bool>(
            name: "PrizeClearOnly",
            table: "Classes",
            type: "boolean",
            nullable: false,
            defaultValue: false);

        migrationBuilder.AddColumn<int>(
            name: "PrizeCount",
            table: "Classes",
            type: "integer",
            nullable: true);

        migrationBuilder.AddColumn<int>(
            name: "PrizeRule",
            table: "Classes",
            type: "integer",
            nullable: true);

        migrationBuilder.AddColumn<bool>(
            name: "RosetteClearOnly",
            table: "Classes",
            type: "boolean",
            nullable: false,
            defaultValue: false);

        migrationBuilder.AddColumn<int>(
            name: "RosetteCount",
            table: "Classes",
            type: "integer",
            nullable: true);

        migrationBuilder.AddColumn<int>(
            name: "RosetteRule",
            table: "Classes",
            type: "integer",
            nullable: true);
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropColumn(
            name: "PrizeClearOnly",
            table: "Classes");

        migrationBuilder.DropColumn(
            name: "PrizeCount",
            table: "Classes");

        migrationBuilder.DropColumn(
            name: "PrizeRule",
            table: "Classes");

        migrationBuilder.DropColumn(
            name: "RosetteClearOnly",
            table: "Classes");

        migrationBuilder.DropColumn(
            name: "RosetteCount",
            table: "Classes");

        migrationBuilder.DropColumn(
            name: "RosetteRule",
            table: "Classes");
    }
}
