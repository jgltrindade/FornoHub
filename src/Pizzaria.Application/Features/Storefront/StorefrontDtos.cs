using System.ComponentModel.DataAnnotations;
using Pizzaria.Application.Common;
using Pizzaria.Domain.Common;
using Pizzaria.Domain.Units;

namespace Pizzaria.Application.Features.Storefront;

public sealed record StoreHoursDto(DayOfWeek DayOfWeek, string OpenTime, string CloseTime, bool IsClosed)
{
    public static StoreHoursDto From(StoreHours h) => new(h.DayOfWeek, h.OpenTime.ToString("HH:mm"), h.CloseTime.ToString("HH:mm"), h.IsClosed);
}

public sealed record UnitPublicDto(
    Guid Id, string Name, string Code, string Phone, AddressDto Address,
    bool OffersDelivery, bool OffersPickup, bool IsAcceptingOrders, bool IsOpenNow,
    decimal DeliveryFee, decimal MinimumOrderValue, int EstimatedPrepMinutes, int EstimatedDeliveryMinutes,
    IReadOnlyList<PaymentMethod> PaymentMethods, IReadOnlyList<StoreHoursDto> Hours)
{
    public static UnitPublicDto From(StoreUnit u, DateTime now) => new(
        u.Id, u.Name, u.Code, u.Phone, AddressDto.From(u.Address),
        u.OffersDelivery, u.OffersPickup, u.IsAcceptingOrders, u.IsOpenAt(now),
        u.DeliveryFee, u.MinimumOrderValue, u.EstimatedPrepMinutes, u.EstimatedDeliveryMinutes,
        Enum.GetValues<PaymentMethod>().Where(u.AcceptsPaymentMethod).ToList(),
        u.Hours.OrderBy(h => ((int)h.DayOfWeek + 6) % 7).Select(StoreHoursDto.From).ToList());
}

public sealed class DeliveryEligibilityRequest
{
    [Required] public AddressDto Address { get; set; } = new();
}

public sealed record EligibleUnitDto(UnitPublicDto Unit, string AreaName, decimal DeliveryFee, decimal MinimumOrderValue, int EstimatedMinutes);

public sealed record CatalogAddonDto(Guid Id, string Name, string? Description, decimal Price);

public sealed record CatalogFlavorPriceDto(Guid SizeId, decimal Price);

public sealed record CatalogFlavorDto(Guid Id, string Name, string? Description, string? Ingredients, IReadOnlyList<CatalogFlavorPriceDto> Prices);

public sealed record CatalogSizeDto(Guid Id, string Name, string? Description, int Slices, int? DiameterCm, int MaxFlavors);

public sealed record CatalogProductDto(
    Guid Id, Guid CategoryId, string Name, string? Description, string? ImageUrl, ProductType Type,
    decimal? Price, decimal? StartingPrice, IReadOnlyList<CatalogAddonDto> Addons,
    IReadOnlyList<CatalogSizeDto> Sizes, IReadOnlyList<CatalogFlavorDto> Flavors, IReadOnlyList<CatalogAddonDto> Crusts);

public sealed record CatalogCategoryDto(Guid Id, string Name, string? Description, IReadOnlyList<CatalogProductDto> Products);

public sealed record CatalogComboItemDto(
    Guid Id, ComboItemType Type, Guid? ProductId, string Name, int Quantity, Guid? PizzaSizeId, string? SizeName, int? MaxFlavors);

public sealed record CatalogComboDto(Guid Id, string Name, string? Description, string? ImageUrl, decimal Price, IReadOnlyList<CatalogComboItemDto> Items);

public sealed record UnitCatalogDto(
    UnitPublicDto Unit, IReadOnlyList<CatalogCategoryDto> Categories, IReadOnlyList<CatalogComboDto> Combos, string PizzaPricingRule);
