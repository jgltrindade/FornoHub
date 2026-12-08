namespace Pizzaria.Domain.Common;

public abstract class Entity
{
    public Guid Id { get; set; } = Guid.NewGuid();
}

/// <summary>Violação de regra de negócio/invariante do domínio.</summary>
public class DomainException(string message) : Exception(message);

public static class Money
{
    public static decimal Round(decimal value) => Math.Round(value, 2, MidpointRounding.AwayFromZero);
}
