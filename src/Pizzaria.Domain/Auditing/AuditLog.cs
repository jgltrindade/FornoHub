using Pizzaria.Domain.Common;

namespace Pizzaria.Domain.Auditing;

/// <summary>Trilha de auditoria para alterações sensíveis (preços, disponibilidade, promoções, permissões).</summary>
public class AuditLog : Entity
{
    public DateTime CreatedAt { get; set; }
    public Guid? UserId { get; set; }
    public string EntityType { get; set; } = "";
    public string EntityKey { get; set; } = "";
    public string Action { get; set; } = "";
    public string? Changes { get; set; }
}
