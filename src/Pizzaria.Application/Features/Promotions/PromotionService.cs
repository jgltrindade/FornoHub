using System.ComponentModel.DataAnnotations;
using Microsoft.EntityFrameworkCore;
using Pizzaria.Application.Common;
using Pizzaria.Domain.Common;
using Pizzaria.Domain.Promotions;

namespace Pizzaria.Application.Features.Promotions;

public sealed class SavePromotionRequest
{
    [Required, MaxLength(120)] public string Name { get; set; } = "";
    [MaxLength(500)] public string? Description { get; set; }
    [MaxLength(40), RegularExpression("^[A-Za-z0-9_-]*$")] public string? CouponCode { get; set; }
    [Required] public DiscountType DiscountType { get; set; }
    [Range(0.01, 10000)] public decimal DiscountValue { get; set; }
    [Range(0, 100000)] public decimal? MinimumOrderValue { get; set; }
    [Required] public DateTime ValidFrom { get; set; }
    [Required] public DateTime ValidUntil { get; set; }
    /// <summary>Vazio = todas as unidades.</summary>
    public List<Guid> UnitIds { get; set; } = [];
    public List<Guid> ProductIds { get; set; } = [];
    public List<Guid> CategoryIds { get; set; } = [];
}

public sealed class PromotionFilter : PageRequest
{
    public bool? IsActive { get; set; }
    [MaxLength(80)] public string? Search { get; set; }
}

public sealed record PromotionDto(
    Guid Id, string Name, string? Description, string? CouponCode, DiscountType DiscountType, decimal DiscountValue,
    decimal? MinimumOrderValue, DateTime ValidFrom, DateTime ValidUntil, bool IsActive,
    IReadOnlyList<Guid> UnitIds, IReadOnlyList<Guid> ProductIds, IReadOnlyList<Guid> CategoryIds);

public sealed class PromotionService(IAppDbContext db, ICurrentUser currentUser, TimeProvider clock)
{
    public async Task<PagedResult<PromotionDto>> ListAsync(PromotionFilter f, CancellationToken ct)
    {
        var query = db.Promotions.AsNoTracking().AsQueryable();
        if (f.IsActive is { } active) query = query.Where(p => p.IsActive == active);
        if (!string.IsNullOrWhiteSpace(f.Search))
            query = query.Where(p => p.Name.Contains(f.Search.Trim()) || (p.CouponCode != null && p.CouponCode.Contains(f.Search.Trim().ToUpper())));
        return await query.OrderByDescending(p => p.ValidUntil)
            .Select(p => new PromotionDto(p.Id, p.Name, p.Description, p.CouponCode, p.DiscountType, p.DiscountValue, p.MinimumOrderValue,
                p.ValidFrom, p.ValidUntil, p.IsActive,
                p.Units.Select(u => u.StoreUnitId).ToList(), p.Products.Select(x => x.ProductId).ToList(), p.Categories.Select(x => x.CategoryId).ToList()))
            .ToPagedAsync(f, ct);
    }

    public async Task<PromotionDto> GetAsync(Guid id, CancellationToken ct)
    {
        var p = await Load(id).AsNoTracking().FirstOrDefaultAsync(ct) ?? throw new NotFoundException("Promoção não encontrada.");
        return ToDto(p);
    }

    public async Task<PromotionDto> SaveAsync(Guid? id, SavePromotionRequest r, CancellationToken ct)
    {
        currentUser.EnsureRole(UserRole.OwnerAdmin);
        if (r.ValidFrom >= r.ValidUntil) throw new BusinessRuleException("A data final deve ser posterior à inicial.");
        if (r.DiscountType == DiscountType.Percentage && r.DiscountValue > 100)
            throw new BusinessRuleException("Percentual de desconto não pode exceder 100%.");

        var code = Promotion.NormalizeCode(r.CouponCode);
        if (code is not null && await db.Promotions.AnyAsync(p => p.CouponCode == code && p.Id != id, ct))
            throw new ConflictException("Já existe uma promoção com este cupom.");
        await EnsureIdsExistAsync(r, ct);

        Promotion promo;
        if (id is null)
        {
            promo = new Promotion { CreatedAt = clock.GetUtcNow().UtcDateTime };
            db.Promotions.Add(promo);
        }
        else
        {
            promo = await Load(id.Value).FirstOrDefaultAsync(ct) ?? throw new NotFoundException("Promoção não encontrada.");
            db.PromotionUnits.RemoveRange(promo.Units);
            db.PromotionProducts.RemoveRange(promo.Products);
            db.PromotionCategories.RemoveRange(promo.Categories);
            promo.Units.Clear();
            promo.Products.Clear();
            promo.Categories.Clear();
        }

        promo.Name = r.Name.Trim();
        promo.Description = r.Description?.Trim();
        promo.CouponCode = code;
        promo.DiscountType = r.DiscountType;
        promo.DiscountValue = Money.Round(r.DiscountValue);
        promo.MinimumOrderValue = r.MinimumOrderValue is null ? null : Money.Round(r.MinimumOrderValue.Value);
        promo.ValidFrom = DateTime.SpecifyKind(r.ValidFrom.ToUniversalTime(), DateTimeKind.Utc);
        promo.ValidUntil = DateTime.SpecifyKind(r.ValidUntil.ToUniversalTime(), DateTimeKind.Utc);

        foreach (var u in r.UnitIds.Distinct()) db.PromotionUnits.Add(new PromotionUnit { PromotionId = promo.Id, StoreUnitId = u });
        foreach (var p in r.ProductIds.Distinct()) db.PromotionProducts.Add(new PromotionProduct { PromotionId = promo.Id, ProductId = p });
        foreach (var c in r.CategoryIds.Distinct()) db.PromotionCategories.Add(new PromotionCategory { PromotionId = promo.Id, CategoryId = c });

        await db.SaveChangesAsync(ct);
        return await GetAsync(promo.Id, ct);
    }

    public async Task SetActiveAsync(Guid id, bool isActive, CancellationToken ct)
    {
        currentUser.EnsureRole(UserRole.OwnerAdmin);
        var promo = await db.Promotions.FindAsync([id], ct) ?? throw new NotFoundException("Promoção não encontrada.");
        promo.IsActive = isActive;
        await db.SaveChangesAsync(ct);
    }

    private IQueryable<Promotion> Load(Guid id) =>
        db.Promotions.Include(p => p.Units).Include(p => p.Products).Include(p => p.Categories).Where(p => p.Id == id);

    private async Task EnsureIdsExistAsync(SavePromotionRequest r, CancellationToken ct)
    {
        var units = r.UnitIds.Distinct().ToList();
        var products = r.ProductIds.Distinct().ToList();
        var categories = r.CategoryIds.Distinct().ToList();
        if (await db.StoreUnits.CountAsync(u => units.Contains(u.Id), ct) != units.Count ||
            await db.Products.CountAsync(p => products.Contains(p.Id), ct) != products.Count ||
            await db.Categories.CountAsync(c => categories.Contains(c.Id), ct) != categories.Count)
            throw new BusinessRuleException("Escopo da promoção contém itens inválidos.");
    }

    private static PromotionDto ToDto(Promotion p) => new(
        p.Id, p.Name, p.Description, p.CouponCode, p.DiscountType, p.DiscountValue, p.MinimumOrderValue, p.ValidFrom, p.ValidUntil, p.IsActive,
        p.Units.Select(u => u.StoreUnitId).ToList(), p.Products.Select(x => x.ProductId).ToList(), p.Categories.Select(x => x.CategoryId).ToList());
}
