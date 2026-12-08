using Microsoft.EntityFrameworkCore;
using Pizzaria.Application.Common;
using Pizzaria.Domain.Common;

namespace Pizzaria.Application.Features.Dashboard;

public sealed class DashboardFilter
{
    public Guid? UnitId { get; set; }
    public DateTime? From { get; set; }
    public DateTime? To { get; set; }
}

public sealed record StatusCountDto(OrderStatus Status, int Count);

public sealed record UnitSummaryDto(Guid UnitId, string UnitName, int Orders, decimal Revenue, decimal AverageTicket, int OpenOrders);

public sealed record TopItemDto(string Name, int Quantity, decimal Revenue);

public sealed record DashboardDto(
    DateTime From, DateTime To, int TotalOrders, int CancelledOrders, int OpenOrders, decimal Revenue, decimal AverageTicket,
    IReadOnlyList<StatusCountDto> ByStatus, IReadOnlyList<UnitSummaryDto> ByUnit, IReadOnlyList<TopItemDto> TopItems);

/// <summary>Indicadores consolidados (admin) ou filtrados pelas unidades autorizadas.</summary>
public sealed class DashboardService(IAppDbContext db, UnitAccessService access, TimeProvider clock)
{
    private static readonly OrderStatus[] OpenStatuses =
        [OrderStatus.AwaitingPayment, OrderStatus.Received, OrderStatus.Confirmed, OrderStatus.Preparing, OrderStatus.ReadyForPickup, OrderStatus.OutForDelivery];

    public async Task<DashboardDto> GetAsync(DashboardFilter filter, CancellationToken ct)
    {
        var units = await access.ResolveUnitFilterAsync(filter.UnitId, ct);
        var to = filter.To ?? clock.GetUtcNow().UtcDateTime;
        var from = filter.From ?? to.AddDays(-1);

        var query = db.Orders.AsNoTracking().Where(o => o.CreatedAt >= from && o.CreatedAt <= to);
        if (units is not null) query = query.Where(o => units.Contains(o.StoreUnitId));

        // Agregação de valores feita em memória: mantém compatibilidade entre provedores (SQL Server/SQLite em testes).
        var rows = await query.Select(o => new { o.Id, o.StoreUnitId, o.StoreUnitName, o.Status, o.Total }).ToListAsync(ct);
        var valid = rows.Where(r => r.Status != OrderStatus.Cancelled && r.Status != OrderStatus.AwaitingPayment).ToList();
        var revenue = valid.Sum(r => r.Total);

        var validIds = valid.Select(r => r.Id).ToList();
        var itemRows = await db.OrderItems.AsNoTracking()
            .Where(i => i.ParentItemId == null && validIds.Contains(i.OrderId))
            .Select(i => new { i.Name, i.Quantity, i.LineTotal }).ToListAsync(ct);

        var allUnits = await db.StoreUnits.AsNoTracking()
            .Where(u => units == null || units.Contains(u.Id)).OrderBy(u => u.Name)
            .Select(u => new { u.Id, u.Name }).ToListAsync(ct);

        return new DashboardDto(
            from, to, rows.Count, rows.Count(r => r.Status == OrderStatus.Cancelled), rows.Count(r => OpenStatuses.Contains(r.Status)),
            Money.Round(revenue), valid.Count == 0 ? 0 : Money.Round(revenue / valid.Count),
            rows.GroupBy(r => r.Status).Select(g => new StatusCountDto(g.Key, g.Count())).OrderBy(s => s.Status).ToList(),
            allUnits.Select(u =>
            {
                var unitValid = valid.Where(r => r.StoreUnitId == u.Id).ToList();
                var unitRevenue = unitValid.Sum(r => r.Total);
                return new UnitSummaryDto(u.Id, u.Name, unitValid.Count, Money.Round(unitRevenue),
                    unitValid.Count == 0 ? 0 : Money.Round(unitRevenue / unitValid.Count),
                    rows.Count(r => r.StoreUnitId == u.Id && OpenStatuses.Contains(r.Status)));
            }).ToList(),
            itemRows.GroupBy(i => i.Name).Select(g => new TopItemDto(g.Key, g.Sum(i => i.Quantity), Money.Round(g.Sum(i => i.LineTotal))))
                .OrderByDescending(t => t.Quantity).Take(10).ToList());
    }
}
