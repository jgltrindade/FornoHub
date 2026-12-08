using Pizzaria.Domain.Common;
using Pizzaria.Domain.Pricing;

namespace Pizzaria.UnitTests;

public class PizzaPricingTests
{
    private readonly HighestFlavorPricePolicy _policy = new();

    [Fact] // Cenário 10
    public void Two_flavor_pizza_uses_highest_flavor_price()
    {
        Assert.Equal(45m, _policy.CalculateBasePrice([42m, 45m]));
    }

    [Fact]
    public void Single_flavor_pizza_uses_its_own_price()
    {
        Assert.Equal(32.5m, _policy.CalculateBasePrice([32.5m]));
    }

    [Fact]
    public void Pizza_without_flavors_is_rejected()
    {
        Assert.Throws<DomainException>(() => _policy.CalculateBasePrice([]));
    }

    [Fact] // Cenário 9
    public void Flavor_count_above_size_limit_is_rejected()
    {
        var ex = Assert.Throws<DomainException>(() =>
            PizzaComposition.EnsureValid("Pequena", 1, [Guid.NewGuid(), Guid.NewGuid()]));
        Assert.Contains("no máximo 1", ex.Message);
    }

    [Fact]
    public void Flavor_count_within_limit_is_accepted()
    {
        PizzaComposition.EnsureValid("Grande", 3, [Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid()]);
    }

    [Fact]
    public void Repeated_flavor_is_rejected()
    {
        var id = Guid.NewGuid();
        Assert.Throws<DomainException>(() => PizzaComposition.EnsureValid("Média", 2, [id, id]));
    }
}
