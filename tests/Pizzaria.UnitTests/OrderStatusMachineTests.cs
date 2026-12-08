using Pizzaria.Domain.Common;
using Pizzaria.Domain.Orders;

namespace Pizzaria.UnitTests;

public class OrderStatusMachineTests
{
    private static readonly DateTime Now = new(2026, 12, 9, 18, 0, 0, DateTimeKind.Utc);
    private static readonly StatusChangeActor Attendant = new(Guid.NewGuid(), "Atendente", UserRole.Attendant);
    private static readonly StatusChangeActor Kitchen = new(Guid.NewGuid(), "Cozinha", UserRole.Kitchen);
    private static readonly StatusChangeActor Manager = new(Guid.NewGuid(), "Gerente", UserRole.UnitManager);
    private static readonly StatusChangeActor Customer = new(Guid.NewGuid(), "Cliente", UserRole.Customer);

    internal static Order NewOrder(PaymentMethod method, FulfillmentType fulfillment = FulfillmentType.Pickup) =>
        Order.Create(Guid.NewGuid(), "Unidade", Guid.NewGuid(), "Cliente", null, fulfillment, method,
            fulfillment == FulfillmentType.Delivery ? new Address { Street = "R", Number = "1", Neighborhood = "Centro", City = "C", State = "SP", ZipCode = "99010000" } : null,
            null, null, 5m, 0m, null, null, null, 30, null, Now, Customer,
            id => [new OrderItem { OrderId = id, Kind = OrderItemKind.Product, Name = "Item", Quantity = 2, UnitPrice = 10m, LineTotal = 20m }]);

    [Fact]
    public void Online_order_starts_awaiting_payment_and_onsite_order_starts_received()
    {
        Assert.Equal(OrderStatus.AwaitingPayment, NewOrder(PaymentMethod.Online).Status);
        Assert.Equal(OrderStatus.Received, NewOrder(PaymentMethod.CashOnSite).Status);
    }

    [Fact] // Cenário 13
    public void Approved_online_payment_releases_order_to_the_queue()
    {
        var order = NewOrder(PaymentMethod.Online);
        order.ApplyPaymentStatus(PaymentStatus.Approved, Now);

        Assert.Equal(OrderStatus.Received, order.Status);
        order.ChangeStatus(OrderStatus.Confirmed, Attendant, Now);
        Assert.Equal(OrderStatus.Confirmed, order.Status);
    }

    [Fact] // Cenário 14
    public void Rejected_online_payment_does_not_release_production()
    {
        var order = NewOrder(PaymentMethod.Online);
        order.ApplyPaymentStatus(PaymentStatus.Rejected, Now);

        Assert.Equal(OrderStatus.AwaitingPayment, order.Status);
        Assert.Throws<DomainException>(() => order.ChangeStatus(OrderStatus.Received, Manager, Now));
        Assert.Throws<DomainException>(() => order.ChangeStatus(OrderStatus.Confirmed, Manager, Now));
        Assert.DoesNotContain(OrderStatus.Received, order.AllowedTransitions(Manager));
    }

    [Fact] // Cenário 15
    public void Onsite_payment_pending_does_not_block_preparation()
    {
        var order = NewOrder(PaymentMethod.CashOnSite);
        order.ChangeStatus(OrderStatus.Confirmed, Attendant, Now);
        order.ChangeStatus(OrderStatus.Preparing, Kitchen, Now);
        order.ChangeStatus(OrderStatus.ReadyForPickup, Kitchen, Now);

        Assert.Equal(PaymentStatus.Pending, order.PaymentStatus);
        Assert.Equal(OrderStatus.ReadyForPickup, order.Status);
    }

    [Fact]
    public void Arbitrary_jumps_are_not_allowed()
    {
        var order = NewOrder(PaymentMethod.CashOnSite);
        Assert.Throws<DomainException>(() => order.ChangeStatus(OrderStatus.Completed, Manager, Now));
    }

