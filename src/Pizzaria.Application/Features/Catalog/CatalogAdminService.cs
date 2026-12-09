using Microsoft.EntityFrameworkCore;
using Pizzaria.Application.Common;
using Pizzaria.Domain.Catalog;
using Pizzaria.Domain.Common;

namespace Pizzaria.Application.Features.Catalog;

/// <summary>
/// Catálogo central (categorias, produtos, tamanhos, sabores, adicionais): cadastro pelo OwnerAdmin.
/// Configuração local (preço/disponibilidade por unidade): OwnerAdmin ou gerente da unidade.
/// Itens com histórico comercial são inativados, nunca excluídos.
/// </summary>
public sealed class CatalogAdminService(IAppDbContext db, UnitAccessService access, ICurrentUser currentUser)
{
    // ---------- Categorias ----------

    public async Task<IReadOnlyList<CategoryDto>> ListCategoriesAsync(CancellationToken ct) =>
        await db.Categories.AsNoTracking().OrderBy(c => c.DisplayOrder).ThenBy(c => c.Name)
            .Select(c => new CategoryDto(c.Id, c.Name, c.Description, c.DisplayOrder, c.IsActive,
                db.Products.Count(p => p.CategoryId == c.Id)))
            .ToListAsync(ct);

    public async Task<CategoryDto> CreateCategoryAsync(SaveCategoryRequest r, CancellationToken ct)
    {
        EnsureOwner();
        var category = new Category { Name = r.Name.Trim(), Description = r.Description?.Trim(), DisplayOrder = r.DisplayOrder };
        db.Categories.Add(category);
        await db.SaveChangesAsync(ct);
        return new CategoryDto(category.Id, category.Name, category.Description, category.DisplayOrder, category.IsActive, 0);
    }

    public async Task UpdateCategoryAsync(Guid id, SaveCategoryRequest r, CancellationToken ct)
    {
        EnsureOwner();
        var category = await db.Categories.FindAsync([id], ct) ?? throw new NotFoundException("Categoria não encontrada.");
        category.Name = r.Name.Trim();
        category.Description = r.Description?.Trim();
        category.DisplayOrder = r.DisplayOrder;
        await db.SaveChangesAsync(ct);
    }

    public async Task SetCategoryActiveAsync(Guid id, bool isActive, CancellationToken ct)
    {
        EnsureOwner();
        var category = await db.Categories.FindAsync([id], ct) ?? throw new NotFoundException("Categoria não encontrada.");
        category.IsActive = isActive;
        await db.SaveChangesAsync(ct);
    }

    // ---------- Produtos ----------

    public async Task<PagedResult<ProductListItemDto>> ListProductsAsync(ProductFilter f, CancellationToken ct)
    {
        var query = db.Products.AsNoTracking().AsQueryable();
        if (f.CategoryId is { } cat) query = query.Where(p => p.CategoryId == cat);
        if (f.Type is { } type) query = query.Where(p => p.Type == type);
        if (f.IsActive is { } active) query = query.Where(p => p.IsActive == active);
        if (!string.IsNullOrWhiteSpace(f.Search)) query = query.Where(p => p.Name.Contains(f.Search.Trim()));

        return await query.OrderBy(p => p.Category!.DisplayOrder).ThenBy(p => p.DisplayOrder).ThenBy(p => p.Name)
            .Select(p => new ProductListItemDto(p.Id, p.Name, p.CategoryId, p.Category!.Name, p.Type, p.IsActive, p.DisplayOrder,
                p.ImageUrl, p.Units.Count))
            .ToPagedAsync(f, ct);
    }

