using System.Net;
using Pizzaria.Domain.Common;
using Pizzaria.IntegrationTests.Infrastructure;

namespace Pizzaria.IntegrationTests;

public class UnitScopeAuthorizationTests(ApiFactory factory) : IClassFixture<ApiFactory>
{
    private async Task<(SeedIds Ids, Guid CentroOrder, Guid FilialOrder)> CreateOrdersAsync()
    {
        var ids = await SeedIds.LoadAsync(factory);
        var customer = await factory.ClientForAsync(Emails.Customer);
        var centro = await customer.CheckoutAsync(Http.Checkout(ids.Centro, ids.RefriLata, PaymentMethod.CashOnSite));
        var filial = await customer.CheckoutAsync(Http.Checkout(ids.Filial, ids.RefriLata, PaymentMethod.CashOnSite));
        return (ids, centro.Id(), filial.Id());
    }

    [Fact] // Cenário 1
    public async Task Admin_can_query_both_units()
    {
        var (ids, centroOrder, filialOrder) = await CreateOrdersAsync();
        var admin = await factory.ClientForAsync(Emails.Admin);

        var units = await (await admin.GetAsync("/api/v1/admin/units")).ReadJsonAsync(HttpStatusCode.OK);
        Assert.Equal(2, units.GetArrayLength());

        var all = await (await admin.GetAsync("/api/v1/orders?pageSize=100")).ReadJsonAsync(HttpStatusCode.OK);
        var orderIds = all.GetProperty("items").EnumerateArray().Select(o => o.Id()).ToList();
        Assert.Contains(centroOrder, orderIds);
        Assert.Contains(filialOrder, orderIds);

        var filialOnly = await (await admin.GetAsync($"/api/v1/orders?unitId={ids.Filial}")).ReadJsonAsync(HttpStatusCode.OK);
        Assert.All(filialOnly.GetProperty("items").EnumerateArray(), o => Assert.Equal(ids.Filial, o.GetProperty("storeUnitId").GetGuid()));

        await (await admin.GetAsync($"/api/v1/orders/{filialOrder}")).ReadJsonAsync(HttpStatusCode.OK);
        var dashboard = await (await admin.GetAsync("/api/v1/dashboard")).ReadJsonAsync(HttpStatusCode.OK);
        Assert.Equal(2, dashboard.GetProperty("byUnit").GetArrayLength());
    }

    [Fact] // Cenário 2
    public async Task Centro_employee_cannot_access_filial_orders()
    {
        var (ids, centroOrder, filialOrder) = await CreateOrdersAsync();
        var attendant = await factory.ClientForAsync(Emails.AttendantCentro);

        Assert.Equal(HttpStatusCode.OK, (await attendant.GetAsync($"/api/v1/orders/{centroOrder}")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await attendant.GetAsync($"/api/v1/orders/{filialOrder}")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await attendant.GetAsync($"/api/v1/orders?unitId={ids.Filial}")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden,
            (await attendant.PostJsonAsync($"/api/v1/orders/{filialOrder}/status", new { status = OrderStatus.Confirmed })).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await attendant.GetAsync($"/api/v1/admin/units/{ids.Filial}")).StatusCode);

        var list = await (await attendant.GetAsync("/api/v1/orders?pageSize=100")).ReadJsonAsync(HttpStatusCode.OK);
        Assert.All(list.GetProperty("items").EnumerateArray(), o => Assert.Equal(ids.Centro, o.GetProperty("storeUnitId").GetGuid()));

        var units = await (await attendant.GetAsync("/api/v1/admin/units")).ReadJsonAsync(HttpStatusCode.OK);
        Assert.Equal(ids.Centro, Assert.Single(units.EnumerateArray()).Id());
    }

    [Fact]
    public async Task Unit_manager_cannot_change_prices_of_another_unit_or_create_units()
    {
        var ids = await SeedIds.LoadAsync(factory);
        var manager = await factory.ClientForAsync(Emails.ManagerCentro);

        Assert.Equal(HttpStatusCode.OK,
            (await manager.PutJsonAsync($"/api/v1/products/{ids.Agua}/units/{ids.Centro}", new { price = 4.5m, isAvailable = true, isVisible = true })).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden,
            (await manager.PutJsonAsync($"/api/v1/products/{ids.Agua}/units/{ids.Filial}", new { price = 1m, isAvailable = true, isVisible = true })).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden,
            (await manager.PutJsonAsync($"/api/v1/pizza-flavors/{ids.Mussarela}/prices",
                new { prices = new[] { new { storeUnitId = ids.Filial, pizzaSizeId = ids.Media, price = 1m, isAvailable = true } } })).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden,
            (await manager.PostJsonAsync("/api/v1/admin/units", new { name = "X", code = "X", phone = "0", address = Http.Address("A", "99000000") })).StatusCode);
    }

    [Fact] // Cenário 17
    public async Task Customer_cannot_view_another_customers_order()
    {
        var (_, centroOrder, _) = await CreateOrdersAsync();
        var other = await factory.ClientForAsync(Emails.Customer2);

        Assert.Equal(HttpStatusCode.Forbidden, (await other.GetAsync($"/api/v1/orders/{centroOrder}")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden,
            (await other.PostJsonAsync($"/api/v1/orders/{centroOrder}/status", new { status = OrderStatus.Cancelled })).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await other.GetAsync("/api/v1/orders")).StatusCode);

        var mine = await (await other.GetAsync("/api/v1/me/orders")).ReadJsonAsync(HttpStatusCode.OK);
        Assert.Equal(0, mine.GetProperty("totalCount").GetInt32());
    }

    [Fact]
    public async Task Anonymous_requests_to_protected_endpoints_are_rejected()
    {
        var client = factory.CreateClient();
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync("/api/v1/orders")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync("/api/v1/admin/units")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.PostJsonAsync("/api/v1/orders", new { })).StatusCode);
    }

    [Fact]
    public async Task Price_changes_are_recorded_in_audit_trail()
    {
        var ids = await SeedIds.LoadAsync(factory);
        var admin = await factory.ClientForAsync(Emails.Admin);
        await (await admin.PutJsonAsync($"/api/v1/products/{ids.Suco}/units/{ids.Centro}", new { price = 9.9m, isAvailable = true, isVisible = true }))
            .ReadJsonAsync(HttpStatusCode.OK);

        var logs = await (await admin.GetAsync("/api/v1/audit-logs?entityType=UnitProduct")).ReadJsonAsync(HttpStatusCode.OK);
        Assert.Contains(logs.GetProperty("items").EnumerateArray(), l => l.Str("action") == "Modified" && l.Str("changes").Contains("9.9"));
    }
}