    [Fact]
    public void Kitchen_cannot_confirm_or_cancel()
    {
        var order = NewOrder(PaymentMethod.CashOnSite);
        Assert.Throws<DomainException>(() => order.ChangeStatus(OrderStatus.Confirmed, Kitchen, Now));
        Assert.Throws<DomainException>(() => order.ChangeStatus(OrderStatus.Cancelled, Kitchen, Now));
    }

    [Fact]
    public void Pickup_order_cannot_go_out_for_delivery_and_delivery_order_cannot_skip_it()
    {
        var pickup = NewOrder(PaymentMethod.CashOnSite);
        pickup.ChangeStatus(OrderStatus.Confirmed, Attendant, Now);
        pickup.ChangeStatus(OrderStatus.Preparing, Kitchen, Now);
        pickup.ChangeStatus(OrderStatus.ReadyForPickup, Kitchen, Now);
        Assert.Throws<DomainException>(() => pickup.ChangeStatus(OrderStatus.OutForDelivery, Attendant, Now));
        pickup.ChangeStatus(OrderStatus.Completed, Attendant, Now);

        var delivery = NewOrder(PaymentMethod.CashOnSite, FulfillmentType.Delivery);
        delivery.ChangeStatus(OrderStatus.Confirmed, Attendant, Now);
        delivery.ChangeStatus(OrderStatus.Preparing, Kitchen, Now);
        delivery.ChangeStatus(OrderStatus.ReadyForPickup, Kitchen, Now);
        Assert.Throws<DomainException>(() => delivery.ChangeStatus(OrderStatus.Completed, Attendant, Now));
        delivery.ChangeStatus(OrderStatus.OutForDelivery, Attendant, Now);
        delivery.ChangeStatus(OrderStatus.Completed, Attendant, Now);
    }

    [Fact]
    public void Customer_can_cancel_only_before_confirmation()
    {
        var order = NewOrder(PaymentMethod.CashOnSite);
        order.ChangeStatus(OrderStatus.Confirmed, Attendant, Now);
        Assert.Throws<DomainException>(() => order.ChangeStatus(OrderStatus.Cancelled, Customer, Now));

        var other = NewOrder(PaymentMethod.CashOnSite);
        other.ChangeStatus(OrderStatus.Cancelled, Customer, Now);
        Assert.Equal(OrderStatus.Cancelled, other.Status);
        Assert.Equal(PaymentStatus.Cancelled, other.PaymentStatus);
    }

    [Fact]
    public void Every_change_is_recorded_in_history_with_actor()
    {
        var order = NewOrder(PaymentMethod.CashOnSite);
        order.ChangeStatus(OrderStatus.Confirmed, Attendant, Now, "ok");

        Assert.Equal(2, order.StatusHistory.Count);
        var last = order.StatusHistory[^1];
        Assert.Equal(OrderStatus.Received, last.FromStatus);
        Assert.Equal(OrderStatus.Confirmed, last.ToStatus);
        Assert.Equal(Attendant.UserId, last.ChangedByUserId);
    }

    [Fact]
    public void Late_rejection_does_not_undo_an_approval()
    {
        var order = NewOrder(PaymentMethod.Online);
        order.ApplyPaymentStatus(PaymentStatus.Approved, Now);
        order.ApplyPaymentStatus(PaymentStatus.Rejected, Now);
        Assert.Equal(PaymentStatus.Approved, order.PaymentStatus);
    }

    [Fact]
    public void Totals_never_go_below_zero()
    {
        var order = Order.Create(Guid.NewGuid(), "U", Guid.NewGuid(), "C", null, FulfillmentType.Pickup, PaymentMethod.CashOnSite,
            null, null, null, 0m, 999m, null, null, null, 30, null, Now, Customer,
            id => [new OrderItem { OrderId = id, Kind = OrderItemKind.Product, Name = "Item", Quantity = 1, UnitPrice = 10m, LineTotal = 10m }]);
        Assert.Equal(10m, order.DiscountTotal);
        Assert.Equal(0m, order.Total);
    }
}
