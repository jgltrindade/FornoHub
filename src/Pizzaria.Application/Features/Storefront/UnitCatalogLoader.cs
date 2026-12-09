using Microsoft.EntityFrameworkCore;
using Pizzaria.Application.Common;
using Pizzaria.Domain.Catalog;
using Pizzaria.Domain.Common;
using Pizzaria.Domain.Units;

namespace Pizzaria.Application.Features.Storefront;

public sealed record CatalogProduct(Product Product, decimal? Price);

public sealed record CatalogCombo(Combo Combo, decimal Price);

/// <summary>
/// Visão do catálogo central filtrada para uma unidade: somente itens ativos, associados e disponíveis nela,
/// com os preços locais. É a única fonte usada tanto para exibir o cardápio quanto para precificar o carrinho.
/// </summary>
public sealed class UnitCatalog
{
    public required StoreUnit Unit { get; init; }
    public required Dictionary<Guid, Category> Categories { get; init; }
    public required Dictionary<Guid, CatalogProduct> Products { get; init; }
    public required Dictionary<Guid, PizzaSize> Sizes { get; init; }
    public required Dictionary<Guid, PizzaFlavor> Flavors { get; init; }
    public required Dictionary<(Guid FlavorId, Guid SizeId), decimal> FlavorPrices { get; init; }
    public required Dictionary<Guid, (Addon Addon, decimal Price)> Addons { get; init; }
    public required ILookup<Guid, Guid> ProductAddons { get; init; }
    public required Dictionary<Guid, CatalogCombo> Combos { get; init; }

    public IEnumerable<PizzaSize> SizesForPizza(Guid productId) =>
        Sizes.Values.Where(s => Flavors.Values.Any(f => f.ProductId == productId && FlavorPrices.ContainsKey((f.Id, s.Id))))
            .OrderBy(s => s.DisplayOrder);

    public IEnumerable<(Addon Addon, decimal Price)> AddonsFor(Guid productId) =>
        ProductAddons[productId].Where(Addons.ContainsKey).Select(id => Addons[id]).Where(a => !a.Addon.IsCrust).OrderBy(a => a.Addon.Name);

    /// <summary>Bordas da unidade para a pizza: todas as bordas ativas, salvo se o produto deixou de oferecer borda.</summary>
    public IEnumerable<(Addon Addon, decimal Price)> CrustsFor(Guid productId) =>
        Products.TryGetValue(productId, out var p) && p.Product.Type == ProductType.Pizza && p.Product.OffersCrust
            ? Addons.Values.Where(a => a.Addon.IsCrust).OrderBy(a => a.Price).ThenBy(a => a.Addon.Name)
            : [];
}

public sealed class UnitCatalogLoader(IAppDbContext db, TimeProvider clock)
{
    public async Task<UnitCatalog> LoadAsync(Guid unitId, CancellationToken ct)
    {
        var unit = await db.StoreUnits.AsNoTracking()
            .Include(u => u.Hours).Include(u => u.DeliveryAreas)
            .FirstOrDefaultAsync(u => u.Id == unitId && u.IsActive, ct)
            ?? throw new NotFoundException("Unidade não encontrada ou inativa.");

        var categories = await db.Categories.AsNoTracking().Where(c => c.IsActive).ToDictionaryAsync(c => c.Id, ct);

        var productRows = await (
            from up in db.UnitProducts
            where up.StoreUnitId == unitId && up.IsAvailable && up.IsVisible
            join p in db.Products on up.ProductId equals p.Id
            where p.IsActive
            select new { Product = p, up.Price }).AsNoTracking().ToListAsync(ct);

        var products = productRows
            .Where(r => categories.ContainsKey(r.Product.CategoryId) && (r.Product.Type == ProductType.Pizza || r.Price is not null))
            .ToDictionary(r => r.Product.Id, r => new CatalogProduct(r.Product, r.Price));

        var sizes = await db.PizzaSizes.AsNoTracking().Where(s => s.IsActive).ToDictionaryAsync(s => s.Id, ct);

        var flavorRows = await (
            from fp in db.UnitFlavorPrices
            where fp.StoreUnitId == unitId && fp.IsAvailable
            join f in db.PizzaFlavors on fp.PizzaFlavorId equals f.Id
            where f.IsActive
            select new { Flavor = f, fp.PizzaSizeId, fp.Price }).AsNoTracking().ToListAsync(ct);

        var validFlavorRows = flavorRows
            .Where(r => products.TryGetValue(r.Flavor.ProductId, out var p) && p.Product.Type == ProductType.Pizza &&
                        sizes.ContainsKey(r.PizzaSizeId))
            .ToList();
        var flavors = validFlavorRows.Select(r => r.Flavor).DistinctBy(f => f.Id).ToDictionary(f => f.Id);
        var flavorPrices = validFlavorRows.ToDictionary(r => (r.Flavor.Id, r.PizzaSizeId), r => r.Price);

        // Pizza sem nenhum sabor disponível não aparece no cardápio.
        foreach (var pizzaId in products.Values.Where(p => p.Product.Type == ProductType.Pizza).Select(p => p.Product.Id).ToList())
        {
            if (!flavors.Values.Any(f => f.ProductId == pizzaId)) products.Remove(pizzaId);
        }

        var addonRows = await (
            from ua in db.UnitAddons
            where ua.StoreUnitId == unitId && ua.IsAvailable
            join a in db.Addons on ua.AddonId equals a.Id
            where a.IsActive
            select new { Addon = a, ua.Price }).AsNoTracking().ToListAsync(ct);
        var addons = addonRows.ToDictionary(r => r.Addon.Id, r => (r.Addon, r.Price));

        var productIds = products.Keys.ToList();
        var productAddons = (await db.ProductAddons.AsNoTracking()
                .Where(pa => productIds.Contains(pa.ProductId)).ToListAsync(ct))
            .ToLookup(pa => pa.ProductId, pa => pa.AddonId);

        var now = clock.GetUtcNow().UtcDateTime;
        var comboRows = await (
            from uc in db.UnitCombos
            where uc.StoreUnitId == unitId && uc.IsAvailable
            join c in db.Combos.Include(c => c.Items) on uc.ComboId equals c.Id
            where c.IsActive
            select new { Combo = c, uc.Price }).AsNoTracking().ToListAsync(ct);

        var combos = new Dictionary<Guid, CatalogCombo>();
        foreach (var row in comboRows.Where(r => r.Combo.IsValidAt(now) && r.Combo.Items.Count > 0))
        {
            var allAvailable = row.Combo.Items.All(item => item.Type switch
            {
                ComboItemType.Product => item.ProductId is { } pid && products.TryGetValue(pid, out var p) && p.Product.Type == ProductType.Simple,
                ComboItemType.PizzaSlot => item.ProductId is { } pid && item.PizzaSizeId is { } sid && products.ContainsKey(pid) &&
                                           flavors.Values.Any(f => f.ProductId == pid && flavorPrices.ContainsKey((f.Id, sid))),
                _ => false
            });
            if (allAvailable) combos[row.Combo.Id] = new CatalogCombo(row.Combo, row.Price ?? row.Combo.Price);
        }

        return new UnitCatalog
        {
            Unit = unit,
            Categories = categories,
            Products = products,
            Sizes = sizes,
            Flavors = flavors,
            FlavorPrices = flavorPrices,
            Addons = addons,
            ProductAddons = productAddons,
            Combos = combos
        };
    }
}
