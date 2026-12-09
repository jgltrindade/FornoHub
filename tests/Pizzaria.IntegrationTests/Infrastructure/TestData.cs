using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Pizzaria.Domain.Common;

namespace Pizzaria.IntegrationTests.Infrastructure;

public static class Emails
{
    public const string Admin = "admin@fornohub.local";
    public const string ManagerCentro = "gerente.centro@fornohub.local";
    public const string AttendantCentro = "atendente.centro@fornohub.local";
    public const string KitchenCentro = "cozinha.centro@fornohub.local";
    public const string AttendantFilial = "atendente.filial@fornohub.local";
    public const string Customer = "cliente@fornohub.local";
    public const string Customer2 = "cliente2@fornohub.local";
}

/// <summary>Identificadores do seed demonstrativo, resolvidos pelo nome.</summary>
public sealed record SeedIds(
    Guid Centro, Guid Filial, Guid PizzaSalgada, Guid RefriLata, Guid Suco, Guid Agua, Guid PetitGateau,
    Guid Pequena, Guid Media, Guid Grande, Guid Mussarela, Guid Calabresa, Guid QuatroQueijos, Guid BordaCatupiry,
    Guid ComboFamilia, Guid ComboDupla)
{
    public static async Task<SeedIds> LoadAsync(ApiFactory factory) => factory.CachedIds ??= await factory.WithDbAsync(async db =>
    {
        async Task<Guid> Unit(string code) => (await db.StoreUnits.SingleAsync(u => u.Code == code)).Id;
        async Task<Guid> Product(string name) => (await db.Products.SingleAsync(p => p.Name == name)).Id;
        async Task<Guid> Size(string name) => (await db.PizzaSizes.SingleAsync(p => p.Name == name)).Id;
        async Task<Guid> Flavor(string name) => (await db.PizzaFlavors.SingleAsync(p => p.Name == name)).Id;
        return new SeedIds(
            await Unit("CENTRO"), await Unit("FILIAL"),
            await Product("Pizza Salgada"), await Product("Refrigerante Lata 350ml"), await Product("Suco Natural 500ml"),
            await Product("Água Mineral 500ml"), await Product("Petit Gâteau"),
            await Size("Pequena"), await Size("Média"), await Size("Grande"),
            await Flavor("Mussarela"), await Flavor("Calabresa"), await Flavor("Quatro Queijos"),
            (await db.Addons.SingleAsync(a => a.Name == "Borda de Catupiry")).Id,
            (await db.Combos.SingleAsync(c => c.Name == "Combo Família")).Id,
            (await db.Combos.SingleAsync(c => c.Name == "Combo Dupla")).Id);
    });
}

public static class Http
{
    public static async Task<JsonElement> ReadJsonAsync(this HttpResponseMessage response, HttpStatusCode? expected = null)
    {
        var text = await response.Content.ReadAsStringAsync();
        if (expected is { } status) Assert.True(response.StatusCode == status, $"Esperado {status}, obtido {response.StatusCode}: {text}");
        return string.IsNullOrEmpty(text) ? default : JsonDocument.Parse(text).RootElement.Clone();
    }

    public static Task<HttpResponseMessage> PostJsonAsync(this HttpClient client, string url, object body) =>
        client.PostAsJsonAsync(url, body, ApiFactory.Json);

    public static Task<HttpResponseMessage> PutJsonAsync(this HttpClient client, string url, object body) =>
        client.PutAsJsonAsync(url, body, ApiFactory.Json);

    public static object PickupProductCart(Guid unit, Guid product, int quantity = 1) => new
    {
        storeUnitId = unit,
        fulfillmentType = FulfillmentType.Pickup,
        items = new[] { new { kind = OrderItemKind.Product, productId = product, quantity } }
    };

    public static object Checkout(Guid unit, Guid product, PaymentMethod method, string? simulation = null, int quantity = 1,
        FulfillmentType fulfillment = FulfillmentType.Pickup, object? address = null, Guid? clientRequestId = null) => new
    {
        storeUnitId = unit,
        fulfillmentType = fulfillment,
        deliveryAddress = address,
        paymentMethod = method,
        paymentSimulation = simulation,
        clientRequestId,
        items = new[] { new { kind = OrderItemKind.Product, productId = product, quantity } }
    };

    public static object Address(string neighborhood, string zip) => new
    {
        street = "Rua de Teste", number = "10", neighborhood, city = "Florianópolis", state = "SC", zipCode = zip
    };

    public static async Task<JsonElement> CheckoutAsync(this HttpClient client, object request) =>
        await (await client.PostJsonAsync("/api/v1/orders", request)).ReadJsonAsync(HttpStatusCode.Created);

    public static string Str(this JsonElement e, string name) => e.GetProperty(name).GetString()!;
    public static decimal Dec(this JsonElement e, string name) => e.GetProperty(name).GetDecimal();
    public static Guid Id(this JsonElement e) => e.GetProperty("id").GetGuid();
}
