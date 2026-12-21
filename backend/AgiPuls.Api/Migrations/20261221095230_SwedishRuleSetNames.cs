using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace AgiPuls.Api.Migrations;

/// <inheritdoc />
public partial class _20261221095230_SwedishRuleSetNames : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.UpdateData(
            table: "RuleSets",
            keyColumn: "Id",
            keyValue: new Guid("00eed32f-d014-44a8-9aa6-7b3bd9fbf62f"),
            column: "Name",
            value: "5 vägringar");

        migrationBuilder.UpdateData(
            table: "RuleSets",
            keyColumn: "Id",
            keyValue: new Guid("2885d65b-af59-4d90-aadc-af1c0bc2ede6"),
            column: "Name",
            value: "Officiella regler");

        migrationBuilder.UpdateData(
            table: "RuleSets",
            keyColumn: "Id",
            keyValue: new Guid("d9039ceb-d71d-4e78-a6fc-9a51ede93f01"),
            column: "Name",
            value: "Vägringar räknas inte");
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.UpdateData(
            table: "RuleSets",
            keyColumn: "Id",
            keyValue: new Guid("00eed32f-d014-44a8-9aa6-7b3bd9fbf62f"),
            column: "Name",
            value: "5 refusals");

        migrationBuilder.UpdateData(
            table: "RuleSets",
            keyColumn: "Id",
            keyValue: new Guid("2885d65b-af59-4d90-aadc-af1c0bc2ede6"),
            column: "Name",
            value: "Official rules");

        migrationBuilder.UpdateData(
            table: "RuleSets",
            keyColumn: "Id",
            keyValue: new Guid("d9039ceb-d71d-4e78-a6fc-9a51ede93f01"),
            column: "Name",
            value: "No refusals");
    }
}
