using System.Text.Json;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Options;
using Pizzaria.Api.Security;
using Pizzaria.Application.Features.Orders;
using Pizzaria.Domain.Common;
using Pizzaria.Infrastructure.Email;
using Pizzaria.Infrastructure.Payments;

namespace Pizzaria.Api.Controllers;

public sealed class ResolveFakePaymentRequest
{
    public PaymentStatus Status { get; set; } = PaymentStatus.Approved;
}

/// <summary>
/// Ferramentas exclusivas de desenvolvimento/testes: caixa de e-mails e simulação do provedor de pagamento.
/// Respondem 404 em qualquer outro ambiente.
/// </summary>
[Route("api/v1/dev")]
public sealed class DevController(IWebHostEnvironment env) : ApiControllerBase
{
    private bool Enabled => env.IsDevelopment() || env.IsEnvironment("Testing");

    [HttpGet("mailbox"), AllowAnonymous]
    public ActionResult<IReadOnlyList<DevMailMessage>> Mailbox([FromServices] DevMailbox mailbox) =>
        Enabled ? Ok(mailbox.List()) : NotFound();

    /// <summary>
    /// Simula o provedor alterando um pagamento pendente e enviando o webhook assinado correspondente.
    /// </summary>
    [HttpPost("fake-payments/{externalId}/resolve"), Authorize(Policy = Policies.Staff)]
    public async Task<ActionResult<WebhookResult>> ResolveFakePayment(
        string externalId, ResolveFakePaymentRequest request,
        [FromServices] FakePaymentGateway gateway, [FromServices] IOptions<FakeGatewayOptions> options,
        [FromServices] PaymentService payments, CancellationToken ct)
    {
        if (!Enabled) return NotFound();
        if (!gateway.Resolve(externalId, request.Status)) return NotFound();

        var body = JsonSerializer.Serialize(new { eventId = Guid.NewGuid().ToString("N"), type = "payment.updated", paymentId = externalId });
        var headers = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
        {
            [FakeWebhookVerifier.SignatureHeader] = FakeWebhookVerifier.Sign(options.Value.WebhookSecret, body)
        };
        return Ok(await payments.ProcessWebhookAsync(FakePaymentGateway.Provider, headers, body, ct));
    }
}
