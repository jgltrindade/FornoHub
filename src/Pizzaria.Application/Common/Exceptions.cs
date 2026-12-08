namespace Pizzaria.Application.Common;

public class NotFoundException(string message) : Exception(message);

public class ForbiddenAccessException(string message = "Você não tem permissão para acessar este recurso.") : Exception(message);

public class UnauthorizedException(string message = "Autenticação necessária.") : Exception(message);

public class ConflictException(string message) : Exception(message);

/// <summary>Regra de negócio violada; pode carregar várias mensagens (ex.: itens indisponíveis no carrinho).</summary>
public class BusinessRuleException : Exception
{
    public BusinessRuleException(string message) : base(message) => Errors = [message];

    public BusinessRuleException(string message, IReadOnlyList<string> errors) : base(message) => Errors = errors;

    public IReadOnlyList<string> Errors { get; }
}
