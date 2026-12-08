using Microsoft.EntityFrameworkCore;
using Pizzaria.Application.Common;
using Pizzaria.Domain.Common;
using Pizzaria.Domain.Orders;

namespace Pizzaria.Application.Features.Orders;

/// <summary>Carregamento e autorização de leitura de pedidos, compartilhado por pedidos e pagamentos.</summary>
public sealed class OrderReader(IAppDbContext db, UnitAccessService unitAccess, ICurrentUser currentUser)
{
    public StatusChangeActor CurrentActor => new(currentUser.RequireUserId(), currentUser.Name ?? "Usuário", currentUser.Role);

    public async Task<Order> LoadAsync(Guid id, bool tracking, CancellationToken ct)
    {
        IQueryable<Order> query = db.Orders
            .Include(o => o.Items).ThenInclude(i => i.Flavors)
            .Include(o => o.Items).ThenInclude(i => i.Addons)
            .Include(o => o.StatusHistory)
            .Include(o => o.Payments);
        if (!tracking) query = query.AsNoTracking();
        return await query.FirstOrDefaultAsync(o => o.Id == id, ct) ?? throw new NotFoundException("Pedido não encontrado.");
    }

    /// <summary>Cliente só vê os próprios pedidos; funcionário só pedidos das unidades autorizadas.</summary>
    public async Task EnsureCanViewAsync(Order order, CancellationToken ct)
    {
        var userId = currentUser.RequireUserId();
        if (currentUser.Role == UserRole.Customer)
        {
            if (order.CustomerId != userId) throw new ForbiddenAccessException("Você não tem acesso a este pedido.");
            return;
        }
        await unitAccess.EnsureCanAccessUnitAsync(order.StoreUnitId, ct);
    }

    public async Task<OrderDetailDto> GetAsync(Guid id, CancellationToken ct)
    {
        var order = await LoadAsync(id, tracking: false, ct);
        await EnsureCanViewAsync(order, ct);
        return ToDetail(order);
    }

    public OrderDetailDto ToDetail(Order order)
    {
        var allowed = order.AllowedTransitions(CurrentActor);
        var isOwnerCustomer = currentUser.Role == UserRole.Customer && order.CustomerId == currentUser.UserId;
        var canRetry = isOwnerCustomer && PaymentService.CanRetry(order);
        var canConfirmOnSite = currentUser.Role is UserRole.OwnerAdmin or UserRole.UnitManager or UserRole.Attendant or UserRole.Courier
                               && CanConfirmOnSite(order);
        return OrderDetailDto.From(order, allowed, canRetry, canConfirmOnSite);
    }

    public static bool CanConfirmOnSite(Order order) =>
        order.PaymentMethod != PaymentMethod.Online && order.PaymentStatus == PaymentStatus.Pending &&
        order.Status != OrderStatus.Cancelled && order.Payments.Count > 0;
}