    public async Task<ProductDetailDto> GetProductAsync(Guid id, CancellationToken ct)
    {
        var p = await db.Products.AsNoTracking().FirstOrDefaultAsync(x => x.Id == id, ct)
                ?? throw new NotFoundException("Produto não encontrado.");
        var units = await (from up in db.UnitProducts
                           where up.ProductId == id
                           join u in db.StoreUnits on up.StoreUnitId equals u.Id
                           orderby u.Name
                           select new UnitProductDto(u.Id, u.Name, up.Price, up.IsAvailable, up.IsVisible)).ToListAsync(ct);
        var addonIds = await db.ProductAddons.Where(pa => pa.ProductId == id).Select(pa => pa.AddonId).ToListAsync(ct);
        return new ProductDetailDto(p.Id, p.Name, p.Description, p.ImageUrl, p.CategoryId, p.Type, p.IsActive, p.DisplayOrder, units, addonIds, p.OffersCrust);
    }

    public async Task<ProductDetailDto> CreateProductAsync(SaveProductRequest r, CancellationToken ct)
    {
        EnsureOwner();
        await EnsureCategoryAsync(r.CategoryId, ct);
        var product = new Product();
        ApplyProduct(product, r);
        db.Products.Add(product);
        await db.SaveChangesAsync(ct);
        return await GetProductAsync(product.Id, ct);
    }

    public async Task<ProductDetailDto> UpdateProductAsync(Guid id, SaveProductRequest r, CancellationToken ct)
    {
        EnsureOwner();
        var product = await db.Products.FindAsync([id], ct) ?? throw new NotFoundException("Produto não encontrado.");
        await EnsureCategoryAsync(r.CategoryId, ct);
        if (product.Type != r.Type && await db.OrderItems.AnyAsync(i => i.ProductId == id, ct))
            throw new BusinessRuleException("Não é possível alterar o tipo de um produto que já foi vendido.");
        ApplyProduct(product, r);
        await db.SaveChangesAsync(ct);
        return await GetProductAsync(id, ct);
    }

    public async Task SetProductActiveAsync(Guid id, bool isActive, CancellationToken ct)
    {
        EnsureOwner();
        var product = await db.Products.FindAsync([id], ct) ?? throw new NotFoundException("Produto não encontrado.");
        product.IsActive = isActive;
        await db.SaveChangesAsync(ct);
    }

    /// <summary>Associa (ou atualiza) o produto em uma unidade com preço e disponibilidade locais.</summary>
    public async Task<ProductDetailDto> SetProductUnitAsync(Guid productId, Guid unitId, UnitProductRequest r, CancellationToken ct)
    {
        await EnsureUnitManagerAsync(unitId, ct);
        var product = await db.Products.FindAsync([productId], ct) ?? throw new NotFoundException("Produto não encontrado.");
        await EnsureUnitExistsAsync(unitId, ct);
        if (product.Type == ProductType.Simple && r.Price is null)
            throw new BusinessRuleException("Informe o preço do produto nesta unidade.");

        var link = await db.UnitProducts.FirstOrDefaultAsync(x => x.ProductId == productId && x.StoreUnitId == unitId, ct);
        if (link is null)
        {
            link = new UnitProduct { ProductId = productId, StoreUnitId = unitId };
            db.UnitProducts.Add(link);
        }
        link.Price = product.Type == ProductType.Simple ? Money.Round(r.Price!.Value) : null;
        link.IsAvailable = r.IsAvailable;
        link.IsVisible = r.IsVisible;
        await db.SaveChangesAsync(ct);
        return await GetProductAsync(productId, ct);
    }

    public async Task RemoveProductUnitAsync(Guid productId, Guid unitId, CancellationToken ct)
    {
        await EnsureUnitManagerAsync(unitId, ct);
        var link = await db.UnitProducts.FirstOrDefaultAsync(x => x.ProductId == productId && x.StoreUnitId == unitId, ct)
                   ?? throw new NotFoundException("Produto não está associado a esta unidade.");
        db.UnitProducts.Remove(link);
        await db.SaveChangesAsync(ct);
    }

