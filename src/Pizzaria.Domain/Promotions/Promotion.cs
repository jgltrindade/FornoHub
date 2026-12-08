using Pizzaria.Domain.Common;

namespace Pizzaria.Domain.Promotions;

/// <summary>
/// Promoção simples (percentual ou valor fixo). Com CouponCode, só vale quando o cupom é informado;
/// sem cupom, é aplicada automaticamente. Escopos vazios significam "todas" (unidades/produtos/categorias).
/// </summary>
public class Promotion : Entity
{
    public string Name { get; set; } = "";
    public string? Description { get; set; }
    public string? CouponCode { get; set; }
    public DiscountType DiscountType { get; set; }
    public decimal DiscountValue { get; set; }
    public decimal? MinimumOrderValue { get; set; }
    public DateTime ValidFrom { get; set; }
    public DateTime ValidUntil { get; set; }
    public bool IsActive { get; set; } = true;
    public DateTime CreatedAt { get; set; }

    public List<PromotionUnit> Units { get; set; } = [];
    public List<PromotionProduct> Products { get; set; } = [];
    public List<PromotionCategory> Categories { get; set; } = [];

    public bool HasItemScope => Products.Count > 0 || Categories.Count > 0;

    public bool IsValidAt(DateTime now) => IsActive && ValidFrom <= now && ValidUntil >= now;

    public bool AppliesToUnit(Guid unitId) => Units.Count == 0 || Units.Any(u => u.StoreUnitId == unitId);

    public bool AppliesToItem(Guid? productId, Guid? categoryId)
    {
        if (!HasItemScope) return true;
        return (productId.HasValue && Products.Any(p => p.ProductId == productId)) ||
               (categoryId.HasValue && Categories.Any(c => c.CategoryId == categoryId));
    }

    /// <summary>Desconto sobre o subtotal elegível, nunca maior que ele (RN-014).</summary>
    public decimal CalculateDiscount(decimal eligibleSubtotal)
    {
        if (eligibleSubtotal <= 0) return 0;
        var discount = DiscountType == DiscountType.Percentage
            ? eligibleSubtotal * DiscountValue / 100m
            : DiscountValue;
        return Money.Round(Math.Min(discount, eligibleSubtotal));
    }

    public static string? NormalizeCode(string? code) =>
        string.IsNullOrWhiteSpace(code) ? null : code.Trim().ToUpperInvariant();
}

public class PromotionUnit
{
    public Guid PromotionId { get; set; }
    public Guid StoreUnitId { get; set; }
}

public class PromotionProduct
{
    public Guid PromotionId { get; set; }
    public Guid ProductId { get; set; }
}

public class PromotionCategory
{
    public Guid PromotionId { get; set; }
    public Guid CategoryId { get; set; }
}
