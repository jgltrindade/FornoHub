using Pizzaria.Domain.Common;

namespace Pizzaria.Domain.Payments;

/// <summary>
/// Tentativa/registro de pagamento. Não armazena dados de cartão: a coleta é delegada ao provedor.
/// </summary>
public class Payment : Entity
{
    public Guid OrderId { get; set; }
    public string Provider { get; set; } = "";
    public PaymentMethod Method { get; set; }
    public decimal Amount { get; set; }
    public PaymentStatus Status { get; set; }
    public string? ExternalId { get; set; }
    public string? StatusDetail { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime UpdatedAt { get; set; }

    public void UpdateStatus(PaymentStatus status, DateTime now, string? detail = null)
    {
        Status = status;
        UpdatedAt = now;
        if (detail is not null) StatusDetail = detail;
    }
}

/// <summary>Registro de notificação recebida do provedor, usado para idempotência (RF-050).</summary>
public class PaymentWebhookEvent : Entity
{
    public string Provider { get; set; } = "";
    public string ExternalEventId { get; set; } = "";
    public string? ExternalPaymentId { get; set; }
    public string EventType { get; set; } = "";
    /// <summary>Hash SHA-256 do payload recebido (o payload bruto não é armazenado).</summary>
    public string PayloadHash { get; set; } = "";
    public DateTime ReceivedAt { get; set; }
    public DateTime? ProcessedAt { get; set; }
    public string? Result { get; set; }
}
