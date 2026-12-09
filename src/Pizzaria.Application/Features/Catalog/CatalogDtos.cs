using System.ComponentModel.DataAnnotations;
using Pizzaria.Application.Common;
using Pizzaria.Domain.Common;

namespace Pizzaria.Application.Features.Catalog;

public sealed class SaveCategoryRequest
{
    [Required, MaxLength(80)] public string Name { get; set; } = "";
    [MaxLength(300)] public string? Description { get; set; }
    [Range(0, 1000)] public int DisplayOrder { get; set; }
}

public sealed record CategoryDto(Guid Id, string Name, string? Description, int DisplayOrder, bool IsActive, int ProductCount);

public sealed class ProductFilter : PageRequest
{
    public Guid? CategoryId { get; set; }
    public ProductType? Type { get; set; }
    public bool? IsActive { get; set; }
    [MaxLength(80)] public string? Search { get; set; }
}

public sealed class SaveProductRequest
{
    [Required] public Guid CategoryId { get; set; }
    [Required, MaxLength(120)] public string Name { get; set; } = "";
    [MaxLength(500)] public string? Description { get; set; }
    [MaxLength(500), Url] public string? ImageUrl { get; set; }
    [Required] public ProductType Type { get; set; }
    [Range(0, 1000)] public int DisplayOrder { get; set; }
    /// <summary>Pizzas: oferece escolha de borda. Omitido mantém o valor atual (ligado em produtos novos).</summary>
    public bool? OffersCrust { get; set; }
}

public sealed class UnitProductRequest
{
    [Range(0, 10000)] public decimal? Price { get; set; }
    public bool IsAvailable { get; set; } = true;
    public bool IsVisible { get; set; } = true;
}

public sealed class ProductAddonsRequest
{
    [MaxLength(50)] public List<Guid> AddonIds { get; set; } = [];
}

public sealed record UnitProductDto(Guid StoreUnitId, string StoreUnitName, decimal? Price, bool IsAvailable, bool IsVisible);

public sealed record ProductListItemDto(
    Guid Id, string Name, Guid CategoryId, string CategoryName, ProductType Type, bool IsActive, int DisplayOrder, string? ImageUrl, int UnitCount);

public sealed record ProductDetailDto(
    Guid Id, string Name, string? Description, string? ImageUrl, Guid CategoryId, ProductType Type, bool IsActive, int DisplayOrder,
    IReadOnlyList<UnitProductDto> Units, IReadOnlyList<Guid> AddonIds, bool OffersCrust);

public sealed class SaveSizeRequest
{
    [Required, MaxLength(60)] public string Name { get; set; } = "";
    [MaxLength(200)] public string? Description { get; set; }
    [Range(1, 32)] public int Slices { get; set; } = 8;
    [Range(10, 100)] public int? DiameterCm { get; set; }
    [Range(1, 5)] public int MaxFlavors { get; set; } = 1;
    [Range(0, 1000)] public int DisplayOrder { get; set; }
}

public sealed record SizeDto(Guid Id, string Name, string? Description, int Slices, int? DiameterCm, int MaxFlavors, int DisplayOrder, bool IsActive);

public sealed class SaveFlavorRequest
{
    [Required] public Guid ProductId { get; set; }
    [Required, MaxLength(100)] public string Name { get; set; } = "";
    [MaxLength(300)] public string? Description { get; set; }
    [MaxLength(500)] public string? Ingredients { get; set; }
    [Range(0, 1000)] public int DisplayOrder { get; set; }
}

public sealed record FlavorDto(Guid Id, Guid ProductId, string ProductName, string Name, string? Description, string? Ingredients, int DisplayOrder, bool IsActive);

public sealed class FlavorPriceItem
{
    [Required] public Guid StoreUnitId { get; set; }
    [Required] public Guid PizzaSizeId { get; set; }
    /// <summary>Nulo remove o preço (sabor deixa de ser vendido nesse tamanho/unidade).</summary>
    [Range(0, 10000)] public decimal? Price { get; set; }
    public bool IsAvailable { get; set; } = true;
}

public sealed class FlavorPricesRequest
{
    [Required, MaxLength(500)] public List<FlavorPriceItem> Prices { get; set; } = [];
}

public sealed record FlavorPriceDto(Guid StoreUnitId, Guid PizzaSizeId, decimal Price, bool IsAvailable);

public sealed class SaveAddonRequest
{
    [Required, MaxLength(100)] public string Name { get; set; } = "";
    [MaxLength(300)] public string? Description { get; set; }
    /// <summary>Borda recheada: vale para todas as pizzas que oferecem borda.</summary>
    public bool IsCrust { get; set; }
}

public sealed class UnitAddonRequest
{
    [Range(0, 10000)] public decimal Price { get; set; }
    public bool IsAvailable { get; set; } = true;
}

public sealed record UnitAddonDto(Guid StoreUnitId, string StoreUnitName, decimal Price, bool IsAvailable);

public sealed record AddonDto(Guid Id, string Name, string? Description, bool IsActive, IReadOnlyList<UnitAddonDto> Units, IReadOnlyList<Guid> ProductIds, bool IsCrust);
