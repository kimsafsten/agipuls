using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace AgiPuls.Api.Migrations;

/// <inheritdoc />
public partial class _20261216123952_AddClassLock : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.CreateTable(
            name: "ClassLocks",
            columns: table => new
            {
                ClassId = table.Column<Guid>(type: "uuid", nullable: false),
                SecretaryId = table.Column<Guid>(type: "uuid", nullable: false),
                DeviceId = table.Column<Guid>(type: "uuid", nullable: false),
                ExpiresAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_ClassLocks", x => x.ClassId);
                table.ForeignKey(
                    name: "FK_ClassLocks_Classes_ClassId",
                    column: x => x.ClassId,
                    principalTable: "Classes",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Cascade);
                table.ForeignKey(
                    name: "FK_ClassLocks_Secretaries_SecretaryId",
                    column: x => x.SecretaryId,
                    principalTable: "Secretaries",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Cascade);
            });

        migrationBuilder.CreateIndex(
            name: "IX_ClassLocks_SecretaryId",
            table: "ClassLocks",
            column: "SecretaryId");
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropTable(
            name: "ClassLocks");
    }
}
