using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace AgiPuls.Api.Migrations;

/// <inheritdoc />
public partial class _20261209095503_ClearRoundRefusals : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.UpdateData(
            table: "RuleSets",
            keyColumn: "Id",
            keyValue: new Guid("1270a699-6c5f-4865-b5a8-863ac957ebc8"),
            columns: new[] { "MaxRefusalsBeforeDQ", "RefusalCounts" },
            values: new object[] { 3, true });
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.UpdateData(
            table: "RuleSets",
            keyColumn: "Id",
            keyValue: new Guid("1270a699-6c5f-4865-b5a8-863ac957ebc8"),
            columns: new[] { "MaxRefusalsBeforeDQ", "RefusalCounts" },
            values: new object[] { null, false });
    }
}
