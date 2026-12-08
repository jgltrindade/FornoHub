using System.Security.Cryptography;
using System.Text;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using Pizzaria.Application.Common;
using Pizzaria.Application.Payments;
using Pizzaria.Domain.Common;
using Pizzaria.Domain.Orders;
using Pizzaria.Domain.Payments;

namespace Pizzaria.Application.Features.Orders;

public sealed record WebhookResult(bool Accepted, bool Duplicate, string Message);

/// <summary>
/// Pagamentos: inicia tentativas no gateway, sincroniza status e processa webhooks de forma idempotente.
/// O status aprovado só é aceito quando vem do gateway (resposta ou consulta autenticada), nunca do navegador.
/// </summary>
public sealed class PaymentService(
    IAppDbContext db,
    IEnumerable<IPaymentGateway> gateways,
    IEnumerable<IPaymentWebhookVerifier> verifiers,
    IOptions<PaymentOptions> options,
    ICurrentUser currentUser,
    OrderReader reader,
    IOrderNotifier notifier,
    IServiceScopeFactory scopeFactory,
    TimeProvider clock,
    ILogger<PaymentService> logger)
{
    public const string OnSiteProvider = "on-site";
    private DateTime Now => clock.GetUtcNow().UtcDateTime;

    private IPaymentGateway DefaultGateway =>
        gateways.FirstOrDefault(g => g.ProviderName.Equals(options.Value.DefaultProvider, StringComparison.OrdinalIgnoreCase))
        ?? throw new InvalidOperationException($"Gateway '{options.Value.DefaultProvider}' não registrado.");

    public static bool CanRetry(Order order) =>
        order.Status == OrderStatus.AwaitingPayment && order.PaymentMethod == PaymentMethod.Online &&
        order.PaymentStatus is PaymentStatus.Rejected or PaymentStatus.Cancelled;

    /// <summary>Cria o registro de pagamento do pedido recém-criado (gateway para online, pendente para presencial).</summary>
    internal async Task StartPaymentAsync(Order order, string? simulation, CancellationToken ct)
    {
        if (order.PaymentMethod != PaymentMethod.Online)
        {
            // RN-017: pagamento na entrega/retirada fica pendente sem bloquear a preparação.
            order.AddPayment(new Payment
            {
                OrderId = order.Id, Provider = OnSiteProvider, Method = order.PaymentMethod, Amount = order.Total,
                Status = PaymentStatus.Pending, StatusDetail = "Pagamento na entrega/retirada", CreatedAt = Now, UpdatedAt = Now
            });
            await db.SaveChangesAsync(ct);
            return;
        }
        await CreateGatewayPaymentAsync(order, simulation, ct);
    }

    public async Task<OrderDetailDto> RetryAsync(Guid orderId, RetryPaymentRequest request, CancellationToken ct)
    {
        var order = await reader.LoadAsync(orderId, tracking: true, ct);
        currentUser.EnsureRole(UserRole.Customer);
        if (order.CustomerId != currentUser.RequireUserId()) throw new ForbiddenAccessException("Você não tem acesso a este pedido.");
        if (!CanRetry(order)) throw new BusinessRuleException("Este pedido não permite nova tentativa de pagamento.");

        await CreateGatewayPaymentAsync(order, request.PaymentSimulation, ct);
        await NotifyAsync(order, ct);
        return reader.ToDetail(order);
    }

    /// <summary>Fallback ao webhook: consulta o gateway e atualiza o pagamento pendente mais recente.</summary>
    public async Task<OrderDetailDto> SyncAsync(Guid orderId, CancellationToken ct)
    {
        var order = await reader.LoadAsync(orderId, tracking: true, ct);
        await reader.EnsureCanViewAsync(order, ct);

        var payment = order.Payments.Where(p => p.ExternalId != null && p.Provider != OnSiteProvider)
            .OrderByDescending(p => p.CreatedAt).FirstOrDefault();
        if (payment is not null && payment.Status == PaymentStatus.Pending)
        {
            var gateway = ResolveGateway(payment.Provider);
            var status = await gateway.GetPaymentStatusAsync(payment.ExternalId!, ct);
            if (await ApplyAsync(order, payment, status.Status, status.StatusDetail, ct)) await NotifyAsync(order, ct);
        }
        return reader.ToDetail(order);
    }

    /// <summary>
    /// Processa notificação do provedor: valida autenticidade, garante idempotência pelo ID do evento
    /// e consulta o status real no gateway antes de atualizar o pedido.
    /// </summary>
    public async Task<WebhookResult> ProcessWebhookAsync(
        string provider, IReadOnlyDictionary<string, string> headers, string body, CancellationToken ct)
    {
        var verifier = verifiers.FirstOrDefault(v => v.ProviderName.Equals(provider, StringComparison.OrdinalIgnoreCase))
                       ?? throw new NotFoundException("Provedor de pagamento desconhecido.");
        var notification = verifier.VerifyAndParse(headers, body)
                           ?? throw new UnauthorizedException("Notificação de pagamento inválida.");

        var providerKey = verifier.ProviderName;
        if (await db.PaymentWebhookEvents.AnyAsync(e => e.Provider == providerKey && e.ExternalEventId == notification.EventId, ct))
            return new WebhookResult(true, true, "Evento já processado.");

        var evt = new PaymentWebhookEvent
        {
            Provider = providerKey,
            ExternalEventId = notification.EventId,
            ExternalPaymentId = notification.ExternalPaymentId,
            EventType = notification.EventType,
            PayloadHash = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(body))),
            ReceivedAt = Now
        };
        db.PaymentWebhookEvents.Add(evt);

        var payment = await db.Payments.FirstOrDefaultAsync(p => p.Provider == providerKey && p.ExternalId == notification.ExternalPaymentId, ct);
        Order? changedOrder = null;
        if (payment is null)
        {
            evt.Result = "Pagamento não encontrado";
        }
        else
        {
            var status = await ResolveGateway(providerKey).GetPaymentStatusAsync(notification.ExternalPaymentId, ct);
            var order = await db.Orders.Include(o => o.StatusHistory).Include(o => o.Payments)
                .FirstAsync(o => o.Id == payment.OrderId, ct);
            if (await ApplyAsync(order, payment, status.Status, status.StatusDetail, ct, save: false)) changedOrder = order;
            evt.Result = $"Status {status.Status}";
        }
        evt.ProcessedAt = Now;

        try
        {
            await db.SaveChangesAsync(ct);
        }
        catch (DbUpdateException)
        {
            // Entrega concorrente do mesmo evento: o índice único garante que só um processamento persiste.
            if (await IsDuplicateEventAsync(providerKey, notification.EventId))
                return new WebhookResult(true, true, "Evento já processado.");
            throw;
        }

        if (changedOrder is not null) await NotifyAsync(changedOrder, ct);
        logger.LogInformation("Webhook {Provider} evento {EventId} processado: {Result}", providerKey, notification.EventId, evt.Result);
        return new WebhookResult(true, false, evt.Result ?? "");
    }

    private async Task<bool> IsDuplicateEventAsync(string provider, string eventId)
    {
        using var scope = scopeFactory.CreateScope();
        var freshDb = scope.ServiceProvider.GetRequiredService<IAppDbContext>();
        return await freshDb.PaymentWebhookEvents.AnyAsync(e => e.Provider == provider && e.ExternalEventId == eventId);
    }

    private async Task CreateGatewayPaymentAsync(Order order, string? simulation, CancellationToken ct)
    {
        var gateway = DefaultGateway;
        var payment = new Payment
        {
            OrderId = order.Id, Provider = gateway.ProviderName, Method = PaymentMethod.Online, Amount = order.Total,
            Status = PaymentStatus.Pending, CreatedAt = Now, UpdatedAt = Now
        };
        order.AddPayment(payment);
        await db.SaveChangesAsync(ct);

        try
        {
            var result = await gateway.CreatePaymentAsync(new PaymentCreationRequest(
                payment.Id, order.Id, order.Code, order.Total, PaymentMethod.Online, $"Pedido {order.Code}",
                options.Value.AllowSimulation ? simulation : null), ct);
            payment.ExternalId = result.ExternalPaymentId;
            await ApplyAsync(order, payment, result.Status, result.StatusDetail, ct);
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            logger.LogError(ex, "Falha ao criar pagamento no gateway para o pedido {OrderCode}", order.Code);
            payment.UpdateStatus(PaymentStatus.Rejected, Now, "Falha de comunicação com o provedor. Tente novamente.");
            order.ApplyPaymentStatus(PaymentStatus.Rejected, Now);
            await db.SaveChangesAsync(ct);
        }
    }

    private async Task<bool> ApplyAsync(Order order, Payment payment, PaymentStatus status, string? detail, CancellationToken ct, bool save = true)
    {
        if (payment.Status == status && order.PaymentStatus == status)
        {
            if (save) await db.SaveChangesAsync(ct);
            return false;
        }
        payment.UpdateStatus(status, Now, detail);
        order.ApplyPaymentStatus(status, Now);
        if (save) await db.SaveChangesAsync(ct);
        return true;
    }

    private async Task NotifyAsync(Order order, CancellationToken ct)
    {
        var summary = OrderSummaryDto.From(order);
        await notifier.PaymentStatusChangedAsync(summary, ct);
        await notifier.OrderStatusChangedAsync(summary, ct);
    }

    private IPaymentGateway ResolveGateway(string provider) =>
        gateways.FirstOrDefault(g => g.ProviderName.Equals(provider, StringComparison.OrdinalIgnoreCase))
        ?? throw new InvalidOperationException($"Gateway '{provider}' não registrado.");
}