    public async Task SetProductAddonsAsync(Guid productId, ProductAddonsRequest r, CancellationToken ct)
    {
        EnsureOwner();
        if (!await db.Products.AnyAsync(p => p.Id == productId, ct)) throw new NotFoundException("Produto não encontrado.");
        var ids = r.AddonIds.Distinct().ToList();
        if (await db.Addons.CountAsync(a => ids.Contains(a.Id), ct) != ids.Count)
            throw new BusinessRuleException("Adicional inválido.");
        var current = await db.ProductAddons.Where(pa => pa.ProductId == productId).ToListAsync(ct);
        db.ProductAddons.RemoveRange(current.Where(c => !ids.Contains(c.AddonId)));
        db.ProductAddons.AddRange(ids.Where(id => current.All(c => c.AddonId != id))
            .Select(id => new ProductAddon { ProductId = productId, AddonId = id }));
        await db.SaveChangesAsync(ct);
    }

    // ---------- Tamanhos ----------

    public async Task<IReadOnlyList<SizeDto>> ListSizesAsync(CancellationToken ct) =>
        await db.PizzaSizes.AsNoTracking().OrderBy(s => s.DisplayOrder).ThenBy(s => s.Name)
            .Select(s => new SizeDto(s.Id, s.Name, s.Description, s.Slices, s.DiameterCm, s.MaxFlavors, s.DisplayOrder, s.IsActive))
            .ToListAsync(ct);

    public async Task<SizeDto> SaveSizeAsync(Guid? id, SaveSizeRequest r, CancellationToken ct)
    {
        EnsureOwner();
        var size = id is null ? new PizzaSize() : await db.PizzaSizes.FindAsync([id.Value], ct) ?? throw new NotFoundException("Tamanho não encontrado.");
        size.Name = r.Name.Trim();
        size.Description = r.Description?.Trim();
        size.Slices = r.Slices;
        size.DiameterCm = r.DiameterCm;
        size.MaxFlavors = r.MaxFlavors;
        size.DisplayOrder = r.DisplayOrder;
        if (id is null) db.PizzaSizes.Add(size);
        await db.SaveChangesAsync(ct);
        return new SizeDto(size.Id, size.Name, size.Description, size.Slices, size.DiameterCm, size.MaxFlavors, size.DisplayOrder, size.IsActive);
    }

    public async Task SetSizeActiveAsync(Guid id, bool isActive, CancellationToken ct)
    {
        EnsureOwner();
        var size = await db.PizzaSizes.FindAsync([id], ct) ?? throw new NotFoundException("Tamanho não encontrado.");
        size.IsActive = isActive;
        await db.SaveChangesAsync(ct);
    }

    // ---------- Sabores ----------

    public async Task<IReadOnlyList<FlavorDto>> ListFlavorsAsync(Guid? productId, CancellationToken ct)
    {
        var query = db.PizzaFlavors.AsNoTracking().AsQueryable();
        if (productId is { } pid) query = query.Where(f => f.ProductId == pid);
        return await query.OrderBy(f => f.Product!.Name).ThenBy(f => f.DisplayOrder).ThenBy(f => f.Name)
            .Select(f => new FlavorDto(f.Id, f.ProductId, f.Product!.Name, f.Name, f.Description, f.Ingredients, f.DisplayOrder, f.IsActive))
            .ToListAsync(ct);
    }

    public async Task<FlavorDto> SaveFlavorAsync(Guid? id, SaveFlavorRequest r, CancellationToken ct)
    {
        EnsureOwner();
        var product = await db.Products.FirstOrDefaultAsync(p => p.Id == r.ProductId && p.Type == ProductType.Pizza, ct)
                      ?? throw new BusinessRuleException("Sabores devem pertencer a um produto do tipo pizza.");
        var flavor = id is null ? new PizzaFlavor() : await db.PizzaFlavors.FindAsync([id.Value], ct) ?? throw new NotFoundException("Sabor não encontrado.");
        flavor.ProductId = product.Id;
        flavor.Name = r.Name.Trim();
        flavor.Description = r.Description?.Trim();
        flavor.Ingredients = r.Ingredients?.Trim();
        flavor.DisplayOrder = r.DisplayOrder;
        if (id is null) db.PizzaFlavors.Add(flavor);
        await db.SaveChangesAsync(ct);
        return new FlavorDto(flavor.Id, flavor.ProductId, product.Name, flavor.Name, flavor.Description, flavor.Ingredients, flavor.DisplayOrder, flavor.IsActive);
    }

