using System.Net;
using System.Text;
using System.Text.Json;
using Pizzaria.Domain.Common;
using Pizzaria.Infrastructure.Payments;
using Pizzaria.IntegrationTests.Infrastructure;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace Pizzaria.IntegrationTests;

public class PaymentTests(ApiFactory factory) : IClassFixture<ApiFactory>
{
    [Fact] // Cenário 13
    public async Task Approved_simulated_payment_moves_online_order_forward()
    {
        var ids = await SeedIds.LoadAsync(factory);
        var customer = await factory.ClientForAsync(Emails.Customer);
        var order = await customer.CheckoutAsync(Http.Checkout(ids.Centro, ids.RefriLata, PaymentMethod.Online, "approved"));

        Assert.Equal("Received", order.Str("status"));
        Assert.Equal("Approved", order.Str("paymentStatus"));

        var attendant = await factory.ClientForAsync(Emails.AttendantCentro);
        var confirmed = await (await attendant.PostJsonAsync($"/api/v1/orders/{order.Id()}/status", new { status = OrderStatus.Confirmed }))
            .ReadJsonAsync(HttpStatusCode.OK);
        Assert.Equal("Confirmed", confirmed.Str("status"));
    }

    [Fact] // Cenário 14
    public async Task Rejected_simulated_payment_does_not_release_production()
    {
        var ids = await SeedIds.LoadAsync(factory);
        var customer = await factory.ClientForAsync(Emails.Customer);
        var order = await customer.CheckoutAsync(Http.Checkout(ids.Centro, ids.RefriLata, PaymentMethod.Online, "rejected"));
        Assert.Equal("AwaitingPayment", order.Str("status"));
        Assert.Equal("Rejected", order.Str("paymentStatus"));
        Assert.True(order.GetProperty("canRetryPayment").GetBoolean());

        var manager = await factory.ClientForAsync(Emails.ManagerCentro);
        foreach (var target in new[] { OrderStatus.Received, OrderStatus.Confirmed, OrderStatus.Preparing })
        {
            var response = await manager.PostJsonAsync($"/api/v1/orders/{order.Id()}/status", new { status = target });
            Assert.Equal(HttpStatusCode.UnprocessableEntity, response.StatusCode);
        }

        // Nova tentativa aprovada libera o pedido.
        var retried = await (await customer.PostJsonAsync($"/api/v1/orders/{order.Id()}/payments", new { paymentSimulation = "approved" }))
            .ReadJsonAsync(HttpStatusCode.OK);
        Assert.Equal("Received", retried.Str("status"));
        Assert.Equal(2, retried.GetProperty("payments").GetArrayLength());
    }

    [Fact] // Cenário 15
    public async Task Pay_on_site_keeps_payment_pending_without_blocking_preparation()
    {
        var ids = await SeedIds.LoadAsync(factory);
        var customer = await factory.ClientForAsync(Emails.Customer);
        var order = await customer.CheckoutAsync(Http.Checkout(ids.Centro, ids.RefriLata, PaymentMethod.CashOnSite));
        Assert.Equal("Received", order.Str("status"));
        Assert.Equal("Pending", order.Str("paymentStatus"));

        var attendant = await factory.ClientForAsync(Emails.AttendantCentro);
        var kitchen = await factory.ClientForAsync(Emails.KitchenCentro);
        await (await attendant.PostJsonAsync($"/api/v1/orders/{order.Id()}/status", new { status = OrderStatus.Confirmed })).ReadJsonAsync(HttpStatusCode.OK);
        var preparing = await (await kitchen.PostJsonAsync($"/api/v1/orders/{order.Id()}/status", new { status = OrderStatus.Preparing }))
            .ReadJsonAsync(HttpStatusCode.OK);
        Assert.Equal("Preparing", preparing.Str("status"));
        Assert.Equal("Pending", preparing.Str("paymentStatus"));

        var paid = await (await attendant.PostAsync($"/api/v1/orders/{order.Id()}/payments/confirm-on-site", null)).ReadJsonAsync(HttpStatusCode.OK);
        Assert.Equal("Approved", paid.Str("paymentStatus"));
    }

    [Fact] // Cenário 16
    public async Task Reprocessing_same_webhook_event_does_not_duplicate_update()
    {
        var ids = await SeedIds.LoadAsync(factory);
        var customer = await factory.ClientForAsync(Emails.Customer);
        var order = await customer.CheckoutAsync(Http.Checkout(ids.Centro, ids.RefriLata, PaymentMethod.Online, "pending"));
        Assert.Equal("AwaitingPayment", order.Str("status"));

        var externalId = await factory.WithDbAsync(db => db.Payments.Where(p => p.OrderId == order.Id()).Select(p => p.ExternalId!).SingleAsync());
        factory.Services.GetRequiredService<FakePaymentGateway>().Resolve(externalId, PaymentStatus.Approved);

        var body = JsonSerializer.Serialize(new { eventId = "evt-123", type = "payment.updated", paymentId = externalId });
        async Task<HttpResponseMessage> SendAsync(string signature)
        {
            var request = new HttpRequestMessage(HttpMethod.Post, "/api/v1/payments/webhooks/fake")
            {
                Content = new StringContent(body, Encoding.UTF8, "application/json")
            };
            request.Headers.Add(FakeWebhookVerifier.SignatureHeader, signature);
            return await factory.CreateClient().SendAsync(request);
        }

        Assert.Equal(HttpStatusCode.Unauthorized, (await SendAsync("assinatura-invalida")).StatusCode);

        var signature = FakeWebhookVerifier.Sign(ApiFactory.WebhookSecret, body);
        var first = await (await SendAsync(signature)).ReadJsonAsync(HttpStatusCode.OK);
        var second = await (await SendAsync(signature)).ReadJsonAsync(HttpStatusCode.OK);
        Assert.False(first.GetProperty("duplicate").GetBoolean());
        Assert.True(second.GetProperty("duplicate").GetBoolean());

        var detail = await (await customer.GetAsync($"/api/v1/orders/{order.Id()}")).ReadJsonAsync(HttpStatusCode.OK);
        Assert.Equal("Received", detail.Str("status"));
        Assert.Equal("Approved", detail.Str("paymentStatus"));
        Assert.Single(detail.GetProperty("history").EnumerateArray(), h => h.Str("toStatus") == "Received");
        Assert.Equal(1, await factory.WithDbAsync(db => db.PaymentWebhookEvents.CountAsync(e => e.ExternalEventId == "evt-123")));
    }

    [Fact]
    public async Task Payment_sync_fallback_reads_status_from_gateway()
    {
        var ids = await SeedIds.LoadAsync(factory);
        var customer = await factory.ClientForAsync(Emails.Customer);
        var order = await customer.CheckoutAsync(Http.Checkout(ids.Centro, ids.Agua, PaymentMethod.Online, "pending"));
        var externalId = await factory.WithDbAsync(db => db.Payments.Where(p => p.OrderId == order.Id()).Select(p => p.ExternalId!).SingleAsync());

        var still = await (await customer.PostAsync($"/api/v1/orders/{order.Id()}/payments/sync", null)).ReadJsonAsync(HttpStatusCode.OK);
        Assert.Equal("Pending", still.Str("paymentStatus"));

        factory.Services.GetRequiredService<FakePaymentGateway>().Resolve(externalId, PaymentStatus.Approved);
        var synced = await (await customer.PostAsync($"/api/v1/orders/{order.Id()}/payments/sync", null)).ReadJsonAsync(HttpStatusCode.OK);
        Assert.Equal("Approved", synced.Str("paymentStatus"));
        Assert.Equal("Received", synced.Str("status"));
    }
}
