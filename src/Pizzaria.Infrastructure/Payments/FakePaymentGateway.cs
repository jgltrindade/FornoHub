using System.Collections.Concurrent;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.Extensions.Options;
using Pizzaria.Application.Payments;
using Pizzaria.Domain.Common;

namespace Pizzaria.Infrastructure.Payments;

public sealed class FakeGatewayOptions
{
    public const string Section = "Payments:Fake";
    /// <summary>Cenário usado quando o cliente não escolhe um: approved | rejected | pending.</summary>
    public string DefaultScenario { get; set; } = "approved";
    /// <summary>Segredo HMAC usado para assinar/validar webhooks simulados.</summary>
    public string WebhookSecret { get; set; } = "";
}

/// <summary>
/// Gateway simulado para desenvolvimento/homologação. Mantém o estado dos pagamentos em memória e permite
/// simular aprovação, recusa e pendência. Não coleta nem armazena dados de cartão.
/// </summary>
public sealed class FakePaymentGateway(IOptions<FakeGatewayOptions> options) : IPaymentGateway
{
    public const string Provider = "fake";
    private readonly ConcurrentDictionary<string, PaymentStatus> _payments = new();

    public string ProviderName => Provider;

    public Task<PaymentCreationResult> CreatePaymentAsync(PaymentCreationRequest request, CancellationToken cancellationToken)
    {
        var scenario = (request.SimulationScenario ?? options.Value.DefaultScenario).Trim().ToLowerInvariant();
        var status = scenario switch
        {
            "rejected" => PaymentStatus.Rejected,
            "pending" => PaymentStatus.Pending,
            _ => PaymentStatus.Approved
        };
        var externalId = $"fake_{Guid.NewGuid():N}";
        _payments[externalId] = status;
        var detail = status switch
        {
            PaymentStatus.Approved => "Pagamento aprovado (simulado)",
            PaymentStatus.Rejected => "Pagamento recusado (simulado)",
            _ => "Aguardando confirmação (simulado)"
        };
        return Task.FromResult(new PaymentCreationResult(externalId, status, detail, null));
    }

    public Task<PaymentStatusResult> GetPaymentStatusAsync(string externalPaymentId, CancellationToken cancellationToken)
    {
        if (!_payments.TryGetValue(externalPaymentId, out var status))
            throw new InvalidOperationException("Pagamento simulado desconhecido.");
        return Task.FromResult(new PaymentStatusResult(externalPaymentId, status, $"Status simulado: {status}"));
    }

    /// <summary>Simula o provedor mudando o status de um pagamento pendente (uso em desenvolvimento).</summary>
    public bool Resolve(string externalPaymentId, PaymentStatus status)
    {
        if (!_payments.ContainsKey(externalPaymentId)) return false;
        _payments[externalPaymentId] = status;
        return true;
    }
}

/// <summary>
/// Validação dos webhooks simulados: assinatura HMAC-SHA256 do corpo no cabeçalho X-Fake-Signature.
/// Uma integração real deve validar conforme a documentação oficial do provedor escolhido.
/// </summary>
public sealed class FakeWebhookVerifier(IOptions<FakeGatewayOptions> options) : IPaymentWebhookVerifier
{
    public const string SignatureHeader = "X-Fake-Signature";

    public string ProviderName => FakePaymentGateway.Provider;

    public WebhookNotification? VerifyAndParse(IReadOnlyDictionary<string, string> headers, string body)
    {
        var secret = options.Value.WebhookSecret;
        if (string.IsNullOrEmpty(secret)) return null;
        if (!headers.TryGetValue(SignatureHeader, out var signature) || string.IsNullOrWhiteSpace(signature)) return null;

        var expected = Encoding.UTF8.GetBytes(Sign(secret, body));
        var provided = Encoding.UTF8.GetBytes(signature.Trim().ToLowerInvariant());
        if (!CryptographicOperations.FixedTimeEquals(expected, provided)) return null;

        try
        {
            using var doc = JsonDocument.Parse(body);
            var root = doc.RootElement;
            var eventId = root.GetProperty("eventId").GetString();
            var paymentId = root.GetProperty("paymentId").GetString();
            var type = root.TryGetProperty("type", out var t) ? t.GetString() : "payment.updated";
            if (string.IsNullOrWhiteSpace(eventId) || string.IsNullOrWhiteSpace(paymentId)) return null;
            return new WebhookNotification(eventId, type ?? "payment.updated", paymentId);
        }
        catch (Exception ex) when (ex is JsonException or KeyNotFoundException or InvalidOperationException)
        {
            return null;
        }
    }

    public static string Sign(string secret, string body) =>
        Convert.ToHexString(HMACSHA256.HashData(Encoding.UTF8.GetBytes(secret), Encoding.UTF8.GetBytes(body))).ToLowerInvariant();
}
