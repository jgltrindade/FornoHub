using Pizzaria.Domain.Common;

namespace Pizzaria.Domain.Orders;

/// <summary>
/// Máquina de estados do pedido. Define as transições válidas e quais perfis podem executá-las.
/// Perfil nulo representa o sistema (ex.: aprovação de pagamento).
/// </summary>
public static class OrderStatusMachine
{
    private const UserRole Owner = UserRole.OwnerAdmin;
    private const UserRole Manager = UserRole.UnitManager;
    private const UserRole Attendant = UserRole.Attendant;
    private const UserRole Kitchen = UserRole.Kitchen;
    private const UserRole Courier = UserRole.Courier;
    private const UserRole Customer = UserRole.Customer;

    private sealed record Rule(
        OrderStatus From, OrderStatus To, bool AllowSystem, UserRole[] Roles,
        FulfillmentType? OnlyFor = null);

    private static readonly Rule[] Rules =
    [
        // Somente o sistema libera o pedido após confirmação do pagamento online (RN-016).
        new(OrderStatus.AwaitingPayment, OrderStatus.Received, true, []),
        new(OrderStatus.AwaitingPayment, OrderStatus.Cancelled, true, [Customer, Attendant, Manager, Owner]),

        new(OrderStatus.Received, OrderStatus.Confirmed, false, [Attendant, Manager, Owner]),
        new(OrderStatus.Received, OrderStatus.Cancelled, false, [Customer, Attendant, Manager, Owner]),

        new(OrderStatus.Confirmed, OrderStatus.Preparing, false, [Kitchen, Attendant, Manager, Owner]),
        new(OrderStatus.Confirmed, OrderStatus.Cancelled, false, [Attendant, Manager, Owner]),

        new(OrderStatus.Preparing, OrderStatus.ReadyForPickup, false, [Kitchen, Attendant, Manager, Owner]),
        new(OrderStatus.Preparing, OrderStatus.Cancelled, false, [Manager, Owner]),

        new(OrderStatus.ReadyForPickup, OrderStatus.OutForDelivery, false, [Attendant, Courier, Manager, Owner], FulfillmentType.Delivery),
        new(OrderStatus.ReadyForPickup, OrderStatus.Completed, false, [Attendant, Manager, Owner], FulfillmentType.Pickup),
        new(OrderStatus.ReadyForPickup, OrderStatus.Cancelled, false, [Manager, Owner]),

        new(OrderStatus.OutForDelivery, OrderStatus.Completed, false, [Courier, Attendant, Manager, Owner]),
    ];

    private static readonly OrderStatus[] ProductionStages =
        [OrderStatus.Received, OrderStatus.Confirmed, OrderStatus.Preparing, OrderStatus.ReadyForPickup, OrderStatus.OutForDelivery, OrderStatus.Completed];

    public static bool CanTransition(Order order, OrderStatus target, UserRole? role)
    {
        var rule = Rules.FirstOrDefault(r => r.From == order.Status && r.To == target);
        if (rule is null) return false;
        if (rule.OnlyFor is not null && rule.OnlyFor != order.FulfillmentType) return false;

        var actorAllowed = role is null ? rule.AllowSystem : rule.Roles.Contains(role.Value);
        if (!actorAllowed) return false;

        // Pagamento antecipado precisa estar aprovado para entrar/permanecer no fluxo de produção.
        if (order.RequiresOnlinePayment && ProductionStages.Contains(target) &&
            order.PaymentStatus != PaymentStatus.Approved)
            return false;

        return true;
    }

    public static IReadOnlyCollection<OrderStatus> AllowedTargets(Order order, UserRole? role) =>
        Rules.Where(r => r.From == order.Status)
             .Select(r => r.To)
             .Distinct()
             .Where(to => CanTransition(order, to, role))
             .ToArray();
}
