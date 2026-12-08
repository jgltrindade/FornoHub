using System.ComponentModel.DataAnnotations;
using Microsoft.EntityFrameworkCore;
using Pizzaria.Application.Common;
using Pizzaria.Domain.Catalog;
using Pizzaria.Domain.Common;

namespace Pizzaria.Application.Features.Combos;

public sealed class ComboItemRequest
{
    [Required] public ComboItemType Type { get; set; }
    /// <summary>Produto simples (Type=Product) ou produto pizza cujos sabores serão escolhidos (Type=PizzaSlot).</summary>
    [Required] public Guid ProductId { get; set; }
    public Guid? PizzaSizeId { get; set; }
    [Range(1, 10)] public int Quantity { get; set; } = 1;
}

public sealed class SaveComboRequest
{
    [Required, MaxLength(120)] public string Name { get; set; } = "";
    [MaxLength(500)] public string? Description { get; set; }
    [MaxLength(500), Url] public string? ImageUrl { get; set; }
    [Range(0.01, 10000)] public decimal Price { get; set; }
    public DateTime? ValidFrom { get; set; }
    public DateTime? ValidUntil { get; set; }
    [Required, MinLength(1), MaxLength(10)] public List<ComboItemRequest> Items { get; set; } = [];
}

public sealed class UnitComboRequest
{
    [Range(0.01, 10000)] public decimal? Price { get; set; }
    public bool IsAvailable { get; set; } = true;
}

public sealed record ComboItemDto(Guid Id, ComboItemType Type, Guid ProductId, string ProductName, Guid? PizzaSizeId, string? PizzaSizeName, int Quantity);

public sealed record UnitComboDto(Guid StoreUnitId, string StoreUnitName, decimal? Price, bool IsAvailable);

public sealed record ComboDto(
    Guid Id, string Name, string? Description, string? ImageUrl, decimal Price, DateTime? ValidFrom, DateTime? ValidUntil, bool IsActive,
    IReadOnlyList<ComboItemDto> Items, IReadOnlyList<UnitComboDto> Units);

/// <summary>Combos: composição definida pelo OwnerAdmin; disponibilidade/preço local por unidade (OwnerAdmin ou gerente).</summary>
public sealed class ComboService(IAppDbContext db, UnitAccessService access, ICurrentUser currentUser)
{
    public async Task<IReadOnlyList<ComboDto>> ListAsync(CancellationToken ct)
    {
        var combos = await db.Combos.AsNoTracking().Include(c => c.Items).ThenInclude(i => i.Product)
            .Include(c => c.Items).ThenInclude(i => i.PizzaSize)
            .Include(c => c.Units).OrderBy(c => c.Name).ToListAsync(ct);
        var unitNames = await db.StoreUnits.AsNoTracking().ToDictionaryAsync(u => u.Id, u => u.Name, ct);
        return combos.Select(c => ToDto(c, unitNames)).ToList();
    }

    public async Task<ComboDto> GetAsync(Guid id, CancellationToken ct) =>
        (await ListAsync(ct)).FirstOrDefault(c => c.Id == id) ?? throw new NotFoundException("Combo não encontrado.");

