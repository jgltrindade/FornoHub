using System.Net;
using Microsoft.EntityFrameworkCore;
using Pizzaria.Domain.Common;
using Pizzaria.IntegrationTests.Infrastructure;

namespace Pizzaria.IntegrationTests;

public class CheckoutTests(ApiFactory factory) : IClassFixture<ApiFactory>
{
    private static object PizzaCart(Guid unit, Guid pizza, Guid size, Guid[] flavors, Guid[]? addons = null, string? coupon = null, Guid? crust = null) => new
    {
        storeUnitId = unit,
        fulfillmentType = FulfillmentType.Pickup,
        couponCode = coupon,
        items = new[] { new { kind = OrderItemKind.Pizza, productId = pizza, pizzaSizeId = size, flavorIds = flavors, addonIds = addons ?? [], crustId = crust, quantity = 1 } }
    };

    [Fact] // Cenário 8
    public async Task Address_outside_delivery_area_blocks_delivery_checkout()
    {
        var ids = await SeedIds.LoadAsync(factory);
        var customer = await factory.ClientForAsync(Emails.Customer);
        var request = Http.Checkout(ids.Centro, ids.RefriLata, PaymentMethod.CashOnSite, quantity: 10,
            fulfillment: FulfillmentType.Delivery, address: Http.Address("Jardim das Flores", "99025000"));

        var quote = await (await customer.PostJsonAsync("/api/v1/cart/quote", request)).ReadJsonAsync(HttpStatusCode.OK);
        Assert.False(quote.GetProperty("canCheckout").GetBoolean());
        Assert.Contains(quote.GetProperty("blockers").EnumerateArray(), b => b.GetString()!.Contains("Não há entrega"));

        var checkout = await customer.PostJsonAsync("/api/v1/orders", request);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, checkout.StatusCode);
    }

    [Fact]
    public async Task Delivery_inside_area_uses_area_fee_and_minimum_order()
    {
        var ids = await SeedIds.LoadAsync(factory);
        var customer = await factory.ClientForAsync(Emails.Customer);
        var small = Http.Checkout(ids.Centro, ids.RefriLata, PaymentMethod.CashOnSite, quantity: 1,
            fulfillment: FulfillmentType.Delivery, address: Http.Address("Centro", "99012000"));
        var quote = await (await customer.PostJsonAsync("/api/v1/cart/quote", small)).ReadJsonAsync(HttpStatusCode.OK);
        Assert.Contains(quote.GetProperty("blockers").EnumerateArray(), b => b.GetString()!.Contains("pedido mínimo"));

        var order = await customer.CheckoutAsync(Http.Checkout(ids.Centro, ids.RefriLata, PaymentMethod.CashOnSite, quantity: 6,
            fulfillment: FulfillmentType.Delivery, address: Http.Address("Centro", "99012000")));
        Assert.Equal(5m, order.Dec("deliveryFee"));      // taxa da área
        Assert.Equal(41m, order.Dec("total"));           // 6 x 6,00 + 5,00
        Assert.Equal("Centro (faixa de CEP)", order.Str("deliveryAreaName"));
    }

    [Fact] // Cenário 9
    public async Task Flavor_limit_of_size_is_enforced()
    {
        var ids = await SeedIds.LoadAsync(factory);
        var response = await factory.CreateClient().PostJsonAsync("/api/v1/cart/quote",
            PizzaCart(ids.Centro, ids.PizzaSalgada, ids.Pequena, [ids.Mussarela, ids.Calabresa]));
        var problem = await response.ReadJsonAsync(HttpStatusCode.UnprocessableEntity);
        Assert.Contains("no máximo 1", problem.GetProperty("errors")[0].GetString());
    }

    [Fact] // Cenário 10
    public async Task Two_flavor_pizza_uses_highest_price_rule()
    {
        var ids = await SeedIds.LoadAsync(factory);
        var quote = await (await factory.CreateClient().PostJsonAsync("/api/v1/cart/quote",
                PizzaCart(ids.Centro, ids.PizzaSalgada, ids.Media, [ids.Mussarela, ids.Calabresa], crust: ids.BordaCatupiry)))
            .ReadJsonAsync(HttpStatusCode.OK);
        var line = quote.GetProperty("lines")[0];
        Assert.Equal(45m, line.Dec("unitPrice"));        // Mussarela 42 x Calabresa 45 → 45
        Assert.Equal(8m, line.Dec("crustUnitPrice"));    // Borda de Catupiry no Centro
        Assert.Equal(53m, quote.Dec("subtotal"));

        var filial = await (await factory.CreateClient().PostJsonAsync("/api/v1/cart/quote",
                PizzaCart(ids.Filial, ids.PizzaSalgada, ids.Media, [ids.Mussarela, ids.Calabresa])))
            .ReadJsonAsync(HttpStatusCode.OK);
        Assert.Equal(49.5m, filial.GetProperty("lines")[0].Dec("unitPrice")); // 45 + 10% na Filial
    }

    [Fact]
    public async Task Only_one_crust_per_pizza_and_never_as_addon()
    {
        var ids = await SeedIds.LoadAsync(factory);
        var asAddon = await factory.CreateClient().PostJsonAsync("/api/v1/cart/quote",
            PizzaCart(ids.Centro, ids.PizzaSalgada, ids.Media, [ids.Mussarela], [ids.BordaCatupiry], crust: ids.BordaCatupiry));
        Assert.Equal(HttpStatusCode.UnprocessableEntity, asAddon.StatusCode);

        var catalog = await (await factory.CreateClient().GetAsync($"/api/v1/units/{ids.Centro}/catalog")).ReadJsonAsync(HttpStatusCode.OK);
        var pizza = catalog.GetProperty("categories").EnumerateArray().SelectMany(c => c.GetProperty("products").EnumerateArray())
            .Single(p => p.Id() == ids.PizzaSalgada);
        Assert.Contains(ids.BordaCatupiry, pizza.GetProperty("crusts").EnumerateArray().Select(c => c.Id()));
        Assert.DoesNotContain(ids.BordaCatupiry, pizza.GetProperty("addons").EnumerateArray().Select(c => c.Id()));
    }

    [Fact]
    public async Task Pizza_that_stopped_offering_crust_rejects_it()
    {
        var ids = await SeedIds.LoadAsync(factory);
        var (doce, chocolate, media) = await factory.WithDbAsync(async db =>
        {
            var product = await db.Products.SingleAsync(p => p.Name == "Pizza Doce");
            product.OffersCrust = false;
            await db.SaveChangesAsync();
            return (product.Id, (await db.PizzaFlavors.SingleAsync(f => f.Name == "Chocolate")).Id, ids.Media);
        });
        try
        {
            var response = await factory.CreateClient().PostJsonAsync("/api/v1/cart/quote",
                PizzaCart(ids.Centro, doce, media, [chocolate], crust: ids.BordaCatupiry));
            var problem = await response.ReadJsonAsync(HttpStatusCode.UnprocessableEntity);
            Assert.Contains("não oferece escolha de borda", problem.GetProperty("errors")[0].GetString());
        }
        finally
        {
            await factory.WithDbAsync(async db =>
            {
                (await db.Products.SingleAsync(p => p.Id == doce)).OffersCrust = true;
                return await db.SaveChangesAsync();
            });
        }
    }

    [Fact]
    public async Task Combo_pizza_crust_is_added_to_combo_price()
    {
        var ids = await SeedIds.LoadAsync(factory);
        var slotId = await factory.WithDbAsync(db => db.ComboItems
            .Where(i => i.ComboId == ids.ComboFamilia && i.Type == ComboItemType.PizzaSlot).Select(i => i.Id).SingleAsync());
        var quote = await (await factory.CreateClient().PostJsonAsync("/api/v1/cart/quote", new
        {
            storeUnitId = ids.Centro, fulfillmentType = FulfillmentType.Pickup,
            items = new[]
            {
                new { kind = OrderItemKind.Combo, comboId = ids.ComboFamilia, quantity = 1,
                      comboPizzas = new[] { new { comboItemId = slotId, flavorIds = new[] { ids.Mussarela }, crustId = (Guid?)ids.BordaCatupiry } } }
            }
        })).ReadJsonAsync(HttpStatusCode.OK);
        var line = quote.GetProperty("lines")[0];
        Assert.Equal(8m, line.Dec("crustUnitPrice"));
        Assert.Equal(87.90m, line.Dec("lineTotal")); // 79,90 + borda 8,00
    }

    [Fact]
    public async Task Client_supplied_prices_are_ignored()
    {
        var ids = await SeedIds.LoadAsync(factory);
        var quote = await (await factory.CreateClient().PostJsonAsync("/api/v1/cart/quote", new
        {
            storeUnitId = ids.Centro, fulfillmentType = FulfillmentType.Pickup, total = 0.01m,
            items = new[] { new { kind = OrderItemKind.Product, productId = ids.RefriLata, quantity = 1, unitPrice = 0.01m } }
        })).ReadJsonAsync(HttpStatusCode.OK);
        Assert.Equal(6m, quote.Dec("total"));
    }

    [Fact] // Cenário 11
    public async Task Expired_or_inapplicable_coupon_is_rejected_by_backend()
    {
        var ids = await SeedIds.LoadAsync(factory);
        var client = factory.CreateClient();

        var expired = await client.PostJsonAsync("/api/v1/cart/quote", PizzaCart(ids.Centro, ids.PizzaSalgada, ids.Grande, [ids.Mussarela], coupon: "NATAL2025"));
        Assert.Contains("expirada", (await expired.ReadJsonAsync(HttpStatusCode.UnprocessableEntity)).Str("title"));

        var belowMinimum = await client.PostJsonAsync("/api/v1/cart/quote", PizzaCart(ids.Centro, ids.PizzaSalgada, ids.Pequena, [ids.Mussarela], coupon: "BEMVINDO10"));
        Assert.Contains("pedido mínimo", (await belowMinimum.ReadJsonAsync(HttpStatusCode.UnprocessableEntity)).Str("title"));

        var unknown = await client.PostJsonAsync("/api/v1/cart/quote", PizzaCart(ids.Centro, ids.PizzaSalgada, ids.Grande, [ids.Mussarela], coupon: "NAOEXISTE"));
        Assert.Equal(HttpStatusCode.UnprocessableEntity, unknown.StatusCode);

        var valid = await (await client.PostJsonAsync("/api/v1/cart/quote", PizzaCart(ids.Centro, ids.PizzaSalgada, ids.Grande, [ids.Mussarela], coupon: "bemvindo10")))
            .ReadJsonAsync(HttpStatusCode.OK);
        Assert.Equal(5.2m, valid.Dec("discountTotal")); // 10% de 52

        // Promoção automática de bebidas é restrita à Filial: não se aplica no Centro.
        var centroDrinks = await (await client.PostJsonAsync("/api/v1/cart/quote", Http.PickupProductCart(ids.Centro, ids.RefriLata, 2)))
            .ReadJsonAsync(HttpStatusCode.OK);
        Assert.Equal(0m, centroDrinks.Dec("discountTotal"));
    }

    [Fact] // Cenário 12
    public async Task Price_change_after_purchase_does_not_change_order_snapshot()
    {
        var ids = await SeedIds.LoadAsync(factory);
        var customer = await factory.ClientForAsync(Emails.Customer);
        var order = await customer.CheckoutAsync(Http.Checkout(ids.Centro, ids.Suco, PaymentMethod.CashOnSite, quantity: 2));
        Assert.Equal(18m, order.Dec("total"));

        var admin = await factory.ClientForAsync(Emails.Admin);
        await (await admin.PutJsonAsync($"/api/v1/products/{ids.Suco}/units/{ids.Centro}", new { price = 15m, isAvailable = true, isVisible = true }))
            .ReadJsonAsync(HttpStatusCode.OK);
        await (await admin.PutJsonAsync($"/api/v1/products/{ids.Suco}", new
        {
            categoryId = await factory.WithDbAsync(db => db.Products.Where(p => p.Id == ids.Suco).Select(p => p.CategoryId).SingleAsync()),
            name = "Suco Renomeado", type = ProductType.Simple, displayOrder = 3
        })).ReadJsonAsync(HttpStatusCode.OK);

        var after = await (await customer.GetAsync($"/api/v1/orders/{order.Id()}")).ReadJsonAsync(HttpStatusCode.OK);
        var item = after.GetProperty("items")[0];
        Assert.Equal(9m, item.Dec("unitPrice"));
        Assert.Equal("Suco Natural 500ml", item.Str("name"));
        Assert.Equal(18m, after.Dec("total"));
    }

    [Fact]
    public async Task Repeated_checkout_with_same_request_id_does_not_duplicate_order()
    {
        var ids = await SeedIds.LoadAsync(factory);
        var customer = await factory.ClientForAsync(Emails.Customer2);
        var requestId = Guid.NewGuid();
        var first = await customer.CheckoutAsync(Http.Checkout(ids.Centro, ids.Agua, PaymentMethod.CashOnSite, clientRequestId: requestId));
        var second = await (await customer.PostJsonAsync("/api/v1/orders", Http.Checkout(ids.Centro, ids.Agua, PaymentMethod.CashOnSite, clientRequestId: requestId)))
            .ReadJsonAsync(HttpStatusCode.Created);
        Assert.Equal(first.Id(), second.Id());
    }

    [Fact]
    public async Task Combo_order_records_components_and_charges_combo_price()
    {
        var ids = await SeedIds.LoadAsync(factory);
        var customer = await factory.ClientForAsync(Emails.Customer);
        var slotId = await factory.WithDbAsync(db => db.ComboItems
            .Where(i => i.ComboId == ids.ComboFamilia && i.Type == ComboItemType.PizzaSlot).Select(i => i.Id).SingleAsync());

        var order = await customer.CheckoutAsync(new
        {
            storeUnitId = ids.Filial, fulfillmentType = FulfillmentType.Pickup, paymentMethod = PaymentMethod.CashOnSite,
            items = new[]
            {
                new { kind = OrderItemKind.Combo, comboId = ids.ComboFamilia, quantity = 1,
                      comboPizzas = new[] { new { comboItemId = slotId, flavorIds = new[] { ids.Mussarela, ids.Calabresa } } } }
            }
        });

        Assert.Equal(84.90m, order.Dec("total")); // preço local do combo na Filial
        var combo = order.GetProperty("items")[0];
        Assert.Equal(2, combo.GetProperty("components").GetArrayLength());
    }

    [Fact]
    public async Task Payment_method_not_enabled_by_unit_is_rejected()
    {
        var ids = await SeedIds.LoadAsync(factory);
        var customer = await factory.ClientForAsync(Emails.Customer);
        var response = await customer.PostJsonAsync("/api/v1/orders", Http.Checkout(ids.Filial, ids.RefriLata, PaymentMethod.CardOnSite));
        Assert.Equal(HttpStatusCode.UnprocessableEntity, response.StatusCode);
    }
}
