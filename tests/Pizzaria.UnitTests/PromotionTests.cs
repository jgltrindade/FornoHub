using Pizzaria.Application.Features.Cart;
using Pizzaria.Domain.Common;
using Pizzaria.Domain.Promotions;

namespace Pizzaria.UnitTests;

public class PromotionTests
{
    private static readonly DateTime Now = new(2026, 12, 9, 18, 0, 0, DateTimeKind.Utc);
    private static readonly Guid UnitA = Guid.NewGuid();
    private static readonly Guid UnitB = Guid.NewGuid();
    private static readonly Guid Drinks = Guid.NewGuid();
    private static readonly Guid Pizzas = Guid.NewGuid();

    private static Promotion Promo(DiscountType type, decimal value, decimal? min = null, DateTime? until = null) => new()
    {
        Name = "Promo", DiscountType = type, DiscountValue = value, MinimumOrderValue = min,
        ValidFrom = Now.AddDays(-1), ValidUntil = until ?? Now.AddDays(1)
    };

    private static List<PricedLine> Lines() =>
    [
        new() { Kind = OrderItemKind.Pizza, ProductId = Guid.NewGuid(), CategoryId = Pizzas, Quantity = 1, LineTotal = 50m },
        new() { Kind = OrderItemKind.Product, ProductId = Guid.NewGuid(), CategoryId = Drinks, Quantity = 2, LineTotal = 20m }
    ];

    [Fact] // Cenário 11
    public void Expired_promotion_is_rejected()
    {
        var result = PromotionEvaluator.Evaluate(Promo(DiscountType.Percentage, 10, until: Now.AddMinutes(-1)), UnitA, Lines(), Now);
        Assert.False(result.IsApplicable);
        Assert.Contains("expirada", result.Reason);
    }

    [Fact] // Cenário 11
    public void Promotion_restricted_to_another_unit_is_rejected()
    {
        var promo = Promo(DiscountType.Percentage, 10);
        promo.Units.Add(new PromotionUnit { PromotionId = promo.Id, StoreUnitId = UnitB });
        Assert.False(PromotionEvaluator.Evaluate(promo, UnitA, Lines(), Now).IsApplicable);
        Assert.True(PromotionEvaluator.Evaluate(promo, UnitB, Lines(), Now).IsApplicable);
    }

    [Fact]
    public void Minimum_order_value_is_enforced()
    {
        var result = PromotionEvaluator.Evaluate(Promo(DiscountType.Percentage, 10, min: 100), UnitA, Lines(), Now);
        Assert.False(result.IsApplicable);
    }

    [Fact]
    public void Percentage_applies_only_to_items_in_scope()
    {
        var promo = Promo(DiscountType.Percentage, 15);
        promo.Categories.Add(new PromotionCategory { PromotionId = promo.Id, CategoryId = Drinks });
        var result = PromotionEvaluator.Evaluate(promo, UnitA, Lines(), Now);
        Assert.True(result.IsApplicable);
        Assert.Equal(3m, result.Discount); // 15% de 20
    }

    [Fact]
    public void Fixed_discount_never_exceeds_eligible_subtotal()
    {
        var result = PromotionEvaluator.Evaluate(Promo(DiscountType.FixedAmount, 500), UnitA, Lines(), Now);
        Assert.Equal(70m, result.Discount);
    }

    [Fact]
    public void Inactive_promotion_is_rejected()
    {
        var promo = Promo(DiscountType.Percentage, 10);
        promo.IsActive = false;
        Assert.False(PromotionEvaluator.Evaluate(promo, UnitA, Lines(), Now).IsApplicable);
    }
}
