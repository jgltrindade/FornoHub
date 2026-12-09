using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Pizzaria.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddPizzaCrusts : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<bool>(
                name: "OffersCrust",
                table: "Products",
                type: "bit",
                nullable: false,
                defaultValue: true); // pizzas existentes passam a oferecer borda; desligar é decisão do estabelecimento

            migrationBuilder.AddColumn<Guid>(
                name: "CrustId",
                table: "OrderItems",
                type: "uniqueidentifier",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "CrustName",
                table: "OrderItems",
                type: "nvarchar(500)",
                maxLength: 500,
                nullable: true);

            migrationBuilder.AddColumn<decimal>(
                name: "CrustUnitPrice",
                table: "OrderItems",
                type: "decimal(10,2)",
                precision: 10,
                scale: 2,
                nullable: false,
                defaultValue: 0m);

            migrationBuilder.AddColumn<bool>(
                name: "IsCrust",
                table: "Addons",
                type: "bit",
                nullable: false,
                defaultValue: false);

            // Bordas cadastradas como adicionais viram bordas (uma por pizza, válidas para todas as pizzas).
            migrationBuilder.Sql("UPDATE Addons SET IsCrust = 1 WHERE Name LIKE N'Borda%';");
            migrationBuilder.Sql("DELETE pa FROM ProductAddons pa INNER JOIN Addons a ON a.Id = pa.AddonId WHERE a.IsCrust = 1;");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "OffersCrust",
                table: "Products");

            migrationBuilder.DropColumn(
                name: "CrustId",
                table: "OrderItems");

            migrationBuilder.DropColumn(
                name: "CrustName",
                table: "OrderItems");

            migrationBuilder.DropColumn(
                name: "CrustUnitPrice",
                table: "OrderItems");

            migrationBuilder.DropColumn(
                name: "IsCrust",
                table: "Addons");
        }
    }
}
