namespace Pizzaria.Domain.Common;

public enum UserRole
{
    Customer = 1,
    OwnerAdmin = 2,
    UnitManager = 3,
    Attendant = 4,
    Kitchen = 5,
    Courier = 6
}

public enum ProductType
{
    Simple = 1,
    Pizza = 2
}

public enum FulfillmentType
{
    Delivery = 1,
    Pickup = 2
}

public enum OrderStatus
{
    AwaitingPayment = 1,
    Received = 2,
    Confirmed = 3,
    Preparing = 4,
    ReadyForPickup = 5,
    OutForDelivery = 6,
    Completed = 7,
    Cancelled = 8
}

public enum PaymentStatus
{
    Pending = 1,
    Approved = 2,
    Rejected = 3,
    Cancelled = 4,
    Refunded = 5,
    NotRequired = 6
}

/// <summary>
/// Online: processado por gateway (no MVP, FakePaymentGateway).
/// CashOnSite / CardOnSite: pagamento na entrega ou na retirada.
/// </summary>
public enum PaymentMethod
{
    Online = 1,
    CashOnSite = 2,
    CardOnSite = 3
}

public enum OrderItemKind
{
    Product = 1,
    Pizza = 2,
    Combo = 3
}

public enum ComboItemType
{
    Product = 1,
    PizzaSlot = 2
}

public enum DiscountType
{
    Percentage = 1,
    FixedAmount = 2
}

public static class RoleGroups
{
    public static readonly UserRole[] Staff =
        [UserRole.OwnerAdmin, UserRole.UnitManager, UserRole.Attendant, UserRole.Kitchen, UserRole.Courier];

    public static bool IsStaff(UserRole role) => role != UserRole.Customer;
}