    public async Task SetFlavorActiveAsync(Guid id, bool isActive, CancellationToken ct)
    {
        EnsureOwner();
        var flavor = await db.PizzaFlavors.FindAsync([id], ct) ?? throw new NotFoundException("Sabor não encontrado.");
        flavor.IsActive = isActive;
        await db.SaveChangesAsync(ct);
    }

    /// <summary>Preços do sabor por tamanho, nas unidades que o usuário pode administrar.</summary>
    public async Task<IReadOnlyList<FlavorPriceDto>> GetFlavorPricesAsync(Guid flavorId, CancellationToken ct)
    {
        var units = await access.GetAccessibleUnitIdsAsync(ct);
        var query = db.UnitFlavorPrices.AsNoTracking().Where(p => p.PizzaFlavorId == flavorId);
        if (units is not null) query = query.Where(p => units.Contains(p.StoreUnitId));
        return await query.Select(p => new FlavorPriceDto(p.StoreUnitId, p.PizzaSizeId, p.Price, p.IsAvailable)).ToListAsync(ct);
    }

    public async Task<IReadOnlyList<FlavorPriceDto>> SetFlavorPricesAsync(Guid flavorId, FlavorPricesRequest r, CancellationToken ct)
    {
        currentUser.EnsureRole(UserRole.OwnerAdmin, UserRole.UnitManager);
        if (!await db.PizzaFlavors.AnyAsync(f => f.Id == flavorId, ct)) throw new NotFoundException("Sabor não encontrado.");
        foreach (var unitId in r.Prices.Select(p => p.StoreUnitId).Distinct()) await access.EnsureCanAccessUnitAsync(unitId, ct);

        var sizeIds = r.Prices.Select(p => p.PizzaSizeId).Distinct().ToList();
        if (await db.PizzaSizes.CountAsync(s => sizeIds.Contains(s.Id), ct) != sizeIds.Count)
            throw new BusinessRuleException("Tamanho inválido.");

        var existing = await db.UnitFlavorPrices.Where(p => p.PizzaFlavorId == flavorId).ToListAsync(ct);
        foreach (var item in r.Prices)
        {
            var row = existing.FirstOrDefault(e => e.StoreUnitId == item.StoreUnitId && e.PizzaSizeId == item.PizzaSizeId);
            if (item.Price is null)
            {
                if (row is not null) db.UnitFlavorPrices.Remove(row);
                continue;
            }
            if (row is null)
            {
                row = new UnitFlavorPrice { PizzaFlavorId = flavorId, StoreUnitId = item.StoreUnitId, PizzaSizeId = item.PizzaSizeId };
                db.UnitFlavorPrices.Add(row);
                existing.Add(row);
            }
            row.Price = Money.Round(item.Price.Value);
            row.IsAvailable = item.IsAvailable;
        }
        await db.SaveChangesAsync(ct);
        return await GetFlavorPricesAsync(flavorId, ct);
    }

    // ---------- Adicionais ----------

    public async Task<IReadOnlyList<AddonDto>> ListAddonsAsync(CancellationToken ct)
    {
        var addons = await db.Addons.AsNoTracking().OrderBy(a => a.Name).ToListAsync(ct);
        var unitRows = await (from ua in db.UnitAddons
                              join u in db.StoreUnits on ua.StoreUnitId equals u.Id
                              select new { ua.AddonId, Dto = new UnitAddonDto(u.Id, u.Name, ua.Price, ua.IsAvailable) }).ToListAsync(ct);
        var productRows = await db.ProductAddons.AsNoTracking().ToListAsync(ct);
        return addons.Select(a => new AddonDto(a.Id, a.Name, a.Description, a.IsActive,
            unitRows.Where(r => r.AddonId == a.Id).Select(r => r.Dto).OrderBy(d => d.StoreUnitName).ToList(),
            productRows.Where(p => p.AddonId == a.Id).Select(p => p.ProductId).ToList(), a.IsCrust)).ToList();
    }

