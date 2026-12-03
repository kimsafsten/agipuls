using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

#pragma warning disable CA1814 // Prefer jagged arrays over multidimensional

namespace AgiPuls.Api.Migrations;

/// <inheritdoc />
public partial class _20261203103459_InitialCreate : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.CreateTable(
            name: "Handlers",
            columns: table => new
            {
                Id = table.Column<Guid>(type: "uuid", nullable: false),
                Name = table.Column<string>(type: "text", nullable: false),
                Email = table.Column<string>(type: "text", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_Handlers", x => x.Id);
            });

        migrationBuilder.CreateTable(
            name: "Organizers",
            columns: table => new
            {
                Id = table.Column<Guid>(type: "uuid", nullable: false),
                Name = table.Column<string>(type: "text", nullable: false),
                Email = table.Column<string>(type: "text", nullable: false),
                PasswordHash = table.Column<string>(type: "text", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_Organizers", x => x.Id);
            });

        migrationBuilder.CreateTable(
            name: "RuleSets",
            columns: table => new
            {
                Id = table.Column<Guid>(type: "uuid", nullable: false),
                Name = table.Column<string>(type: "text", nullable: false),
                IsSystem = table.Column<bool>(type: "boolean", nullable: false),
                TimeFaultsEnabled = table.Column<bool>(type: "boolean", nullable: false),
                AllowNoTimeResults = table.Column<bool>(type: "boolean", nullable: false),
                RefusalCounts = table.Column<bool>(type: "boolean", nullable: false),
                MaxRefusalsBeforeDQ = table.Column<int>(type: "integer", nullable: true),
                RefusalPenaltyValue = table.Column<int>(type: "integer", nullable: false),
                CourseFaultPenaltyValue = table.Column<int>(type: "integer", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_RuleSets", x => x.Id);
            });

        migrationBuilder.CreateTable(
            name: "Dogs",
            columns: table => new
            {
                Id = table.Column<Guid>(type: "uuid", nullable: false),
                Name = table.Column<string>(type: "text", nullable: false),
                Breed = table.Column<string>(type: "text", nullable: false),
                DateOfBirth = table.Column<DateOnly>(type: "date", nullable: false),
                HandlerId = table.Column<Guid>(type: "uuid", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_Dogs", x => x.Id);
                table.ForeignKey(
                    name: "FK_Dogs_Handlers_HandlerId",
                    column: x => x.HandlerId,
                    principalTable: "Handlers",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Restrict);
            });

        migrationBuilder.CreateTable(
            name: "Competitions",
            columns: table => new
            {
                Id = table.Column<Guid>(type: "uuid", nullable: false),
                OrganizerId = table.Column<Guid>(type: "uuid", nullable: false),
                Name = table.Column<string>(type: "text", nullable: false),
                Location = table.Column<string>(type: "text", nullable: false),
                Date = table.Column<DateOnly>(type: "date", nullable: false),
                ContactEmail = table.Column<string>(type: "text", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_Competitions", x => x.Id);
                table.ForeignKey(
                    name: "FK_Competitions_Organizers_OrganizerId",
                    column: x => x.OrganizerId,
                    principalTable: "Organizers",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Cascade);
            });

        migrationBuilder.CreateTable(
            name: "Secretaries",
            columns: table => new
            {
                Id = table.Column<Guid>(type: "uuid", nullable: false),
                OrganizerId = table.Column<Guid>(type: "uuid", nullable: false),
                Username = table.Column<string>(type: "text", nullable: false),
                PasswordHash = table.Column<string>(type: "text", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_Secretaries", x => x.Id);
                table.ForeignKey(
                    name: "FK_Secretaries_Organizers_OrganizerId",
                    column: x => x.OrganizerId,
                    principalTable: "Organizers",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Cascade);
            });

        migrationBuilder.CreateTable(
            name: "Classes",
            columns: table => new
            {
                Id = table.Column<Guid>(type: "uuid", nullable: false),
                CompetitionId = table.Column<Guid>(type: "uuid", nullable: false),
                RuleSetId = table.Column<Guid>(type: "uuid", nullable: false),
                Type = table.Column<int>(type: "integer", nullable: false),
                Level = table.Column<int>(type: "integer", nullable: false),
                CustomLevelName = table.Column<string>(type: "text", nullable: false),
                SizeCategory = table.Column<int>(type: "integer", nullable: false),
                JudgeName = table.Column<string>(type: "text", nullable: false),
                CourseLength = table.Column<int>(type: "integer", nullable: true),
                ReferenceTime = table.Column<decimal>(type: "numeric(6,2)", precision: 6, scale: 2, nullable: true),
                Status = table.Column<int>(type: "integer", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_Classes", x => x.Id);
                table.ForeignKey(
                    name: "FK_Classes_Competitions_CompetitionId",
                    column: x => x.CompetitionId,
                    principalTable: "Competitions",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Cascade);
                table.ForeignKey(
                    name: "FK_Classes_RuleSets_RuleSetId",
                    column: x => x.RuleSetId,
                    principalTable: "RuleSets",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Restrict);
            });

        migrationBuilder.CreateTable(
            name: "Entries",
            columns: table => new
            {
                Id = table.Column<Guid>(type: "uuid", nullable: false),
                DogId = table.Column<Guid>(type: "uuid", nullable: false),
                ClassId = table.Column<Guid>(type: "uuid", nullable: false),
                StartNumber = table.Column<int>(type: "integer", nullable: true)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_Entries", x => x.Id);
                table.ForeignKey(
                    name: "FK_Entries_Classes_ClassId",
                    column: x => x.ClassId,
                    principalTable: "Classes",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Cascade);
                table.ForeignKey(
                    name: "FK_Entries_Dogs_DogId",
                    column: x => x.DogId,
                    principalTable: "Dogs",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Restrict);
            });

        migrationBuilder.CreateTable(
            name: "Results",
            columns: table => new
            {
                Id = table.Column<Guid>(type: "uuid", nullable: false),
                EntryId = table.Column<Guid>(type: "uuid", nullable: false),
                Refusals = table.Column<int>(type: "integer", nullable: false),
                CourseFaults = table.Column<int>(type: "integer", nullable: false),
                TimeSeconds = table.Column<decimal>(type: "numeric(6,2)", precision: 6, scale: 2, nullable: true),
                IsDisqualified = table.Column<bool>(type: "boolean", nullable: false),
                AttendanceStatus = table.Column<int>(type: "integer", nullable: false),
                RowVersion = table.Column<byte[]>(type: "bytea", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_Results", x => x.Id);
                table.ForeignKey(
                    name: "FK_Results_Entries_EntryId",
                    column: x => x.EntryId,
                    principalTable: "Entries",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Cascade);
            });

        migrationBuilder.InsertData(
            table: "RuleSets",
            columns: new[] { "Id", "AllowNoTimeResults", "CourseFaultPenaltyValue", "IsSystem", "MaxRefusalsBeforeDQ", "Name", "RefusalCounts", "RefusalPenaltyValue", "TimeFaultsEnabled" },
            values: new object[,]
            {
                { new Guid("00eed32f-d014-44a8-9aa6-7b3bd9fbf62f"), false, 5, true, 5, "5 refusals", true, 5, true },
                { new Guid("1270a699-6c5f-4865-b5a8-863ac957ebc8"), true, 5, true, null, "Clear round", false, 5, false },
                { new Guid("2885d65b-af59-4d90-aadc-af1c0bc2ede6"), false, 5, true, 3, "Official rules", true, 5, true },
                { new Guid("d9039ceb-d71d-4e78-a6fc-9a51ede93f01"), false, 5, true, null, "No refusals", false, 5, true }
            });

        migrationBuilder.CreateIndex(
            name: "IX_Classes_CompetitionId_Type_Level_CustomLevelName_SizeCatego~",
            table: "Classes",
            columns: new[] { "CompetitionId", "Type", "Level", "CustomLevelName", "SizeCategory" },
            unique: true);

        migrationBuilder.CreateIndex(
            name: "IX_Classes_RuleSetId",
            table: "Classes",
            column: "RuleSetId");

        migrationBuilder.CreateIndex(
            name: "IX_Competitions_OrganizerId",
            table: "Competitions",
            column: "OrganizerId");

        migrationBuilder.CreateIndex(
            name: "IX_Dogs_HandlerId",
            table: "Dogs",
            column: "HandlerId");

        migrationBuilder.CreateIndex(
            name: "IX_Entries_ClassId_StartNumber",
            table: "Entries",
            columns: new[] { "ClassId", "StartNumber" },
            unique: true);

        migrationBuilder.CreateIndex(
            name: "IX_Entries_DogId",
            table: "Entries",
            column: "DogId");

        migrationBuilder.CreateIndex(
            name: "IX_Organizers_Email",
            table: "Organizers",
            column: "Email",
            unique: true);

        migrationBuilder.CreateIndex(
            name: "IX_Results_EntryId",
            table: "Results",
            column: "EntryId",
            unique: true);

        migrationBuilder.CreateIndex(
            name: "IX_Secretaries_OrganizerId",
            table: "Secretaries",
            column: "OrganizerId");

        migrationBuilder.CreateIndex(
            name: "IX_Secretaries_Username",
            table: "Secretaries",
            column: "Username",
            unique: true);
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropTable(
            name: "Results");

        migrationBuilder.DropTable(
            name: "Secretaries");

        migrationBuilder.DropTable(
            name: "Entries");

        migrationBuilder.DropTable(
            name: "Classes");

        migrationBuilder.DropTable(
            name: "Dogs");

        migrationBuilder.DropTable(
            name: "Competitions");

        migrationBuilder.DropTable(
            name: "RuleSets");

        migrationBuilder.DropTable(
            name: "Handlers");

        migrationBuilder.DropTable(
            name: "Organizers");
    }
}
