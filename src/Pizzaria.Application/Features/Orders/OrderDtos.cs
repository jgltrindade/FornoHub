using System.ComponentModel.DataAnnotations;
using Pizzaria.Application.Common;
using Pizzaria.Application.Features.Cart;
using Pizzaria.Domain.Common;
using Pizzaria.Domain.Orders;
using Pizzaria.Domain.Payments;

namespace Pizzaria.Application.Features.Orders;

public sealed class CheckoutRequest : CartRequest
{
    [Required] public PaymentMethod PaymentMethod { get; set; }
    [MaxLength(500)] public string? Notes { get; set; }
    [MaxLength(30)] public string? ContactPhone { get; set; }
    /// <summary>Chave de idempotência gerada pelo cliente: reenviar o mesmo checkout não duplica o pedido.</summary>
    public Guid? ClientRequestId { get; set; }
    /// <summary>Somente gateway simulado: approved | rejected | pending.</summary>
    [MaxLength(20)] public string? PaymentSimulation { get; set; }
}

public sealed class ChangeStatusRequest
{
    [Required] public OrderStatus Status { get; set; }
    [MaxLength(300)] public string? Note { get; set; }
}

public sealed class RetryPaymentRequest
{
    [MaxLength(20)] public string? PaymentSimulation { get; set; }
}

public class OrderFilter : PageRequest
{
    public Guid? UnitId { get; set; }
    public List<OrderStatus>? Statuses { get; set; }
    public DateTime? From { get; set; }
    public DateTime? To { get; set; }
    [MaxLength(20)] public string? Code { get; set; }
}

public sealed record OrderSummaryDto(
    Guid Id, string Code, Guid StoreUnitId, string StoreUnitName, Guid CustomerId, string CustomerName,
    FulfillmentType FulfillmentType, OrderStatus Status, PaymentMethod PaymentMethod, PaymentStatus PaymentStatus,
    decimal Total, int ItemCount, DateTime CreatedAt, DateTime UpdatedAt)
{
    public static OrderSummaryDto From(Order o) => new(
        o.Id, o.Code, o.StoreUnitId, o.StoreUnitName, o.CustomerId, o.CustomerName, o.FulfillmentType, o.Status,
        o.PaymentMethod, o.PaymentStatus, o.Total, o.Items.Where(i => i.ParentItemId == null).Sum(i => i.Quantity),
        o.CreatedAt, o.UpdatedAt);
}

public sealed record OrderItemDto(
    Guid Id, OrderItemKind Kind, string Name, string? Description, string? SizeName, int Quantity,
    decimal UnitPrice, decimal AddonsUnitPrice, decimal LineTotal, string? Notes,
    IReadOnlyList<OrderItemFlavorDto> Flavors, IReadOnlyList<OrderItemAddonDto> Addons, IReadOnlyList<OrderItemDto> Components,
    string? CrustName, decimal CrustUnitPrice);

public sealed record OrderItemFlavorDto(string Name, decimal Price);

public sealed record OrderItemAddonDto(string Name, decimal UnitPrice);

public sealed record OrderHistoryDto(OrderStatus? FromStatus, OrderStatus ToStatus, DateTime ChangedAt, string ChangedByName, string? Note);

public sealed record PaymentDto(
    Guid Id, string Provider, PaymentMethod Method, decimal Amount, PaymentStatus Status, string? StatusDetail, DateTime CreatedAt, DateTime UpdatedAt);

public sealed record OrderDetailDto(
    Guid Id, string Code, Guid StoreUnitId, string StoreUnitName, Guid CustomerId, string CustomerName, string? CustomerPhone,
    FulfillmentType FulfillmentType, OrderStatus Status, PaymentMethod PaymentMethod, PaymentStatus PaymentStatus,
    AddressDto? DeliveryAddress, string? DeliveryAreaName, string? Notes,
    decimal Subtotal, decimal DiscountTotal, decimal DeliveryFee, decimal Total,
    string? PromotionName, string? CouponCode, int EstimatedMinutes, DateTime CreatedAt, DateTime UpdatedAt,
    IReadOnlyList<OrderItemDto> Items, IReadOnlyList<OrderHistoryDto> History, IReadOnlyList<PaymentDto> Payments,
    IReadOnlyList<OrderStatus> AllowedTransitions, bool CanRetryPayment, bool CanConfirmOnSitePayment)
{
    public static OrderDetailDto From(Order o, IReadOnlyCollection<OrderStatus> allowed, bool canRetryPayment, bool canConfirmOnSite)
    {
        OrderItemDto Map(OrderItem i) => new(
            i.Id, i.Kind, i.Name, i.Description, i.PizzaSizeName, i.Quantity, i.UnitPrice, i.AddonsUnitPrice, i.LineTotal, i.Notes,
            i.Flavors.Select(f => new OrderItemFlavorDto(f.FlavorName, f.Price)).ToList(),
            i.Addons.Select(a => new OrderItemAddonDto(a.AddonName, a.UnitPrice)).ToList(),
            o.Items.Where(c => c.ParentItemId == i.Id).Select(Map).ToList(), i.CrustName, i.CrustUnitPrice);

        return new OrderDetailDto(
            o.Id, o.Code, o.StoreUnitId, o.StoreUnitName, o.CustomerId, o.CustomerName, o.CustomerPhone,
            o.FulfillmentType, o.Status, o.PaymentMethod, o.PaymentStatus,
            o.DeliveryAddress is null ? null : AddressDto.From(o.DeliveryAddress), o.DeliveryAreaName, o.Notes,
            o.Subtotal, o.DiscountTotal, o.DeliveryFee, o.Total, o.PromotionName, o.CouponCode, o.EstimatedMinutes,
            o.CreatedAt, o.UpdatedAt,
            o.Items.Where(i => i.ParentItemId == null).Select(Map).ToList(),
            o.StatusHistory.OrderBy(h => h.ChangedAt).Select(h => new OrderHistoryDto(h.FromStatus, h.ToStatus, h.ChangedAt, h.ChangedByName, h.Note)).ToList(),
            o.Payments.OrderBy(p => p.CreatedAt).Select(p => new PaymentDto(p.Id, p.Provider, p.Method, p.Amount, p.Status, p.StatusDetail, p.CreatedAt, p.UpdatedAt)).ToList(),
            allowed.ToList(), canRetryPayment, canConfirmOnSite);
    }
}

/// <summary>Publicação de eventos de pedido em tempo real (implementada com SignalR na API).</summary>
public interface IOrderNotifier
{
    Task OrderCreatedAsync(OrderSummaryDto order, CancellationToken ct);
    Task OrderStatusChangedAsync(OrderSummaryDto order, CancellationToken ct);
    Task PaymentStatusChangedAsync(OrderSummaryDto order, CancellationToken ct);
}
