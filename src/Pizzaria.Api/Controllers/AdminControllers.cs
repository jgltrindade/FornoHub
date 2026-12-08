using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Pizzaria.Api.Security;
using Pizzaria.Application.Common;
using Pizzaria.Application.Features.Audit;
using Pizzaria.Application.Features.Catalog;
using Pizzaria.Application.Features.Combos;
using Pizzaria.Application.Features.Dashboard;
using Pizzaria.Application.Features.Promotions;
using Pizzaria.Application.Features.Units;
using Pizzaria.Application.Features.Users;

namespace Pizzaria.Api.Controllers;

/// <summary>Administração de unidades (identidade, configurações, horários e áreas de entrega).</summary>
[Route("api/v1/admin/units")]
[Authorize(Policy = Policies.Staff)]
public sealed class AdminUnitsController(UnitAdminService units) : ApiControllerBase
{
    [HttpGet]
    public Task<IReadOnlyList<UnitAdminDto>> List(CancellationToken ct) => units.ListAsync(ct);

    [HttpGet("{id:guid}")]
    public Task<UnitAdminDto> Get(Guid id, CancellationToken ct) => units.GetAsync(id, ct);

    [HttpPost, Authorize(Policy = Policies.Admin)]
    public Task<UnitAdminDto> Create(SaveUnitRequest request, CancellationToken ct) => units.CreateAsync(request, ct);

    [HttpPut("{id:guid}"), Authorize(Policy = Policies.Admin)]
    public Task<UnitAdminDto> Update(Guid id, SaveUnitRequest request, CancellationToken ct) => units.UpdateAsync(id, request, ct);

    [HttpPatch("{id:guid}/active"), Authorize(Policy = Policies.Admin)]
    public async Task<IActionResult> SetActive(Guid id, ActiveRequest request, CancellationToken ct)
    {
        await units.SetActiveAsync(id, request.IsActive, ct);
        return NoContent();
    }

    [HttpPut("{id:guid}/settings"), Authorize(Policy = Policies.Managers)]
    public Task<UnitAdminDto> Settings(Guid id, UnitSettingsRequest request, CancellationToken ct) => units.UpdateSettingsAsync(id, request, ct);

    [HttpPut("{id:guid}/hours"), Authorize(Policy = Policies.Managers)]
    public Task<UnitAdminDto> Hours(Guid id, List<StoreHoursRequest> request, CancellationToken ct) => units.ReplaceHoursAsync(id, request, ct);

    [HttpPost("{id:guid}/delivery-areas"), Authorize(Policy = Policies.Managers)]
    public Task<DeliveryAreaDto> CreateArea(Guid id, SaveDeliveryAreaRequest request, CancellationToken ct) => units.CreateAreaAsync(id, request, ct);

    [HttpPut("{id:guid}/delivery-areas/{areaId:guid}"), Authorize(Policy = Policies.Managers)]
    public Task<DeliveryAreaDto> UpdateArea(Guid id, Guid areaId, SaveDeliveryAreaRequest request, CancellationToken ct) =>
        units.UpdateAreaAsync(id, areaId, request, ct);

    [HttpDelete("{id:guid}/delivery-areas/{areaId:guid}"), Authorize(Policy = Policies.Managers)]
    public async Task<IActionResult> DeleteArea(Guid id, Guid areaId, CancellationToken ct)
    {
        await units.DeleteAreaAsync(id, areaId, ct);
        return NoContent();
    }
}

[Route("api/v1/categories")]
[Authorize(Policy = Policies.Managers)]
public sealed class CategoriesController(CatalogAdminService catalog) : ApiControllerBase
{
    [HttpGet]
    public Task<IReadOnlyList<CategoryDto>> List(CancellationToken ct) => catalog.ListCategoriesAsync(ct);

    [HttpPost, Authorize(Policy = Policies.Admin)]
    public Task<CategoryDto> Create(SaveCategoryRequest request, CancellationToken ct) => catalog.CreateCategoryAsync(request, ct);

