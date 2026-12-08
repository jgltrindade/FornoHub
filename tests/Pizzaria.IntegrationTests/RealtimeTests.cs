using System.Net;
using System.Text.Json;
using Microsoft.AspNetCore.Http.Connections;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.Extensions.DependencyInjection;
using Pizzaria.Domain.Common;
using Pizzaria.IntegrationTests.Infrastructure;

namespace Pizzaria.IntegrationTests;

public class RealtimeTests(ApiFactory factory) : IClassFixture<ApiFactory>
{
    private async Task<HubConnection> ConnectAsync(string email)
    {
        var token = await factory.TokenForAsync(email);
        var connection = new HubConnectionBuilder()
            .WithUrl(new Uri(factory.Server.BaseAddress, "hubs/orders"), o =>
            {
                o.HttpMessageHandlerFactory = _ => factory.Server.CreateHandler();
                o.Transports = HttpTransportType.LongPolling;
                o.AccessTokenProvider = () => Task.FromResult<string?>(token);
            })
            .AddJsonProtocol(o => o.PayloadSerializerOptions = ApiFactory.Json)
            .Build();
        await connection.StartAsync();
        return connection;
    }

    private static TaskCompletionSource<JsonElement> Listen(HubConnection connection, string method, Guid orderId, string? status = null)
    {
        var tcs = new TaskCompletionSource<JsonElement>(TaskCreationOptions.RunContinuationsAsynchronously);
        connection.On<JsonElement>(method, payload =>
        {
            if (payload.Id() == orderId && (status is null || payload.Str("status") == status)) tcs.TrySetResult(payload);
        });
        return tcs;
    }

    [Fact] // Cenário 18
    public async Task Status_update_reaches_unit_panel_and_customer_tracking_only()
    {
        var ids = await SeedIds.LoadAsync(factory);
        var customerHttp = await factory.ClientForAsync(Emails.Customer);

        await using var customerHub = await ConnectAsync(Emails.Customer);
        await using var centroHub = await ConnectAsync(Emails.AttendantCentro);
        await using var filialHub = await ConnectAsync(Emails.AttendantFilial);
        await using var otherCustomerHub = await ConnectAsync(Emails.Customer2);

        var created = new TaskCompletionSource<JsonElement>(TaskCreationOptions.RunContinuationsAsynchronously);
        centroHub.On<JsonElement>("OrderCreated", p => created.TrySetResult(p));
        var leakedToFilial = false;
        filialHub.On<JsonElement>("OrderCreated", _ => leakedToFilial = true);
        filialHub.On<JsonElement>("OrderStatusChanged", _ => leakedToFilial = true);
        var leakedToOtherCustomer = false;
        otherCustomerHub.On<JsonElement>("OrderStatusChanged", _ => leakedToOtherCustomer = true);

        var order = await customerHttp.CheckoutAsync(Http.Checkout(ids.Centro, ids.RefriLata, PaymentMethod.CashOnSite));
        Assert.Equal(order.Id(), (await created.Task.WaitAsync(TimeSpan.FromSeconds(10))).Id());

        var customerSaw = Listen(customerHub, "OrderStatusChanged", order.Id(), "Confirmed");
        var panelSaw = Listen(centroHub, "OrderStatusChanged", order.Id(), "Confirmed");

        var attendant = await factory.ClientForAsync(Emails.AttendantCentro);
        await (await attendant.PostJsonAsync($"/api/v1/orders/{order.Id()}/status", new { status = OrderStatus.Confirmed }))
            .ReadJsonAsync(HttpStatusCode.OK);

        Assert.Equal("Confirmed", (await customerSaw.Task.WaitAsync(TimeSpan.FromSeconds(10))).Str("status"));
        Assert.Equal("Confirmed", (await panelSaw.Task.WaitAsync(TimeSpan.FromSeconds(10))).Str("status"));

        // Fallback REST reflete o mesmo estado.
        var detail = await (await customerHttp.GetAsync($"/api/v1/orders/{order.Id()}")).ReadJsonAsync(HttpStatusCode.OK);
        Assert.Equal("Confirmed", detail.Str("status"));

        await Task.Delay(500);
        Assert.False(leakedToFilial);
        Assert.False(leakedToOtherCustomer);
    }

    [Fact]
    public async Task Hub_rejects_anonymous_connections()
    {
        var connection = new HubConnectionBuilder()
            .WithUrl(new Uri(factory.Server.BaseAddress, "hubs/orders"), o =>
            {
                o.HttpMessageHandlerFactory = _ => factory.Server.CreateHandler();
                o.Transports = HttpTransportType.LongPolling;
            })
            .Build();
        await Assert.ThrowsAnyAsync<Exception>(() => connection.StartAsync());
    }
}
