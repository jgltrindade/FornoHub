using Microsoft.EntityFrameworkCore;
using Pizzaria.Application.Common;
using Pizzaria.Domain.Common;
using Pizzaria.Domain.Pricing;

namespace Pizzaria.Application.Features.Storefront;

/// <summary>Consultas públicas da loja: unidades, elegibilidade de entrega e cardápio por unidade.</summary>
public sealed class StorefrontService(IAppDbContext db, UnitCatalogLoader loader, IPizzaPricingPolicy pricingPolicy, TimeProvider clock, IZipCodeLookup zipLookup)
{
    private DateTime Now => clock.GetUtcNow().UtcDateTime;

    public async Task<IReadOnlyList<UnitPublicDto>> ListUnitsAsync(FulfillmentType? fulfillment, CancellationToken ct)
    {
        var units = await db.StoreUnits.AsNoTracking().Include(u => u.Hours)
            .Where(u => u.IsActive).OrderBy(u => u.Name).ToListAsync(ct);
        return units
            .Where(u => fulfillment is null || u.OffersFulfillment(fulfillment.Value))
            .Select(u => UnitPublicDto.From(u, Now)).ToList();
    }

    public async Task<UnitPublicDto> GetUnitAsync(Guid id, CancellationToken ct)
    {
        var unit = await db.StoreUnits.AsNoTracking().Include(u => u.Hours)
            .FirstOrDefaultAsync(u => u.Id == id && u.IsActive, ct) ?? throw new NotFoundException("Unidade não encontrada.");
        return UnitPublicDto.From(unit, Now);
    }

    /// <summary>Unidades cujas áreas de entrega atendem o endereço (RF-029/RF-030).</summary>
    public Task<IReadOnlyList<EligibleUnitDto>> FindDeliveryUnitsAsync(DeliveryEligibilityRequest request, CancellationToken ct)
    {
        var address = request.Address.ToDomain();
        return EligibleUnitsAsync(address.ZipCode, address.Neighborhood, ct);
    }

    /// <summary>
    /// Consulta o CEP e já informa quem entrega nele: com o CEP encontrado e atendido, o cliente só completa
    /// número, complemento e referência. Se a consulta estiver fora do ar, a elegibilidade usa só a faixa de CEP.
    /// </summary>
    public async Task<ZipLookupDto> LookupZipAsync(ZipLookupRequest request, CancellationToken ct)
    {
        var zip = Address.NormalizeZip(request.ZipCode);
        var found = await zipLookup.FindAsync(zip, ct);
        if (found.Status == ZipLookupStatus.NotFound) return new ZipLookupDto(zip, found.Status, null, []);
        var a = found.Address;
        var units = await EligibleUnitsAsync(zip, a?.Neighborhood, ct);
        return new ZipLookupDto(zip, found.Status, a is null ? null : new ZipAddressDto(a.Street, a.Neighborhood, a.City, a.State), units);
    }

    private async Task<IReadOnlyList<EligibleUnitDto>> EligibleUnitsAsync(string? zipCode, string? neighborhood, CancellationToken ct)
    {
        var units = await db.StoreUnits.AsNoTracking().Include(u => u.Hours).Include(u => u.DeliveryAreas)
            .Where(u => u.IsActive && u.OffersDelivery).ToListAsync(ct);

        var result = new List<EligibleUnitDto>();
        foreach (var unit in units.OrderBy(u => u.Name))
        {
            var area = unit.DeliveryAreas.FirstOrDefault(a => a.Matches(zipCode, neighborhood));
            if (area is null) continue;
            result.Add(new EligibleUnitDto(
                UnitPublicDto.From(unit, Now), area.Name, area.Fee ?? unit.DeliveryFee,
                area.MinimumOrderValue ?? unit.MinimumOrderValue,
                unit.EstimatedPrepMinutes + unit.EstimatedDeliveryMinutes));
        }
        return result;
    }

    public async Task<UnitCatalogDto> GetCatalogAsync(Guid unitId, CancellationToken ct)
    {
        var catalog = await loader.LoadAsync(unitId, ct);

        var productsByCategory = catalog.Products.Values
            .OrderBy(p => p.Product.DisplayOrder).ThenBy(p => p.Product.Name)
            .Select(p => ToProductDto(catalog, p))
            .ToLookup(p => p.CategoryId);

        var categories = catalog.Categories.Values
            .OrderBy(c => c.DisplayOrder).ThenBy(c => c.Name)
            .Select(c => new CatalogCategoryDto(c.Id, c.Name, c.Description, productsByCategory[c.Id].ToList()))
            .Where(c => c.Products.Count > 0)
            .ToList();

        var combos = catalog.Combos.Values.OrderBy(c => c.Combo.Name).Select(c => new CatalogComboDto(
            c.Combo.Id, c.Combo.Name, c.Combo.Description, c.Combo.ImageUrl, c.Price,
            c.Combo.Items.Select(i => new CatalogComboItemDto(
                i.Id, i.Type, i.ProductId,
                i.ProductId is { } pid && catalog.Products.TryGetValue(pid, out var p) ? p.Product.Name : "",
                i.Quantity, i.PizzaSizeId,
                i.PizzaSizeId is { } sid && catalog.Sizes.TryGetValue(sid, out var s) ? s.Name : null,
                i.PizzaSizeId is { } sid2 && catalog.Sizes.TryGetValue(sid2, out var s2) ? s2.MaxFlavors : null)).ToList()))
            .ToList();

        return new UnitCatalogDto(UnitPublicDto.From(catalog.Unit, Now), categories, combos, pricingPolicy.Name);
    }

    private static CatalogProductDto ToProductDto(UnitCatalog catalog, CatalogProduct p)
    {
        var addons = catalog.AddonsFor(p.Product.Id)
            .Select(a => new CatalogAddonDto(a.Addon.Id, a.Addon.Name, a.Addon.Description, a.Price)).ToList();

        if (p.Product.Type == ProductType.Simple)
            return new CatalogProductDto(p.Product.Id, p.Product.CategoryId, p.Product.Name, p.Product.Description,
                p.Product.ImageUrl, p.Product.Type, p.Price, p.Price, addons, [], [], []);

        var sizes = catalog.SizesForPizza(p.Product.Id)
            .Select(s => new CatalogSizeDto(s.Id, s.Name, s.Description, s.Slices, s.DiameterCm, s.MaxFlavors)).ToList();
        var flavors = catalog.Flavors.Values.Where(f => f.ProductId == p.Product.Id)
            .OrderBy(f => f.DisplayOrder).ThenBy(f => f.Name)
            .Select(f => new CatalogFlavorDto(f.Id, f.Name, f.Description, f.Ingredients,
                sizes.Where(s => catalog.FlavorPrices.ContainsKey((f.Id, s.Id)))
                     .Select(s => new CatalogFlavorPriceDto(s.Id, catalog.FlavorPrices[(f.Id, s.Id)])).ToList()))
            .ToList();
        var startingPrice = flavors.SelectMany(f => f.Prices).Select(x => x.Price).DefaultIfEmpty().Min();
        var crusts = catalog.CrustsFor(p.Product.Id)
            .Select(a => new CatalogAddonDto(a.Addon.Id, a.Addon.Name, a.Addon.Description, a.Price)).ToList();

        return new CatalogProductDto(p.Product.Id, p.Product.CategoryId, p.Product.Name, p.Product.Description,
            p.Product.ImageUrl, p.Product.Type, null, startingPrice, addons, sizes, flavors, crusts);
    }
}