    [HttpPut("{id:guid}"), Authorize(Policy = Policies.Admin)]
    public async Task<IActionResult> Update(Guid id, SaveCategoryRequest request, CancellationToken ct)
    {
        await catalog.UpdateCategoryAsync(id, request, ct);
        return NoContent();
    }

    [HttpPatch("{id:guid}/active"), Authorize(Policy = Policies.Admin)]
    public async Task<IActionResult> SetActive(Guid id, ActiveRequest request, CancellationToken ct)
    {
        await catalog.SetCategoryActiveAsync(id, request.IsActive, ct);
        return NoContent();
    }
}

[Route("api/v1/products")]
[Authorize(Policy = Policies.Managers)]
public sealed class ProductsController(CatalogAdminService catalog) : ApiControllerBase
{
    [HttpGet]
    public Task<PagedResult<ProductListItemDto>> List([FromQuery] ProductFilter filter, CancellationToken ct) => catalog.ListProductsAsync(filter, ct);

    [HttpGet("{id:guid}")]
    public Task<ProductDetailDto> Get(Guid id, CancellationToken ct) => catalog.GetProductAsync(id, ct);

    [HttpPost, Authorize(Policy = Policies.Admin)]
    public Task<ProductDetailDto> Create(SaveProductRequest request, CancellationToken ct) => catalog.CreateProductAsync(request, ct);

    [HttpPut("{id:guid}"), Authorize(Policy = Policies.Admin)]
    public Task<ProductDetailDto> Update(Guid id, SaveProductRequest request, CancellationToken ct) => catalog.UpdateProductAsync(id, request, ct);

    [HttpPatch("{id:guid}/active"), Authorize(Policy = Policies.Admin)]
    public async Task<IActionResult> SetActive(Guid id, ActiveRequest request, CancellationToken ct)
    {
        await catalog.SetProductActiveAsync(id, request.IsActive, ct);
        return NoContent();
    }

    /// <summary>Associa o produto à unidade com preço/disponibilidade local (gerente: somente suas unidades).</summary>
    [HttpPut("{id:guid}/units/{unitId:guid}")]
    public Task<ProductDetailDto> SetUnit(Guid id, Guid unitId, UnitProductRequest request, CancellationToken ct) =>
        catalog.SetProductUnitAsync(id, unitId, request, ct);

    [HttpDelete("{id:guid}/units/{unitId:guid}")]
    public async Task<IActionResult> RemoveUnit(Guid id, Guid unitId, CancellationToken ct)
    {
        await catalog.RemoveProductUnitAsync(id, unitId, ct);
        return NoContent();
    }

    [HttpPut("{id:guid}/addons"), Authorize(Policy = Policies.Admin)]
    public async Task<IActionResult> SetAddons(Guid id, ProductAddonsRequest request, CancellationToken ct)
    {
        await catalog.SetProductAddonsAsync(id, request, ct);
        return NoContent();
    }
}

[Route("api/v1/pizza-sizes")]
[Authorize(Policy = Policies.Managers)]
public sealed class PizzaSizesController(CatalogAdminService catalog) : ApiControllerBase
{
    [HttpGet]
    public Task<IReadOnlyList<SizeDto>> List(CancellationToken ct) => catalog.ListSizesAsync(ct);

    [HttpPost, Authorize(Policy = Policies.Admin)]
    public Task<SizeDto> Create(SaveSizeRequest request, CancellationToken ct) => catalog.SaveSizeAsync(null, request, ct);

    [HttpPut("{id:guid}"), Authorize(Policy = Policies.Admin)]
    public Task<SizeDto> Update(Guid id, SaveSizeRequest request, CancellationToken ct) => catalog.SaveSizeAsync(id, request, ct);

    [HttpPatch("{id:guid}/active"), Authorize(Policy = Policies.Admin)]
    public async Task<IActionResult> SetActive(Guid id, ActiveRequest request, CancellationToken ct)
    {
        await catalog.SetSizeActiveAsync(id, request.IsActive, ct);
        return NoContent();
    }
}

