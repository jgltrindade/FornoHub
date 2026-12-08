using Pizzaria.Domain.Promotions;

namespace Pizzaria.Application.Features.Cart;

public sealed record PromotionEvaluation(bool IsApplicable, decimal Discount, string? Reason)
{
    public static PromotionEvaluation Rejected(string reason) => new(false, 0, reason);
}

/// <summary>Regras explícitas de promoção (sem engine genérica). Revalidadas na cotação e no checkout.</summary>
public static class PromotionEvaluator
{
    public static PromotionEvaluation Evaluate(Promotion promotion, Guid unitId, IReadOnlyList<PricedLine> lines, DateTime now)
    {
        if (!promotion.IsValidAt(now)) return PromotionEvaluation.Rejected("promoção expirada ou inativa");
        if (!promotion.AppliesToUnit(unitId)) return PromotionEvaluation.Rejected("promoção não válida para esta unidade");

        var subtotal = lines.Sum(l => l.LineTotal);
        if (promotion.MinimumOrderValue is { } min && subtotal < min)
            return PromotionEvaluation.Rejected($"pedido mínimo de R$ {min:N2} não atingido");

        var eligible = lines.Where(l => promotion.AppliesToItem(l.ProductId, l.CategoryId)).Sum(l => l.LineTotal);
        if (eligible <= 0) return PromotionEvaluation.Rejected("não há itens elegíveis no carrinho");

        return new PromotionEvaluation(true, promotion.CalculateDiscount(eligible), null);
    }
}
