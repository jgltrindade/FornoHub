using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using Pizzaria.Application.Common;
using Pizzaria.Application.Features.Cart;
using Pizzaria.Domain.Common;
using Pizzaria.Domain.Orders;

namespace Pizzaria.Application.Features.Orders;

public sealed class OrderService(
    IAppDbContext db,
    CartPricingService pricing,
    PaymentService payments,
    OrderReader reader,
    UnitAccessService unitAccess,
    ICurrentUser currentUser,
    IOrderNotifier notifier,
    TimeProvider clock,
    ILogger<OrderService> logger)
{
    private DateTime Now => clock.GetUtcNow().UtcDateTime;

    /// <summary>Checkout: revalida tudo no backend, grava o snapshot e inicia o pagamento quando necessário.</summary>
    public async Task<OrderDetailDto> CheckoutAsync(CheckoutRequest request, CancellationToken ct)
    {
        currentUser.EnsureRole(UserRole.Customer);
        var customerId = currentUser.RequireUserId();

        if (request.ClientRequestId is { } requestId)
        {
            var existingId = await db.Orders.Where(o => o.CustomerId == customerId && o.ClientRequestId == requestId)
                .Select(o => (Guid?)o.Id).FirstOrDefaultAsync(ct);
            if (existingId is { } id) return await reader.GetAsync(id, ct);
        }

        var cart = await pricing.PriceAsync(request, ct);
        if (!cart.CanCheckout)
            throw new BusinessRuleException("Não é possível finalizar o pedido.", cart.Blockers);
        if (!cart.Unit.AcceptsPaymentMethod(request.PaymentMethod))
            throw new BusinessRuleException("Forma de pagamento não aceita por esta unidade.");

        var customer = await db.Users.AsNoTracking().FirstAsync(u => u.Id == customerId, ct);
        var order = Order.Create(
            cart.Unit.Id, cart.Unit.Name, customer.Id, customer.Name,
            string.IsNullOrWhiteSpace(request.ContactPhone) ? customer.Phone : request.ContactPhone.Trim(),
            cart.FulfillmentType, request.PaymentMethod, cart.DeliveryAddress, cart.DeliveryArea?.Name,
            request.Notes?.Trim(), cart.DeliveryFee, cart.DiscountTotal,
            cart.Promotion?.Id, cart.Promotion?.Name, cart.Promotion?.CouponCode, cart.EstimatedMinutes,
            request.ClientRequestId, Now,
            new StatusChangeActor(customer.Id, customer.Name, UserRole.Customer),
            orderId => BuildItems(orderId, cart.Lines));

        db.Orders.Add(order);
        await db.SaveChangesAsync(ct);
        logger.LogInformation("Pedido {OrderCode} criado na unidade {UnitId} com total {Total}", order.Code, order.StoreUnitId, order.Total);

        await payments.StartPaymentAsync(order, request.PaymentSimulation, ct);
        await notifier.OrderCreatedAsync(OrderSummaryDto.From(order), ct);

        return reader.ToDetail(order);
    }

    private static List<OrderItem> BuildItems(Guid orderId, IReadOnlyList<PricedLine> lines)
    {
        var items = new List<OrderItem>();
        foreach (var line in lines)
        {
            var item = new OrderItem
            {
                OrderId = orderId,
                Kind = line.Kind,
                ProductId = line.ProductId,
                ComboId = line.ComboId,
                Name = line.Name,
                Description = line.Description,
                PizzaSizeId = line.SizeId,
                PizzaSizeName = line.SizeName,
                Quantity = line.Quantity,
                UnitPrice = line.UnitPrice,
                AddonsUnitPrice = line.AddonsUnitPrice,
                CrustId = line.Crust?.Id,
                CrustName = line.Crust?.Name,
                CrustUnitPrice = line.CrustUnitPrice,
                LineTotal = line.LineTotal,
                Notes = line.Notes
            };
            item.Flavors.AddRange(line.Flavors.Select(f => new OrderItemFlavor { OrderItemId = item.Id, PizzaFlavorId = f.Id, FlavorName = f.Name, Price = f.Price }));
            item.Addons.AddRange(line.Addons.Select(a => new OrderItemAddon { OrderItemId = item.Id, AddonId = a.Id, AddonName = a.Name, UnitPrice = a.Price }));
            items.Add(item);

            // Componentes do combo: registrados com preço zero, multiplicados pela quantidade do combo (RN-015).
            foreach (var c in line.Components)
            {
                var component = new OrderItem
                {
                    OrderId = orderId,
                    ParentItemId = item.Id,
                    Kind = c.Kind,
                    ProductId = c.ProductId,
                    Name = c.Name,
                    Description = c.Description,
                    PizzaSizeId = c.SizeId,
                    PizzaSizeName = c.SizeName,
                    Quantity = c.Quantity * line.Quantity,
                    CrustId = c.Crust?.Id,
                    CrustName = c.Crust?.Name,
                    CrustUnitPrice = c.Crust?.Price ?? 0m
                };
                component.Flavors.AddRange(c.Flavors.Select(f => new OrderItemFlavor { OrderItemId = component.Id, PizzaFlavorId = f.Id, FlavorName = f.Name, Price = f.Price }));
                items.Add(component);
            }
        }
        return items;
    }

    public async Task<PagedResult<OrderSummaryDto>> ListForStaffAsync(OrderFilter filter, CancellationToken ct)
    {
        var units = await unitAccess.ResolveUnitFilterAsync(filter.UnitId, ct);
        var query = db.Orders.AsNoTracking().AsQueryable();
        if (units is not null) query = query.Where(o => units.Contains(o.StoreUnitId));
        if (filter.Statuses is { Count: > 0 } statuses) query = query.Where(o => statuses.Contains(o.Status));
        if (filter.From is { } from) query = query.Where(o => o.CreatedAt >= from);
        if (filter.To is { } to) query = query.Where(o => o.CreatedAt <= to);
        if (!string.IsNullOrWhiteSpace(filter.Code))
        {
            var code = filter.Code.Trim().TrimStart('#').ToUpperInvariant();
            query = query.Where(o => o.Code == code);
        }
        return await ProjectSummaries(query).ToPagedAsync(filter, ct);
    }

    public async Task<PagedResult<OrderSummaryDto>> ListMineAsync(PageRequest page, CancellationToken ct)
    {
        currentUser.EnsureRole(UserRole.Customer);
        var customerId = currentUser.RequireUserId();
        return await ProjectSummaries(db.Orders.AsNoTracking().Where(o => o.CustomerId == customerId)).ToPagedAsync(page, ct);
    }

    private static IQueryable<OrderSummaryDto> ProjectSummaries(IQueryable<Order> query) =>
        query.OrderByDescending(o => o.CreatedAt)
            .Select(o => new OrderSummaryDto(o.Id, o.Code, o.StoreUnitId, o.StoreUnitName, o.CustomerId, o.CustomerName,
                o.FulfillmentType, o.Status, o.PaymentMethod, o.PaymentStatus, o.Total,
                o.Items.Where(i => i.ParentItemId == null).Sum(i => i.Quantity), o.CreatedAt, o.UpdatedAt));

    public Task<OrderDetailDto> GetAsync(Guid id, CancellationToken ct) => reader.GetAsync(id, ct);

    public async Task<OrderDetailDto> ChangeStatusAsync(Guid id, ChangeStatusRequest request, CancellationToken ct)
    {
        var order = await reader.LoadAsync(id, tracking: true, ct);
        await reader.EnsureCanViewAsync(order, ct);

        var previousStatus = order.Status;
        order.ChangeStatus(request.Status, reader.CurrentActor, Now, request.Note?.Trim());
        await db.SaveChangesAsync(ct);
        logger.LogInformation("Pedido {OrderCode}: {From} -> {To}", order.Code, previousStatus, order.Status);

        await notifier.OrderStatusChangedAsync(OrderSummaryDto.From(order), ct);
        return reader.ToDetail(order);
    }

    /// <summary>Registra o recebimento de pagamento na entrega/retirada (dinheiro/cartão presencial).</summary>
    public async Task<OrderDetailDto> ConfirmOnSitePaymentAsync(Guid id, CancellationToken ct)
    {
        currentUser.EnsureRole(UserRole.OwnerAdmin, UserRole.UnitManager, UserRole.Attendant, UserRole.Courier);
        var order = await reader.LoadAsync(id, tracking: true, ct);
        await unitAccess.EnsureCanAccessUnitAsync(order.StoreUnitId, ct);
        if (!OrderReader.CanConfirmOnSite(order))
            throw new BusinessRuleException("Este pedido não possui pagamento presencial pendente.");

        var payment = order.Payments.OrderByDescending(p => p.CreatedAt).First();
        payment.UpdateStatus(PaymentStatus.Approved, Now, $"Recebido por {currentUser.Name}");
        order.ApplyPaymentStatus(PaymentStatus.Approved, Now);
        await db.SaveChangesAsync(ct);

        await notifier.PaymentStatusChangedAsync(OrderSummaryDto.From(order), ct);
        return reader.ToDetail(order);
    }
}