[Route("api/v1/pizza-flavors")]
[Authorize(Policy = Policies.Managers)]
public sealed class PizzaFlavorsController(CatalogAdminService catalog) : ApiControllerBase
{
    [HttpGet]
    public Task<IReadOnlyList<FlavorDto>> List([FromQuery] Guid? productId, CancellationToken ct) => catalog.ListFlavorsAsync(productId, ct);

    [HttpPost, Authorize(Policy = Policies.Admin)]
    public Task<FlavorDto> Create(SaveFlavorRequest request, CancellationToken ct) => catalog.SaveFlavorAsync(null, request, ct);

    [HttpPut("{id:guid}"), Authorize(Policy = Policies.Admin)]
    public Task<FlavorDto> Update(Guid id, SaveFlavorRequest request, CancellationToken ct) => catalog.SaveFlavorAsync(id, request, ct);

    [HttpPatch("{id:guid}/active"), Authorize(Policy = Policies.Admin)]
    public async Task<IActionResult> SetActive(Guid id, ActiveRequest request, CancellationToken ct)
    {
        await catalog.SetFlavorActiveAsync(id, request.IsActive, ct);
        return NoContent();
    }

    [HttpGet("{id:guid}/prices")]
    public Task<IReadOnlyList<FlavorPriceDto>> Prices(Guid id, CancellationToken ct) => catalog.GetFlavorPricesAsync(id, ct);

    /// <summary>Define preço por tamanho e unidade (preço nulo remove a combinação).</summary>
    [HttpPut("{id:guid}/prices")]
    public Task<IReadOnlyList<FlavorPriceDto>> SetPrices(Guid id, FlavorPricesRequest request, CancellationToken ct) =>
        catalog.SetFlavorPricesAsync(id, request, ct);
}

[Route("api/v1/addons")]
[Authorize(Policy = Policies.Managers)]
public sealed class AddonsController(CatalogAdminService catalog) : ApiControllerBase
{
    [HttpGet]
    public Task<IReadOnlyList<AddonDto>> List(CancellationToken ct) => catalog.ListAddonsAsync(ct);

    [HttpPost, Authorize(Policy = Policies.Admin)]
    public async Task<IdResponse> Create(SaveAddonRequest request, CancellationToken ct) => new(await catalog.SaveAddonAsync(null, request, ct));

    [HttpPut("{id:guid}"), Authorize(Policy = Policies.Admin)]
    public async Task<IdResponse> Update(Guid id, SaveAddonRequest request, CancellationToken ct) => new(await catalog.SaveAddonAsync(id, request, ct));

    [HttpPatch("{id:guid}/active"), Authorize(Policy = Policies.Admin)]
    public async Task<IActionResult> SetActive(Guid id, ActiveRequest request, CancellationToken ct)
    {
        await catalog.SetAddonActiveAsync(id, request.IsActive, ct);
        return NoContent();
    }

    [HttpPut("{id:guid}/units/{unitId:guid}")]
    public async Task<IActionResult> SetUnit(Guid id, Guid unitId, UnitAddonRequest request, CancellationToken ct)
    {
        await catalog.SetAddonUnitAsync(id, unitId, request, ct);
        return NoContent();
    }

    [HttpDelete("{id:guid}/units/{unitId:guid}")]
    public async Task<IActionResult> RemoveUnit(Guid id, Guid unitId, CancellationToken ct)
    {
        await catalog.RemoveAddonUnitAsync(id, unitId, ct);
        return NoContent();
    }
}

[Route("api/v1/combos")]
[Authorize(Policy = Policies.Managers)]
public sealed class CombosController(ComboService combos) : ApiControllerBase
{
    [HttpGet]
    public Task<IReadOnlyList<ComboDto>> List(CancellationToken ct) => combos.ListAsync(ct);

    [HttpGet("{id:guid}")]
    public Task<ComboDto> Get(Guid id, CancellationToken ct) => combos.GetAsync(id, ct);

