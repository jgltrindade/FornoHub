using Pizzaria.Domain.Common;

namespace Pizzaria.Domain.Pricing;

/// <summary>
/// Política de preço para pizzas com vários sabores (RN-013). Centralizada para que a pizzaria
/// possa trocar a regra (ex.: média dos sabores) registrando outra implementação.
/// </summary>
public interface IPizzaPricingPolicy
{
    string Name { get; }
    decimal CalculateBasePrice(IReadOnlyCollection<decimal> flavorPrices);
}

/// <summary>Regra adotada no MVP: cobra o maior preço entre os sabores escolhidos para o tamanho/unidade.</summary>
public sealed class HighestFlavorPricePolicy : IPizzaPricingPolicy
{
    public string Name => "Maior preço entre os sabores";

    public decimal CalculateBasePrice(IReadOnlyCollection<decimal> flavorPrices)
    {
        if (flavorPrices.Count == 0) throw new DomainException("Selecione ao menos um sabor.");
        return Money.Round(flavorPrices.Max());
    }
}

public static class PizzaComposition
{
    /// <summary>Valida a quantidade de sabores contra o limite do tamanho (RN-012).</summary>
    public static void EnsureValid(string sizeName, int maxFlavors, IReadOnlyCollection<Guid> flavorIds)
    {
        if (flavorIds.Count == 0)
            throw new DomainException("Selecione ao menos um sabor.");
        if (flavorIds.Distinct().Count() != flavorIds.Count)
            throw new DomainException("Um sabor não pode ser repetido na mesma pizza.");
        if (flavorIds.Count > maxFlavors)
            throw new DomainException($"O tamanho {sizeName} permite no máximo {maxFlavors} sabor(es).");
    }
}
