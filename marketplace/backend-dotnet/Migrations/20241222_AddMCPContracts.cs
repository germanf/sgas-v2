using Microsoft.EntityFrameworkCore.Migrations;
using System;

#nullable disable

namespace SGAS.Marketplace.Migrations
{
    /// <inheritdoc />
    public partial class AddMCPContracts : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // Create toon_contracts table
            migrationBuilder.CreateTable(
                name: "toon_contracts",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false),
                    aspect_version_id = table.Column<Guid>(type: "uuid", nullable: false),
                    contract_name = table.Column<string>(type: "character varying(255)", maxLength: 255, nullable: false),
                    version = table.Column<int>(type: "integer", nullable: false),
                    contract_type = table.Column<string>(type: "character varying(50)", maxLength: 50, nullable: false),
                    definition = table.Column<string>(type: "text", nullable: false),
                    definition_hash = table.Column<string>(type: "character(64)", fixedLength: true, maxLength: 64, nullable: false),
                    fields = table.Column<string>(type: "character varying(500)", maxLength: 500, nullable: true),
                    deprecated_in = table.Column<string>(type: "character varying(20)", maxLength: 20, nullable: true),
                    is_deprecated = table.Column<bool>(type: "boolean", nullable: false, defaultValue: false),
                    created_at = table.Column<DateTime>(type: "timestamp with time zone", nullable: false, defaultValueSql: "CURRENT_TIMESTAMP"),
                    updated_at = table.Column<DateTime>(type: "timestamp with time zone", nullable: false, defaultValueSql: "CURRENT_TIMESTAMP")
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_toon_contracts", x => x.id);
                    table.ForeignKey(
                        name: "fk_toon_contracts_aspect_versions_aspect_version_id",
                        column: x => x.aspect_version_id,
                        principalTable: "aspect_versions",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                    table.UniqueConstraint(
                        name: "uk_toon_contracts_aspect_contract_version",
                        columns: x => new { x.aspect_version_id, x.contract_name, x.version });
                });

            // Create aspect_version_metadata table for additional MCP-related fields
            migrationBuilder.CreateTable(
                name: "aspect_version_metadata",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false),
                    aspect_version_id = table.Column<Guid>(type: "uuid", nullable: false),
                    metadata_key = table.Column<string>(type: "character varying(100)", maxLength: 100, nullable: false),
                    metadata_value = table.Column<string>(type: "text", nullable: false),
                    created_at = table.Column<DateTime>(type: "timestamp with time zone", nullable: false, defaultValueSql: "CURRENT_TIMESTAMP")
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_aspect_version_metadata", x => x.id);
                    table.ForeignKey(
                        name: "fk_aspect_version_metadata_aspect_versions_aspect_version_id",
                        column: x => x.aspect_version_id,
                        principalTable: "aspect_versions",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                    table.UniqueConstraint(
                        name: "uk_aspect_version_metadata_version_key",
                        columns: x => new { x.aspect_version_id, x.metadata_key });
                });

            // Create indexes for performance
            migrationBuilder.CreateIndex(
                name: "ix_toon_contracts_contract_name",
                table: "toon_contracts",
                column: "contract_name");

            migrationBuilder.CreateIndex(
                name: "ix_toon_contracts_definition_hash",
                table: "toon_contracts",
                column: "definition_hash");

            migrationBuilder.CreateIndex(
                name: "ix_aspect_version_metadata_metadata_key",
                table: "aspect_version_metadata",
                column: "metadata_key");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "aspect_version_metadata");

            migrationBuilder.DropTable(
                name: "toon_contracts");
        }
    }
}
