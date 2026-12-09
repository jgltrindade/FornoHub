using System.Net;
using System.Text.Json;
using Pizzaria.IntegrationTests.Infrastructure;

namespace Pizzaria.IntegrationTests;

/// <summary>Consulta de CEP com verificação de entrega (diretório fictício da demonstração; ViaCEP desligado nos testes).</summary>
public class ZipLookupTests(ApiFactory factory) : IClassFixture<ApiFactory>
{
    private async Task<JsonElement> LookupAsync(string zip) =>
        await (await factory.CreateClient().PostJsonAsync("/api/v1/units/zip-lookup", new { zipCode = zip })).ReadJsonAsync(HttpStatusCode.OK);

    private static string[] UnitNames(JsonElement r) =>
        r.GetProperty("units").EnumerateArray().Select(u => u.GetProperty("unit").Str("name")).ToArray();

    [Fact]
    public async Task Known_zip_fills_address_and_lists_units_that_deliver()
    {
        var result = await LookupAsync("99010-500");
        Assert.Equal("Found", result.Str("status"));
        Assert.Equal("99010500", result.Str("zipCode"));
        var address = result.GetProperty("address");
        Assert.Equal("Rua Imaginária", address.Str("street"));
        Assert.Equal("Centro", address.Str("neighborhood"));
        Assert.Equal("Cidade Demo", address.Str("city"));
        Assert.Equal("SP", address.Str("state"));
        Assert.Equal(["Unidade Centro"], UnitNames(result));
    }

    [Fact]
    public async Task Neighborhood_from_zip_matches_areas_without_zip_range()
    {
        var result = await LookupAsync("99030120"); // Vila Nova: atendida pelas duas unidades por bairro
        Assert.Equal(2, UnitNames(result).Length);
    }

    [Fact]
    public async Task Zip_outside_every_area_is_found_but_has_no_units()
    {
        var result = await LookupAsync("99040000");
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
}