    [HttpPost, Authorize(Policy = Policies.Admin)]
    public Task<ComboDto> Create(SaveComboRequest request, CancellationToken ct) => combos.SaveAsync(null, request, ct);

    [HttpPut("{id:guid}"), Authorize(Policy = Policies.Admin)]
    public Task<ComboDto> Update(Guid id, SaveComboRequest request, CancellationToken ct) => combos.SaveAsync(id, request, ct);

    [HttpPatch("{id:guid}/active"), Authorize(Policy = Policies.Admin)]
    public async Task<IActionResult> SetActive(Guid id, ActiveRequest request, CancellationToken ct)
    {
        await combos.SetActiveAsync(id, request.IsActive, ct);
        return NoContent();
    }

    [HttpPut("{id:guid}/units/{unitId:guid}")]
    public async Task<IActionResult> SetUnit(Guid id, Guid unitId, UnitComboRequest request, CancellationToken ct)
    {
        await combos.SetUnitAsync(id, unitId, request, ct);
        return NoContent();
    }

    [HttpDelete("{id:guid}/units/{unitId:guid}")]
    public async Task<IActionResult> RemoveUnit(Guid id, Guid unitId, CancellationToken ct)
    {
        await combos.RemoveUnitAsync(id, unitId, ct);
        return NoContent();
    }
}

[Route("api/v1/promotions")]
[Authorize(Policy = Policies.Admin)]
public sealed class PromotionsController(PromotionService promotions) : ApiControllerBase
{
    [HttpGet]
    public Task<PagedResult<PromotionDto>> List([FromQuery] PromotionFilter filter, CancellationToken ct) => promotions.ListAsync(filter, ct);

    [HttpGet("{id:guid}")]
    public Task<PromotionDto> Get(Guid id, CancellationToken ct) => promotions.GetAsync(id, ct);

    [HttpPost]
    public Task<PromotionDto> Create(SavePromotionRequest request, CancellationToken ct) => promotions.SaveAsync(null, request, ct);

    [HttpPut("{id:guid}")]
    public Task<PromotionDto> Update(Guid id, SavePromotionRequest request, CancellationToken ct) => promotions.SaveAsync(id, request, ct);

    [HttpPatch("{id:guid}/active")]
    public async Task<IActionResult> SetActive(Guid id, ActiveRequest request, CancellationToken ct)
    {
        await promotions.SetActiveAsync(id, request.IsActive, ct);
        return NoContent();
    }
}

[Route("api/v1/users")]
[Authorize(Policy = Policies.Admin)]
public sealed class UsersController(UserAdminService users) : ApiControllerBase
{
    [HttpGet]
    public Task<PagedResult<UserListItemDto>> List([FromQuery] UserFilter filter, CancellationToken ct) => users.ListAsync(filter, ct);

    [HttpPost]
    public Task<IdResponse> Create(CreateStaffRequest request, CancellationToken ct) => users.CreateStaffAsync(request, ct);

    [HttpPut("{id:guid}")]
    public async Task<IActionResult> Update(Guid id, UpdateUserRequest request, CancellationToken ct)
    {
        await users.UpdateAsync(id, request, ct);
        return NoContent();
    }
}

[Route("api/v1/dashboard")]
[Authorize(Policy = Policies.Staff)]
public sealed class DashboardController(DashboardService dashboard) : ApiControllerBase
{
    [HttpGet]
    public Task<DashboardDto> Get([FromQuery] DashboardFilter filter, CancellationToken ct) => dashboard.GetAsync(filter, ct);
}

[Route("api/v1/audit-logs")]
[Authorize(Policy = Policies.Admin)]
public sealed class AuditLogsController(AuditService audit) : ApiControllerBase
{
    [HttpGet]
    public Task<PagedResult<AuditLogDto>> List([FromQuery] AuditFilter filter, CancellationToken ct) => audit.ListAsync(filter, ct);
}
