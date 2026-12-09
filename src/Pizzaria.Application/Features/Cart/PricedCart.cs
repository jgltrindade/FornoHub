using Pizzaria.Domain.Common;
using Pizzaria.Domain.Promotions;
using Pizzaria.Domain.Units;

namespace Pizzaria.Application.Features.Cart;

public sealed record PricedFlavor(Guid Id, string Name, decimal Price);

public sealed record PricedAddon(Guid Id, string Name, decimal Price);

public sealed record PricedComponent(
    OrderItemKind Kind, Guid ProductId, string Name, string? Description, int Quantity,
    Guid? SizeId, string? SizeName, IReadOnlyList<PricedFlavor> Flavors, PricedAddon? Crust = null);

/// <summary>Linha do carrinho precificada pelo backend, com os dados que formarão o snapshot do pedido.</summary>
public sealed class PricedLine
{
    public int Index { get; init; }
    public OrderItemKind Kind { get; init; }
    public Guid? ProductId { get; init; }
    public Guid? CategoryId { get; init; }
    public Guid? ComboId { get; init; }
    public string Name { get; init; } = "";
    public string? Description { get; init; }
    public Guid? SizeId { get; init; }
    public string? SizeName { get; init; }
    public IReadOnlyList<PricedFlavor> Flavors { get; init; } = [];
    public IReadOnlyList<PricedAddon> Addons { get; init; } = [];
    public IReadOnlyList<PricedComponent> Components { get; init; } = [];
    public int Quantity { get; init; }
    public decimal UnitPrice { get; init; }
    public decimal AddonsUnitPrice { get; init; }
    /// <summary>Borda da pizza (nula = tradicional). Em combos, as bordas ficam nos componentes.</summary>
    public PricedAddon? Crust { get; init; }
    /// <summary>Preço das bordas por unidade do item (no combo, soma das bordas das pizzas).</summary>
    public decimal CrustUnitPrice { get; init; }
    public decimal LineTotal { get; init; }
    public string? Notes { get; init; }
}

public sealed class PricedCart
{
    public required StoreUnit Unit { get; init; }
    public required FulfillmentType FulfillmentType { get; init; }
    public Address? DeliveryAddress { get; init; }
    public DeliveryArea? DeliveryArea { get; init; }
    public required IReadOnlyList<PricedLine> Lines { get; init; }
    public decimal Subtotal { get; init; }
    public decimal DiscountTotal { get; init; }
    public decimal DeliveryFee { get; init; }
    public decimal Total { get; init; }
    public Promotion? Promotion { get; init; }
    public string? CouponCode { get; init; }
    public decimal MinimumOrderValue { get; init; }
    public int EstimatedMinutes { get; init; }
    public required IReadOnlyList<string> Blockers { get; init; }
    public required string PizzaPricingRule { get; init; }

    public bool CanCheckout => Blockers.Count == 0;

    public QuoteDto ToDto() => new(
        Unit.Id, Unit.Name, FulfillmentType,
        Lines.Select(l => new QuoteLineDto(
            l.Index, l.Kind, l.ProductId, l.ComboId, l.Name, l.SizeName,
            l.Flavors.Select(f => f.Name).ToList(),
            l.Addons.Select(a => new QuoteAddonDto(a.Id, a.Name, a.Price)).ToList(),
            l.Components.Select(c => new QuoteComponentDto(c.Name, c.Quantity, c.SizeName, c.Flavors.Select(f => f.Name).ToList(),
                c.Crust is null ? null : new QuoteAddonDto(c.Crust.Id, c.Crust.Name, c.Crust.Price))).ToList(),
            l.Quantity, l.UnitPrice, l.AddonsUnitPrice, l.LineTotal, l.Notes,
            l.Crust is null ? null : new QuoteAddonDto(l.Crust.Id, l.Crust.Name, l.Crust.Price), l.CrustUnitPrice)).ToList(),
        Subtotal, DiscountTotal, DeliveryFee, Total,
        Promotion is null ? null : new AppliedPromotionDto(Promotion.Id, Promotion.Name, Promotion.CouponCode, DiscountTotal),
        DeliveryArea?.Name, MinimumOrderValue, EstimatedMinutes,
        Enum.GetValues<PaymentMethod>().Where(Unit.AcceptsPaymentMethod).ToList(),
        Blockers, CanCheckout, PizzaPricingRule);
}
