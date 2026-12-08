using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using Pizzaria.Api.Security;
using Pizzaria.Application.Common;
using Pizzaria.Application.Features.Orders;
using Pizzaria.Domain.Common;

namespace Pizzaria.Api.Realtime;

/// <summary>
/// Hub de pedidos. Os grupos são definidos exclusivamente pelo servidor a partir do usuário autenticado:
/// clientes entram no próprio grupo; funcionários nos grupos das unidades vinculadas; admin no grupo global.
/// Não há método para o cliente escolher grupos.
/// </summary>
[Authorize]
public sealed class OrdersHub(IAppDbContext db) : Hub
{
    public const string Path = "/hubs/orders";

    public static string CustomerGroup(Guid customerId) => $"customer:{customerId}";
    public static string UnitGroup(Guid unitId) => $"unit:{unitId}";
    public const string AllUnitsGroup = "units:all";

    public override async Task OnConnectedAsync()
    {
        var user = Context.User;
        if (!Guid.TryParse(user?.FindFirst(AppClaims.Subject)?.Value, out var userId) ||
            !Enum.TryParse<UserRole>(user?.FindFirst(AppClaims.Role)?.Value, out var role))
        {
            Context.Abort();
            return;
        }

        if (role == UserRole.Customer)
        {
            await Groups.AddToGroupAsync(Context.ConnectionId, CustomerGroup(userId));
        }
        else if (role == UserRole.OwnerAdmin)
        {
            await Groups.AddToGroupAsync(Context.ConnectionId, AllUnitsGroup);
        }
        else
        {
            var units = await db.UserStoreUnits.AsNoTracking().Where(x => x.UserId == userId).Select(x => x.StoreUnitId).ToListAsync();
            foreach (var unitId in units) await Groups.AddToGroupAsync(Context.ConnectionId, UnitGroup(unitId));
        }
        await base.OnConnectedAsync();
    }
}

public sealed class SignalROrderNotifier(IHubContext<OrdersHub> hub, ILogger<SignalROrderNotifier> logger) : IOrderNotifier
{
    public const string OrderCreated = nameof(OrderCreated);
    public const string OrderStatusChanged = nameof(OrderStatusChanged);
    public const string PaymentStatusChanged = nameof(PaymentStatusChanged);

    public Task OrderCreatedAsync(OrderSummaryDto order, CancellationToken ct) =>
        SendAsync(OrderCreated, order, includeCustomer: true, ct);

    public Task OrderStatusChangedAsync(OrderSummaryDto order, CancellationToken ct) =>
        SendAsync(OrderStatusChanged, order, includeCustomer: true, ct);

    public Task PaymentStatusChangedAsync(OrderSummaryDto order, CancellationToken ct) =>
        SendAsync(PaymentStatusChanged, order, includeCustomer: true, ct);

    private async Task SendAsync(string method, OrderSummaryDto order, bool includeCustomer, CancellationToken ct)
    {
        try
        {
            var groups = new List<string> { OrdersHub.UnitGroup(order.StoreUnitId), OrdersHub.AllUnitsGroup };
            if (includeCustomer) groups.Add(OrdersHub.CustomerGroup(order.CustomerId));
            await hub.Clients.Groups(groups).SendAsync(method, order, ct);
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            // Falha no tempo real não pode desfazer a operação: os clientes têm fallback por consulta REST.
            logger.LogWarning(ex, "Falha ao publicar {Event} do pedido {OrderCode}", method, order.Code);
        }
    }
}
