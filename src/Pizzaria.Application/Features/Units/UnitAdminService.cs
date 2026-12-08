using System.ComponentModel.DataAnnotations;
using Microsoft.EntityFrameworkCore;
using Pizzaria.Application.Common;
using Pizzaria.Application.Features.Storefront;
using Pizzaria.Domain.Common;
using Pizzaria.Domain.Units;

namespace Pizzaria.Application.Features.Units;

public sealed class SaveUnitRequest
{
    [Required, MaxLength(100)] public string Name { get; set; } = "";
    [Required, MaxLength(20), RegularExpression("^[A-Za-z0-9_-]+$")] public string Code { get; set; } = "";
    [Required, MaxLength(30)] public string Phone { get; set; } = "";
    [Required] public AddressDto Address { get; set; } = new();
    [MaxLength(60)] public string TimeZoneId { get; set; } = "America/Sao_Paulo";
}

public sealed class UnitSettingsRequest
{
    public bool IsAcceptingOrders { get; set; }
    public bool OffersDelivery { get; set; }
    public bool OffersPickup { get; set; }
    [Range(0, 1000)] public decimal DeliveryFee { get; set; }
    [Range(0, 10000)] public decimal MinimumOrderValue { get; set; }
    [Range(1, 600)] public int EstimatedPrepMinutes { get; set; }
    [Range(0, 600)] public int EstimatedDeliveryMinutes { get; set; }
    public bool AcceptsOnlinePayment { get; set; }
    public bool AcceptsCashOnSite { get; set; }
    public bool AcceptsCardOnSite { get; set; }
}

public sealed class StoreHoursRequest
{
    [Required] public DayOfWeek DayOfWeek { get; set; }
    [Required, RegularExpression(@"^\d{2}:\d{2}$")] public string OpenTime { get; set; } = "00:00";
    [Required, RegularExpression(@"^\d{2}:\d{2}$")] public string CloseTime { get; set; } = "00:00";
    public bool IsClosed { get; set; }
}

public sealed class SaveDeliveryAreaRequest
{
    [Required, MaxLength(100)] public string Name { get; set; } = "";
    [MaxLength(100)] public string? Neighborhood { get; set; }
    [RegularExpression(@"^\d{5}-?\d{3}$")] public string? ZipCodeStart { get; set; }
    [RegularExpression(@"^\d{5}-?\d{3}$")] public string? ZipCodeEnd { get; set; }
    [Range(0, 1000)] public decimal? Fee { get; set; }
    [Range(0, 10000)] public decimal? MinimumOrderValue { get; set; }
    public bool IsActive { get; set; } = true;
}

public sealed record DeliveryAreaDto(Guid Id, string Name, string? Neighborhood, string? ZipCodeStart, string? ZipCodeEnd, decimal? Fee, decimal? MinimumOrderValue, bool IsActive);

public sealed record UnitAdminDto(
    Guid Id, string Name, string Code, string Phone, AddressDto Address, string TimeZoneId, bool IsActive,
    bool IsAcceptingOrders, bool OffersDelivery, bool OffersPickup, decimal DeliveryFee, decimal MinimumOrderValue,
    int EstimatedPrepMinutes, int EstimatedDeliveryMinutes, bool AcceptsOnlinePayment, bool AcceptsCashOnSite, bool AcceptsCardOnSite,
    bool IsOpenNow, IReadOnlyList<StoreHoursDto> Hours, IReadOnlyList<DeliveryAreaDto> DeliveryAreas);

/// <summary>
/// Administração de unidades. Criar/editar identidade e ativar/inativar: somente OwnerAdmin.
/// Configurações operacionais, horários e áreas: OwnerAdmin ou gerente da própria unidade.
/// </summary>
public sealed class UnitAdminService(IAppDbContext db, UnitAccessService access, ICurrentUser currentUser, TimeProvider clock)
{
    private DateTime Now => clock.GetUtcNow().UtcDateTime;

    public async Task<IReadOnlyList<UnitAdminDto>> ListAsync(CancellationToken ct)
    {
        var allowed = await access.GetAccessibleUnitIdsAsync(ct);
        var query = db.StoreUnits.AsNoTracking().Include(u => u.Hours).Include(u => u.DeliveryAreas).AsQueryable();
        if (allowed is not null) query = query.Where(u => allowed.Contains(u.Id));
        var units = await query.OrderBy(u => u.Name).ToListAsync(ct);
        return units.Select(ToDto).ToList();
    }

    public async Task<UnitAdminDto> GetAsync(Guid id, CancellationToken ct)
    {
        await access.EnsureCanAccessUnitAsync(id, ct);
        return ToDto(await LoadAsync(id, ct));
    }

