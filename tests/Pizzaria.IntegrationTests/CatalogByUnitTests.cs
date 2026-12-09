using System.Net;
using System.Text.Json;
using Pizzaria.Domain.Common;
using Pizzaria.IntegrationTests.Infrastructure;

namespace Pizzaria.IntegrationTests;

public class CatalogByUnitTests(ApiFactory factory) : IClassFixture<ApiFactory>
{
    private async Task<JsonElement> CatalogAsync(Guid unitId) =>
        await (await factory.CreateClient().GetAsync($"/api/v1/units/{unitId}/catalog")).ReadJsonAsync(HttpStatusCode.OK);

    private static List<JsonElement> Products(JsonElement catalog) =>
        catalog.GetProperty("categories").EnumerateArray().SelectMany(c => c.GetProperty("products").EnumerateArray()).ToList();

    [Fact] // Cenários 3 e 5
    public async Task Catalog_depends_on_selected_unit_and_availability()
    {
        var ids = await SeedIds.LoadAsync(factory);
        var centro = Products(await CatalogAsync(ids.Centro));
        var filial = Products(await CatalogAsync(ids.Filial));

        // Petit Gâteau: disponível no Centro, associado mas indisponível na Filial.
        Assert.Contains(centro, p => p.Id() == ids.PetitGateau);
        Assert.DoesNotContain(filial, p => p.Id() == ids.PetitGateau);
        // Suco: associado apenas ao Centro.
        Assert.Contains(centro, p => p.Id() == ids.Suco);
        Assert.DoesNotContain(filial, p => p.Id() == ids.Suco);

        // Sabor Quatro Queijos só tem preço no Centro.
        static IEnumerable<Guid> Flavors(List<JsonElement> products, Guid pizza) =>
            products.Single(p => p.Id() == pizza).GetProperty("flavors").EnumerateArray().Select(f => f.Id());
        Assert.Contains(ids.QuatroQueijos, Flavors(centro, ids.PizzaSalgada));
        Assert.DoesNotContain(ids.QuatroQueijos, Flavors(filial, ids.PizzaSalgada));

        // Combo Dupla só no Centro.
        var filialCombos = (await CatalogAsync(ids.Filial)).GetProperty("combos").EnumerateArray().Select(c => c.Id());
        Assert.DoesNotContain(ids.ComboDupla, filialCombos);
    }

    [Fact] // Cenário 4
    public async Task Same_product_has_different_prices_per_unit()
    {
        var ids = await SeedIds.LoadAsync(factory);
        var centro = Products(await CatalogAsync(ids.Centro)).Single(p => p.Id() == ids.RefriLata);
        var filial = Products(await CatalogAsync(ids.Filial)).Single(p => p.Id() == ids.RefriLata);
        Assert.Equal(6.00m, centro.Dec("price"));
        Assert.Equal(6.50m, filial.Dec("price"));

        var quoteFilial = await (await factory.CreateClient().PostJsonAsync("/api/v1/cart/quote", Http.PickupProductCart(ids.Filial, ids.RefriLata, 2)))
            .ReadJsonAsync(HttpStatusCode.OK);
        // 2 x 6,50 = 13,00 com promoção automática de bebidas da Filial (15%) = 1,95 de desconto.
        Assert.Equal(13.00m, quoteFilial.Dec("subtotal"));
        Assert.Equal(1.95m, quoteFilial.Dec("discountTotal"));
    }

    [Fact] // Cenário 6
    public async Task Cart_cannot_contain_items_from_another_unit()
    {
        var ids = await SeedIds.LoadAsync(factory);
        var client = factory.CreateClient();

        var response = await client.PostJsonAsync("/api/v1/cart/quote", Http.PickupProductCart(ids.Filial, ids.Suco));
        var problem = await response.ReadJsonAsync(HttpStatusCode.UnprocessableEntity);
        Assert.Contains("indisponível nesta unidade", problem.GetProperty("errors")[0].GetString());

        var combo = await client.PostJsonAsync("/api/v1/cart/quote", new
        {
            storeUnitId = ids.Filial, fulfillmentType = FulfillmentType.Pickup,
            items = new[] { new { kind = OrderItemKind.Combo, comboId = ids.ComboDupla, quantity = 1 } }
        });
        Assert.Equal(HttpStatusCode.UnprocessableEntity, combo.StatusCode);
    }

    [Fact]
    public async Task Unavailable_toggle_removes_item_without_deleting_it()
    {
        var ids = await SeedIds.LoadAsync(factory);
        var admin = await factory.ClientForAsync(Emails.Admin);
        await (await admin.PutJsonAsync($"/api/v1/products/{ids.Agua}/units/{ids.Centro}", new { price = 4m, isAvailable = false, isVisible = true }))
            .ReadJsonAsync(HttpStatusCode.OK);

        Assert.DoesNotContain(Products(await CatalogAsync(ids.Centro)), p => p.Id() == ids.Agua);
        Assert.Contains(Products(await CatalogAsync(ids.Filial)), p => p.Id() == ids.Agua);
        await (await admin.GetAsync($"/api/v1/products/{ids.Agua}")).ReadJsonAsync(HttpStatusCode.OK);
    }

    [Fact]
    public async Task Delivery_eligibility_lists_units_serving_the_address()
    {
        var client = factory.CreateClient();
        var both = await (await client.PostJsonAsync("/api/v1/units/delivery-eligibility", new { address = Http.Address("Agronômica", "88025000") }))
            .ReadJsonAsync(HttpStatusCode.OK);
        Assert.Equal(2, both.GetArrayLength());

        var one = await (await client.PostJsonAsync("/api/v1/units/delivery-eligibility", new { address = Http.Address("Bairro Qualquer", "88012000") }))
            .ReadJsonAsync(HttpStatusCode.OK);
        Assert.Equal("Unidade Centro", Assert.Single(one.EnumerateArray()).GetProperty("unit").Str("name"));

        var none = await (await client.PostJsonAsync("/api/v1/units/delivery-eligibility", new { address = Http.Address("Longe", "11111111") }))
            .ReadJsonAsync(HttpStatusCode.OK);
        Assert.Equal(0, none.GetArrayLength());
    }
}
