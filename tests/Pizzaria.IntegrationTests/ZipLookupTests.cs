using System.Net;
using System.Text.Json;
using Pizzaria.IntegrationTests.Infrastructure;

namespace Pizzaria.IntegrationTests;

/// <summary>Consulta de CEP com verificação de entrega (consulta falsa nos testes, com CEPs reais do centro de Florianópolis).</summary>
public class ZipLookupTests(ApiFactory factory) : IClassFixture<ApiFactory>
{
    private async Task<JsonElement> LookupAsync(string zip) =>
        await (await factory.CreateClient().PostJsonAsync("/api/v1/units/zip-lookup", new { zipCode = zip })).ReadJsonAsync(HttpStatusCode.OK);

    private static string[] UnitNames(JsonElement r) =>
        r.GetProperty("units").EnumerateArray().Select(u => u.GetProperty("unit").Str("name")).OrderBy(n => n).ToArray();

    [Fact]
    public async Task Known_zip_fills_address_and_lists_units_that_deliver()
    {
        var result = await LookupAsync("88010-001");
        Assert.Equal("Found", result.Str("status"));
        Assert.Equal("88010001", result.Str("zipCode"));
        var address = result.GetProperty("address");
        Assert.Equal("Rua Felipe Schmidt", address.Str("street"));
        Assert.Equal("Centro", address.Str("neighborhood"));
        Assert.Equal("Florianópolis", address.Str("city"));
        Assert.Equal("SC", address.Str("state"));
        Assert.Equal(["Unidade Centro"], UnitNames(result));
    }

    [Fact]
    public async Task Neighborhood_from_zip_matches_areas_without_zip_range()
    {
        Assert.Equal(["Unidade Centro", "Unidade Filial"], UnitNames(await LookupAsync("88025053"))); // Agronômica: as duas
        Assert.Equal(["Unidade Centro"], UnitNames(await LookupAsync("88020281")));                    // José Mendes
        Assert.Equal(["Unidade Filial"], UnitNames(await LookupAsync("88036002")));                    // Trindade
    }

    [Fact]
    public async Task Zip_outside_every_area_is_found_but_has_no_units()
    {
        var result = await LookupAsync("88062000"); // Lagoa da Conceição
        Assert.Equal("Found", result.Str("status"));
        Assert.Empty(UnitNames(result));
    }

    [Fact]
    public async Task Unknown_zip_is_not_found_and_invalid_zip_is_rejected()
    {
        var unknown = await LookupAsync("12345678");
        Assert.Equal("NotFound", unknown.Str("status"));
        Assert.Equal(JsonValueKind.Null, unknown.GetProperty("address").ValueKind);

        var invalid = await factory.CreateClient().PostJsonAsync("/api/v1/units/zip-lookup", new { zipCode = "123" });
        Assert.Equal(HttpStatusCode.BadRequest, invalid.StatusCode);
    }

    [Fact]
    public async Task Lookup_outage_falls_back_to_zip_range_only()
    {
        var result = await LookupAsync(FakeZipCodeLookup.Unavailable);
        Assert.Equal("Unavailable", result.Str("status"));
        Assert.Equal(JsonValueKind.Null, result.GetProperty("address").ValueKind);
        Assert.Empty(UnitNames(result)); // 88099-999 fora das faixas de CEP; sem bairro não há como casar
    }
}