    public async Task<UnitAdminDto> CreateAsync(SaveUnitRequest request, CancellationToken ct)
    {
        currentUser.EnsureRole(UserRole.OwnerAdmin);
        await EnsureUniqueCodeAsync(request.Code, null, ct);
        var unit = new StoreUnit { CreatedAt = Now };
        Apply(unit, request);
        // Horário padrão: todos os dias 18h–23h (ajustável).
        unit.Hours.AddRange(Enum.GetValues<DayOfWeek>().Select(d => new StoreHours
        {
            StoreUnitId = unit.Id, DayOfWeek = d, OpenTime = new TimeOnly(18, 0), CloseTime = new TimeOnly(23, 0)
        }));
        db.StoreUnits.Add(unit);
        await db.SaveChangesAsync(ct);
        return ToDto(unit);
    }

    public async Task<UnitAdminDto> UpdateAsync(Guid id, SaveUnitRequest request, CancellationToken ct)
    {
        currentUser.EnsureRole(UserRole.OwnerAdmin);
        var unit = await LoadAsync(id, ct);
        await EnsureUniqueCodeAsync(request.Code, id, ct);
        Apply(unit, request);
        await db.SaveChangesAsync(ct);
        return ToDto(unit);
    }

    public async Task SetActiveAsync(Guid id, bool isActive, CancellationToken ct)
    {
        currentUser.EnsureRole(UserRole.OwnerAdmin);
        var unit = await LoadAsync(id, ct);
        unit.IsActive = isActive;
        await db.SaveChangesAsync(ct);
    }

    public async Task<UnitAdminDto> UpdateSettingsAsync(Guid id, UnitSettingsRequest r, CancellationToken ct)
    {
        await EnsureCanManageAsync(id, ct);
        if (!r.OffersDelivery && !r.OffersPickup)
            throw new BusinessRuleException("A unidade precisa oferecer entrega ou retirada.");
        if (!r.AcceptsOnlinePayment && !r.AcceptsCashOnSite && !r.AcceptsCardOnSite)
            throw new BusinessRuleException("Habilite ao menos uma forma de pagamento.");

        var unit = await LoadAsync(id, ct);
        unit.IsAcceptingOrders = r.IsAcceptingOrders;
        unit.OffersDelivery = r.OffersDelivery;
        unit.OffersPickup = r.OffersPickup;
        unit.DeliveryFee = Money.Round(r.DeliveryFee);
        unit.MinimumOrderValue = Money.Round(r.MinimumOrderValue);
        unit.EstimatedPrepMinutes = r.EstimatedPrepMinutes;
        unit.EstimatedDeliveryMinutes = r.EstimatedDeliveryMinutes;
        unit.AcceptsOnlinePayment = r.AcceptsOnlinePayment;
        unit.AcceptsCashOnSite = r.AcceptsCashOnSite;
        unit.AcceptsCardOnSite = r.AcceptsCardOnSite;
        await db.SaveChangesAsync(ct);
        return ToDto(unit);
    }

    public async Task<UnitAdminDto> ReplaceHoursAsync(Guid id, List<StoreHoursRequest> hours, CancellationToken ct)
    {
        await EnsureCanManageAsync(id, ct);
        if (hours.GroupBy(h => h.DayOfWeek).Any(g => g.Count() > 1))
            throw new BusinessRuleException("Informe no máximo um horário por dia da semana.");

        var parsed = hours.Select(h => new StoreHours
        {
            StoreUnitId = id,
            DayOfWeek = h.DayOfWeek,
            OpenTime = ParseTime(h.OpenTime),
            CloseTime = ParseTime(h.CloseTime),
            IsClosed = h.IsClosed
        }).ToList();

        var unit = await LoadAsync(id, ct);
        db.StoreHours.RemoveRange(unit.Hours);
        unit.Hours.Clear();
        db.StoreHours.AddRange(parsed);
        await db.SaveChangesAsync(ct);
        return ToDto(await LoadAsync(id, ct));
    }

    public async Task<DeliveryAreaDto> CreateAreaAsync(Guid unitId, SaveDeliveryAreaRequest request, CancellationToken ct)
    {
        await EnsureCanManageAsync(unitId, ct);
        if (!await db.StoreUnits.AnyAsync(u => u.Id == unitId, ct)) throw new NotFoundException("Unidade não encontrada.");
        var area = new DeliveryArea { StoreUnitId = unitId };
        ApplyArea(area, request);
        db.DeliveryAreas.Add(area);
        await db.SaveChangesAsync(ct);
        return ToAreaDto(area);
    }

    public async Task<DeliveryAreaDto> UpdateAreaAsync(Guid unitId, Guid areaId, SaveDeliveryAreaRequest request, CancellationToken ct)
    {
        await EnsureCanManageAsync(unitId, ct);
        var area = await db.DeliveryAreas.FirstOrDefaultAsync(a => a.Id == areaId && a.StoreUnitId == unitId, ct)
                   ?? throw new NotFoundException("Área de entrega não encontrada.");
        ApplyArea(area, request);
        await db.SaveChangesAsync(ct);
        return ToAreaDto(area);
    }

