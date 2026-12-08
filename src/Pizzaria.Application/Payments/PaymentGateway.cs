using Pizzaria.Domain.Common;

namespace Pizzaria.Application.Payments;

/// <summary>
/// Abstração de gateway de pagamento. No MVP existe apenas o FakePaymentGateway; uma integração real
/// (ex.: Mercado Pago) deve seguir a documentação oficial vigente do provedor.
/// </summary>
public interface IPaymentGateway
{
    string ProviderName { get; }

    Task<PaymentCreationResult> CreatePaymentAsync(PaymentCreationRequest request, CancellationToken cancellationToken);

    Task<PaymentStatusResult> GetPaymentStatusAsync(string externalPaymentId, CancellationToken cancellationToken);
}

/// <param name="SimulationScenario">
/// Usado somente por gateways simulados (approved/rejected/pending). Gateways reais devem ignorá-lo.
/// </param>
public sealed record PaymentCreationRequest(
    Guid PaymentId, Guid OrderId, string OrderCode, decimal Amount, PaymentMethod Method,
    string Description, string? SimulationScenario);

public sealed record PaymentCreationResult(string ExternalPaymentId, PaymentStatus Status, string? StatusDetail, string? RedirectUrl);

public sealed record PaymentStatusResult(string ExternalPaymentId, PaymentStatus Status, string? StatusDetail);

/// <summary>Valida a autenticidade e interpreta notificações de um provedor específico.</summary>
public interface IPaymentWebhookVerifier
{
    string ProviderName { get; }

    /// <summary>Retorna null quando a notificação não é autêntica ou não pode ser interpretada.</summary>
    WebhookNotification? VerifyAndParse(IReadOnlyDictionary<string, string> headers, string body);
}

/// <summary>
/// Notificação já autenticada. Ela apenas indica qual pagamento mudou: o status efetivo é sempre
/// consultado no gateway, nunca lido do payload.
/// </summary>
public sealed record WebhookNotification(string EventId, string EventType, string ExternalPaymentId);

public sealed class PaymentOptions
{
    public const string Section = "Payments";
    public string DefaultProvider { get; set; } = "fake";
    /// <summary>Permite ao cliente escolher o cenário do gateway simulado (somente dev/homologação).</summary>
    public bool AllowSimulation { get; set; }
}
