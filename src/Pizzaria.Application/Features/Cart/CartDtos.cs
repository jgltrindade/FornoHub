using System.ComponentModel.DataAnnotations;
using Pizzaria.Application.Common;
using Pizzaria.Domain.Common;

namespace Pizzaria.Application.Features.Cart;

/// <summary>
/// Carrinho enviado pelo cliente. Contém apenas identificadores e escolhas; todos os preços são
/// calculados no backend (RN-006). O carrinho inteiro pertence a uma única unidade (RN-008).
/// </summary>
public class CartRequest
{
    [Required] public Guid StoreUnitId { get; set; }
    [Required] public FulfillmentType FulfillmentType { get; set; }
    public AddressDto? DeliveryAddress { get; set; }
    /// <summary>Endereço salvo do cliente autenticado (alternativa a DeliveryAddress).</summary>
    public Guid? CustomerAddressId { get; set; }
    [MaxLength(40)] public string? CouponCode { get; set; }
    [Required, MinLength(1), MaxLength(50)] public List<CartItemRequest> Items { get; set; } = [];
}

public class CartItemRequest
{
    [Required] public OrderItemKind Kind { get; set; }
    public Guid? ProductId { get; set; }
    public Guid? ComboId { get; set; }
    public Guid? PizzaSizeId { get; set; }
    [MaxLength(5)] public List<Guid> FlavorIds { get; set; } = [];
    [MaxLength(10)] public List<Guid> AddonIds { get; set; } = [];
    /// <summary>Borda da pizza (uma só). Nula = borda tradicional.</summary>
    public Guid? CrustId { get; set; }
    [Range(1, 50)] public int Quantity { get; set; } = 1;
    [MaxLength(300)] public string? Notes { get; set; }
    /// <summary>Escolha de sabores para cada pizza de um combo (uma entrada por pizza do slot).</summary>
    [MaxLength(10)] public List<ComboPizzaSelection> ComboPizzas { get; set; } = [];
}

public class ComboPizzaSelection
{
    [Required] public Guid ComboItemId { get; set; }
    [Required, MinLength(1), MaxLength(5)] public List<Guid> FlavorIds { get; set; } = [];
    /// <summary>Borda desta pizza do combo (uma só). Nula = borda tradicional.</summary>
    public Guid? CrustId { get; set; }
}

public sealed record QuoteAddonDto(Guid Id, string Name, decimal Price);

public sealed record QuoteComponentDto(string Name, int Quantity, string? SizeName, IReadOnlyList<string> Flavors, QuoteAddonDto? Crust);

public sealed record QuoteLineDto(
    int Index, OrderItemKind Kind, Guid? ProductId, Guid? ComboId, string Name, string? SizeName,
    IReadOnlyList<string> Flavors, IReadOnlyList<QuoteAddonDto> Addons, IReadOnlyList<QuoteComponentDto> Components,
    int Quantity, decimal UnitPrice, decimal AddonsUnitPrice, decimal LineTotal, string? Notes,
    QuoteAddonDto? Crust, decimal CrustUnitPrice);

public sealed record AppliedPromotionDto(Guid Id, string Name, string? CouponCode, decimal Discount);

public sealed record QuoteDto(
    Guid StoreUnitId, string StoreUnitName, FulfillmentType FulfillmentType,
    IReadOnlyList<QuoteLineDto> Lines, decimal Subtotal, decimal DiscountTotal, decimal DeliveryFee, decimal Total,
    AppliedPromotionDto? Promotion, string? DeliveryAreaName, decimal MinimumOrderValue, int EstimatedMinutes,
    IReadOnlyList<PaymentMethod> PaymentMethods, IReadOnlyList<string> Blockers, bool CanCheckout, string PizzaPricingRule);
