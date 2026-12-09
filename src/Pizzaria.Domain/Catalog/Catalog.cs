using Pizzaria.Domain.Common;

namespace Pizzaria.Domain.Catalog;

public class Category : Entity
{
    public string Name { get; set; } = "";
    public string? Description { get; set; }
    public int DisplayOrder { get; set; }
    public bool IsActive { get; set; } = true;
}

/// <summary>Produto do catálogo central. Produtos do tipo Pizza têm preço definido por sabor/tamanho/unidade.</summary>
public class Product : Entity
{
    public Guid CategoryId { get; set; }
    public Category? Category { get; set; }
    public string Name { get; set; } = "";
    public string? Description { get; set; }
    public string? ImageUrl { get; set; }
    public ProductType Type { get; set; } = ProductType.Simple;
    public int DisplayOrder { get; set; }
    public bool IsActive { get; set; } = true;
    /// <summary>
    /// Pizza oferece escolha de borda (uma por pizza). Ligado por padrão: deixar de oferecer é uma decisão
    /// explícita do estabelecimento no cadastro do produto.
    /// </summary>
    public bool OffersCrust { get; set; } = true;

    public List<UnitProduct> Units { get; set; } = [];
    public List<PizzaFlavor> Flavors { get; set; } = [];
    public List<ProductAddon> Addons { get; set; } = [];
}

/// <summary>Comercialização do produto em uma unidade: preço local, disponibilidade e visibilidade.</summary>
public class UnitProduct
{
    public Guid StoreUnitId { get; set; }
    public Guid ProductId { get; set; }
    /// <summary>Preço local para produtos simples. Para pizzas é ignorado (preço vem dos sabores).</summary>
    public decimal? Price { get; set; }
    public bool IsAvailable { get; set; } = true;
    public bool IsVisible { get; set; } = true;
}

public class PizzaSize : Entity
{
    public string Name { get; set; } = "";
    public string? Description { get; set; }
    public int Slices { get; set; }
    public int? DiameterCm { get; set; }
    public int MaxFlavors { get; set; } = 1;
    public int DisplayOrder { get; set; }
    public bool IsActive { get; set; } = true;
}

public class PizzaFlavor : Entity
{
    /// <summary>Produto do tipo Pizza ao qual o sabor pertence (ex.: "Pizza Salgada").</summary>
    public Guid ProductId { get; set; }
    public Product? Product { get; set; }
    public string Name { get; set; } = "";
    public string? Description { get; set; }
    /// <summary>Ingredientes separados por vírgula (sem controle de estoque no MVP).</summary>
    public string? Ingredients { get; set; }
    public int DisplayOrder { get; set; }
    public bool IsActive { get; set; } = true;

    public List<UnitFlavorPrice> Prices { get; set; } = [];
}

/// <summary>Preço e disponibilidade de um sabor para um tamanho em uma unidade.</summary>
public class UnitFlavorPrice : Entity
{
    public Guid StoreUnitId { get; set; }
    public Guid PizzaFlavorId { get; set; }
    public Guid PizzaSizeId { get; set; }
    public decimal Price { get; set; }
    public bool IsAvailable { get; set; } = true;
}

public class Addon : Entity
{
    public string Name { get; set; } = "";
    public string? Description { get; set; }
    public bool IsActive { get; set; } = true;
    /// <summary>Borda recheada: vale para todas as pizzas que oferecem borda, sem vínculo por produto.</summary>
    public bool IsCrust { get; set; }

    public List<UnitAddon> Units { get; set; } = [];
    public List<ProductAddon> Products { get; set; } = [];
}

public class UnitAddon
{
    public Guid StoreUnitId { get; set; }
    public Guid AddonId { get; set; }
    public decimal Price { get; set; }
    public bool IsAvailable { get; set; } = true;
}

/// <summary>Adicionais permitidos para um produto (inclusive produtos do tipo pizza).</summary>
public class ProductAddon
{
    public Guid ProductId { get; set; }
    public Guid AddonId { get; set; }
}

public class Combo : Entity
{
    public string Name { get; set; } = "";
    public string? Description { get; set; }
    public string? ImageUrl { get; set; }
    /// <summary>Preço de referência; cada unidade pode definir preço próprio em UnitCombo.</summary>
    public decimal Price { get; set; }
    public DateTime? ValidFrom { get; set; }
    public DateTime? ValidUntil { get; set; }
    public bool IsActive { get; set; } = true;

    public List<ComboItem> Items { get; set; } = [];
    public List<UnitCombo> Units { get; set; } = [];

    public bool IsValidAt(DateTime now) =>
        IsActive && (ValidFrom is null || ValidFrom <= now) && (ValidUntil is null || ValidUntil >= now);
}

/// <summary>Componente do combo: produto fixo ou slot de pizza configurável de um tamanho definido.</summary>
public class ComboItem : Entity
{
    public Guid ComboId { get; set; }
    public ComboItemType Type { get; set; }
    public Guid? ProductId { get; set; }
    public Product? Product { get; set; }
    /// <summary>Para slot de pizza: produto pizza cujos sabores podem ser escolhidos.</summary>
    public Guid? PizzaSizeId { get; set; }
    public PizzaSize? PizzaSize { get; set; }
    public int Quantity { get; set; } = 1;
}

public class UnitCombo
{
    public Guid StoreUnitId { get; set; }
    public Guid ComboId { get; set; }
    /// <summary>Preço local; nulo usa o preço do combo.</summary>
    public decimal? Price { get; set; }
    public bool IsAvailable { get; set; } = true;
}
