using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace AgiPuls.Api.Migrations;

/// <inheritdoc />
public partial class _20261221123842_AddHandlerAnonymizedAt : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<DateTimeOffset>(
            name: "AnonymizedAt",
            table: "Handlers",
            type: "timestamp with time zone",
            nullable: true);
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropColumn(
            name: "AnonymizedAt",
            table: "Handlers");
    }
}