    public async Task DeleteAreaAsync(Guid unitId, Guid areaId, CancellationToken ct)
    {
        await EnsureCanManageAsync(unitId, ct);
        var area = await db.DeliveryAreas.FirstOrDefaultAsync(a => a.Id == areaId && a.StoreUnitId == unitId, ct)
                   ?? throw new NotFoundException("Área de entrega não encontrada.");
        db.DeliveryAreas.Remove(area);
        await db.SaveChangesAsync(ct);
    }

    private async Task EnsureCanManageAsync(Guid unitId, CancellationToken ct)
    {
        currentUser.EnsureRole(UserRole.OwnerAdmin, UserRole.UnitManager);
        await access.EnsureCanAccessUnitAsync(unitId, ct);
    }

    private async Task EnsureUniqueCodeAsync(string code, Guid? ignoreId, CancellationToken ct)
    {
        var normalized = code.Trim().ToUpperInvariant();
        if (await db.StoreUnits.AnyAsync(u => u.Code == normalized && u.Id != ignoreId, ct))
            throw new ConflictException("Já existe uma unidade com este código.");
    }

    private async Task<StoreUnit> LoadAsync(Guid id, CancellationToken ct) =>
        await db.StoreUnits.Include(u => u.Hours).Include(u => u.DeliveryAreas).FirstOrDefaultAsync(u => u.Id == id, ct)
        ?? throw new NotFoundException("Unidade não encontrada.");

    private static void Apply(StoreUnit unit, SaveUnitRequest r)
    {
        unit.Name = r.Name.Trim();
        unit.Code = r.Code.Trim().ToUpperInvariant();
        unit.Phone = r.Phone.Trim();
        unit.Address = r.Address.ToDomain();
        try { TimeZoneInfo.FindSystemTimeZoneById(r.TimeZoneId); }
        catch (TimeZoneNotFoundException) { throw new BusinessRuleException("Fuso horário inválido."); }
        unit.TimeZoneId = r.TimeZoneId;
    }

    private static void ApplyArea(DeliveryArea area, SaveDeliveryAreaRequest r)
    {
        if (string.IsNullOrWhiteSpace(r.Neighborhood) && string.IsNullOrWhiteSpace(r.ZipCodeStart))
            throw new BusinessRuleException("Informe um bairro e/ou uma faixa de CEP.");
        var start = string.IsNullOrWhiteSpace(r.ZipCodeStart) ? null : Address.NormalizeZip(r.ZipCodeStart);
        var end = string.IsNullOrWhiteSpace(r.ZipCodeEnd) ? start : Address.NormalizeZip(r.ZipCodeEnd);
        if (start is not null && string.CompareOrdinal(start, end) > 0)
            throw new BusinessRuleException("O CEP final deve ser maior ou igual ao inicial.");
        area.Name = r.Name.Trim();
        area.Neighborhood = string.IsNullOrWhiteSpace(r.Neighborhood) ? null : r.Neighborhood.Trim();
        area.ZipCodeStart = start;
        area.ZipCodeEnd = end;
        area.Fee = r.Fee is null ? null : Money.Round(r.Fee.Value);
        area.MinimumOrderValue = r.MinimumOrderValue is null ? null : Money.Round(r.MinimumOrderValue.Value);
        area.IsActive = r.IsActive;
    }

    private static TimeOnly ParseTime(string value) =>
        TimeOnly.TryParseExact(value, "HH:mm", out var t) ? t : throw new BusinessRuleException($"Horário inválido: {value}.");

    private static DeliveryAreaDto ToAreaDto(DeliveryArea a) =>
        new(a.Id, a.Name, a.Neighborhood, a.ZipCodeStart, a.ZipCodeEnd, a.Fee, a.MinimumOrderValue, a.IsActive);

    private UnitAdminDto ToDto(StoreUnit u) => new(
        u.Id, u.Name, u.Code, u.Phone, AddressDto.From(u.Address), u.TimeZoneId, u.IsActive,
        u.IsAcceptingOrders, u.OffersDelivery, u.OffersPickup, u.DeliveryFee, u.MinimumOrderValue,
        u.EstimatedPrepMinutes, u.EstimatedDeliveryMinutes, u.AcceptsOnlinePayment, u.AcceptsCashOnSite, u.AcceptsCardOnSite,
        u.IsOpenAt(Now),
        u.Hours.OrderBy(h => ((int)h.DayOfWeek + 6) % 7).Select(StoreHoursDto.From).ToList(),
        u.DeliveryAreas.OrderBy(a => a.Name).Select(ToAreaDto).ToList());
}