    public async Task<ComboDto> SaveAsync(Guid? id, SaveComboRequest r, CancellationToken ct)
    {
        currentUser.EnsureRole(UserRole.OwnerAdmin);
        if (r.ValidFrom is { } from && r.ValidUntil is { } until && from > until)
            throw new BusinessRuleException("A data final deve ser posterior à inicial.");

        var products = await db.Products.AsNoTracking().Where(p => r.Items.Select(i => i.ProductId).Contains(p.Id))
            .ToDictionaryAsync(p => p.Id, ct);
        var sizeIds = await db.PizzaSizes.AsNoTracking().Select(s => s.Id).ToListAsync(ct);
        foreach (var item in r.Items)
        {
            if (!products.TryGetValue(item.ProductId, out var p)) throw new BusinessRuleException("Produto do combo inválido.");
            if (item.Type == ComboItemType.Product && p.Type != ProductType.Simple)
                throw new BusinessRuleException("Itens fixos do combo devem ser produtos simples.");
            if (item.Type == ComboItemType.PizzaSlot && (p.Type != ProductType.Pizza || item.PizzaSizeId is null || !sizeIds.Contains(item.PizzaSizeId.Value)))
                throw new BusinessRuleException("Slot de pizza exige um produto pizza e um tamanho válido.");
        }

        Combo combo;
        if (id is null)
        {
            combo = new Combo();
            db.Combos.Add(combo);
        }
        else
        {
            combo = await db.Combos.Include(c => c.Items).FirstOrDefaultAsync(c => c.Id == id, ct)
                    ?? throw new NotFoundException("Combo não encontrado.");
            db.ComboItems.RemoveRange(combo.Items);
            combo.Items.Clear();
        }

        combo.Name = r.Name.Trim();
        combo.Description = r.Description?.Trim();
        combo.ImageUrl = string.IsNullOrWhiteSpace(r.ImageUrl) ? null : r.ImageUrl.Trim();
        combo.Price = Money.Round(r.Price);
        combo.ValidFrom = r.ValidFrom;
        combo.ValidUntil = r.ValidUntil;
        foreach (var item in r.Items)
        {
            var entity = new ComboItem
            {
                ComboId = combo.Id, Type = item.Type, ProductId = item.ProductId, Quantity = item.Quantity,
                PizzaSizeId = item.Type == ComboItemType.PizzaSlot ? item.PizzaSizeId : null
            };
            combo.Items.Add(entity);
            db.ComboItems.Add(entity);
        }
        await db.SaveChangesAsync(ct);
        return await GetAsync(combo.Id, ct);
    }

    public async Task SetActiveAsync(Guid id, bool isActive, CancellationToken ct)
    {
        currentUser.EnsureRole(UserRole.OwnerAdmin);
        var combo = await db.Combos.FindAsync([id], ct) ?? throw new NotFoundException("Combo não encontrado.");
        combo.IsActive = isActive;
        await db.SaveChangesAsync(ct);
    }

    public async Task SetUnitAsync(Guid comboId, Guid unitId, UnitComboRequest r, CancellationToken ct)
    {
        currentUser.EnsureRole(UserRole.OwnerAdmin, UserRole.UnitManager);
        await access.EnsureCanAccessUnitAsync(unitId, ct);
        if (!await db.Combos.AnyAsync(c => c.Id == comboId, ct)) throw new NotFoundException("Combo não encontrado.");
        if (!await db.StoreUnits.AnyAsync(u => u.Id == unitId, ct)) throw new NotFoundException("Unidade não encontrada.");
        var link = await db.UnitCombos.FirstOrDefaultAsync(x => x.ComboId == comboId && x.StoreUnitId == unitId, ct);
        if (link is null)
        {
            link = new UnitCombo { ComboId = comboId, StoreUnitId = unitId };
            db.UnitCombos.Add(link);
        }
        link.Price = r.Price is null ? null : Money.Round(r.Price.Value);
        link.IsAvailable = r.IsAvailable;
        await db.SaveChangesAsync(ct);
    }

    public async Task RemoveUnitAsync(Guid comboId, Guid unitId, CancellationToken ct)
    {
        currentUser.EnsureRole(UserRole.OwnerAdmin, UserRole.UnitManager);
        await access.EnsureCanAccessUnitAsync(unitId, ct);
        var link = await db.UnitCombos.FirstOrDefaultAsync(x => x.ComboId == comboId && x.StoreUnitId == unitId, ct)
                   ?? throw new NotFoundException("Combo não está associado a esta unidade.");
        db.UnitCombos.Remove(link);
        await db.SaveChangesAsync(ct);
    }

    private static ComboDto ToDto(Combo c, IReadOnlyDictionary<Guid, string> unitNames) => new(
        c.Id, c.Name, c.Description, c.ImageUrl, c.Price, c.ValidFrom, c.ValidUntil, c.IsActive,
        c.Items.Select(i => new ComboItemDto(i.Id, i.Type, i.ProductId ?? Guid.Empty, i.Product?.Name ?? "", i.PizzaSizeId, i.PizzaSize?.Name, i.Quantity)).ToList(),
        c.Units.Select(u => new UnitComboDto(u.StoreUnitId, unitNames.GetValueOrDefault(u.StoreUnitId, ""), u.Price, u.IsAvailable))
            .OrderBy(u => u.StoreUnitName).ToList());
}