    public async Task<Guid> SaveAddonAsync(Guid? id, SaveAddonRequest r, CancellationToken ct)
    {
        EnsureOwner();
        var addon = id is null ? new Addon() : await db.Addons.FindAsync([id.Value], ct) ?? throw new NotFoundException("Adicional não encontrado.");
        addon.Name = r.Name.Trim();
        addon.Description = r.Description?.Trim();
        addon.IsCrust = r.IsCrust;
        if (id is null) db.Addons.Add(addon);
        await db.SaveChangesAsync(ct);
        return addon.Id;
    }

    public async Task SetAddonActiveAsync(Guid id, bool isActive, CancellationToken ct)
    {
        EnsureOwner();
        var addon = await db.Addons.FindAsync([id], ct) ?? throw new NotFoundException("Adicional não encontrado.");
        addon.IsActive = isActive;
        await db.SaveChangesAsync(ct);
    }

    public async Task SetAddonUnitAsync(Guid addonId, Guid unitId, UnitAddonRequest r, CancellationToken ct)
    {
        await EnsureUnitManagerAsync(unitId, ct);
        if (!await db.Addons.AnyAsync(a => a.Id == addonId, ct)) throw new NotFoundException("Adicional não encontrado.");
        await EnsureUnitExistsAsync(unitId, ct);
        var link = await db.UnitAddons.FirstOrDefaultAsync(x => x.AddonId == addonId && x.StoreUnitId == unitId, ct);
        if (link is null)
        {
            link = new UnitAddon { AddonId = addonId, StoreUnitId = unitId };
            db.UnitAddons.Add(link);
        }
        link.Price = Money.Round(r.Price);
        link.IsAvailable = r.IsAvailable;
        await db.SaveChangesAsync(ct);
    }

    public async Task RemoveAddonUnitAsync(Guid addonId, Guid unitId, CancellationToken ct)
    {
        await EnsureUnitManagerAsync(unitId, ct);
        var link = await db.UnitAddons.FirstOrDefaultAsync(x => x.AddonId == addonId && x.StoreUnitId == unitId, ct)
                   ?? throw new NotFoundException("Adicional não está associado a esta unidade.");
        db.UnitAddons.Remove(link);
        await db.SaveChangesAsync(ct);
    }

    // ---------- Auxiliares ----------

    private void EnsureOwner() => currentUser.EnsureRole(UserRole.OwnerAdmin);

    private async Task EnsureUnitManagerAsync(Guid unitId, CancellationToken ct)
    {
        currentUser.EnsureRole(UserRole.OwnerAdmin, UserRole.UnitManager);
        await access.EnsureCanAccessUnitAsync(unitId, ct);
    }

    private async Task EnsureUnitExistsAsync(Guid unitId, CancellationToken ct)
    {
        if (!await db.StoreUnits.AnyAsync(u => u.Id == unitId, ct)) throw new NotFoundException("Unidade não encontrada.");
    }

    private async Task EnsureCategoryAsync(Guid categoryId, CancellationToken ct)
    {
        if (!await db.Categories.AnyAsync(c => c.Id == categoryId, ct)) throw new BusinessRuleException("Categoria inválida.");
    }

    private static void ApplyProduct(Product product, SaveProductRequest r)
    {
        product.CategoryId = r.CategoryId;
        product.Name = r.Name.Trim();
        product.Description = r.Description?.Trim();
        product.ImageUrl = string.IsNullOrWhiteSpace(r.ImageUrl) ? null : r.ImageUrl.Trim();
        product.Type = r.Type;
        product.DisplayOrder = r.DisplayOrder;
        if (r.OffersCrust is { } offersCrust) product.OffersCrust = offersCrust;
    }
}
