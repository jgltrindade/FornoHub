using System.Net;
using Pizzaria.Domain.Common;
using Pizzaria.IntegrationTests.Infrastructure;

namespace Pizzaria.IntegrationTests;

/// <summary>Classe própria porque avança o relógio compartilhado da fábrica.</summary>
public class StoreHoursTests(ApiFactory factory) : IClassFixture<ApiFactory>
{
    [Fact]
    public async Task Closed_unit_blocks_checkout_but_open_unit_does_not()
    {
        var ids = await SeedIds.LoadAsync(factory);
        var customer = await factory.ClientForAsync(Emails.Customer);
        factory.Clock.SetUtcNow(new DateTimeOffset(2026, 12, 14, 18, 0, 0, TimeSpan.Zero)); // segunda-feira: Filial fechada

        var response = await customer.PostJsonAsync("/api/v1/orders", Http.Checkout(ids.Filial, ids.RefriLata, PaymentMethod.CashOnSite));
        var problem = await response.ReadJsonAsync(HttpStatusCode.UnprocessableEntity);
        Assert.Contains(problem.GetProperty("errors").EnumerateArray(), e => e.GetString()!.Contains("fechada"));

        var units = await (await factory.CreateClient().GetAsync("/api/v1/units")).ReadJsonAsync(HttpStatusCode.OK);
        Assert.False(units.EnumerateArray().Single(u => u.Id() == ids.Filial).GetProperty("isOpenNow").GetBoolean());

        // Centro funciona 24h no seed demo.
        await customer.CheckoutAsync(Http.Checkout(ids.Centro, ids.RefriLata, PaymentMethod.CashOnSite));
    }
}
