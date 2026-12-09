using Microsoft.EntityFrameworkCore;
using Pizzaria.Application.Common;
using Pizzaria.Application.Features.Storefront;
using Pizzaria.Domain.Common;
using Pizzaria.Domain.Pricing;
using Pizzaria.Domain.Promotions;
using Pizzaria.Domain.Units;

namespace Pizzaria.Application.Features.Cart;

/// <summary>
/// Cotação do carrinho: valida itens contra o catálogo da unidade, aplica a regra de preço de pizzas,
/// promoções, taxa de entrega e pedido mínimo. Usada pela tela de carrinho e novamente no checkout.
/// Problemas de item geram erro (422); condições operacionais (fechado, fora da área etc.) viram "Blockers".
/// </summary>
public sealed class CartPricingService(
    IAppDbContext db, UnitCatalogLoader loader, IPizzaPricingPolicy pricingPolicy, ICurrentUser currentUser, TimeProvider clock)
{
    public async Task<QuoteDto> QuoteAsync(CartRequest request, CancellationToken ct) =>
        (await PriceAsync(request, ct)).ToDto();

    public async Task<PricedCart> PriceAsync(CartRequest request, CancellationToken ct)
    {
        var now = clock.GetUtcNow().UtcDateTime;
        var catalog = await loader.LoadAsync(request.StoreUnitId, ct);
        var unit = catalog.Unit;

        var errors = new List<string>();
        var lines = new List<PricedLine>();
        for (var i = 0; i < request.Items.Count; i++)
        {
            try
            {
                lines.Add(PriceItem(catalog, request.Items[i], i));
            }
            catch (DomainException ex)
            {
                errors.Add($"Item {i + 1}: {ex.Message}");
            }
        }
        if (errors.Count > 0)
            throw new BusinessRuleException("Alguns itens do carrinho não são válidos para esta unidade.", errors);

        var subtotal = Money.Round(lines.Sum(l => l.LineTotal));
        var blockers = new List<string>();

        if (!unit.IsAcceptingOrders) blockers.Add("A unidade não está aceitando pedidos no momento.");
        if (!unit.IsOpenAt(now)) blockers.Add("A unidade está fechada neste horário.");
        if (!unit.OffersFulfillment(request.FulfillmentType))
            blockers.Add(request.FulfillmentType == FulfillmentType.Delivery
                ? "Esta unidade não oferece entrega."
                : "Esta unidade não oferece retirada.");

        Address? address = null;
        DeliveryArea? area = null;
        decimal deliveryFee = 0, minimum = 0;
        if (request.FulfillmentType == FulfillmentType.Delivery)
        {
            address = await ResolveAddressAsync(request, ct);
            if (address is null)
            {
                blockers.Add("Informe o endereço de entrega.");
            }
            else
            {
                area = unit.DeliveryAreas.FirstOrDefault(a => a.Matches(address.ZipCode, address.Neighborhood));
                if (area is null)
                    blockers.Add("Não há entrega disponível para este endereço nesta unidade.");
                else
                {
                    deliveryFee = area.Fee ?? unit.DeliveryFee;
                    minimum = area.MinimumOrderValue ?? unit.MinimumOrderValue;
                }
            }
            if (minimum > 0 && subtotal < minimum)
                blockers.Add($"O pedido mínimo para entrega é R$ {minimum:N2}.");
        }

        var (promotion, discount) = await ResolvePromotionAsync(request.CouponCode, unit.Id, lines, now, ct);

        var total = Money.Round(subtotal - discount + deliveryFee);
        return new PricedCart
        {
            Unit = unit,
            FulfillmentType = request.FulfillmentType,
            DeliveryAddress = address,
            DeliveryArea = area,
            Lines = lines,
            Subtotal = subtotal,
            DiscountTotal = discount,
            DeliveryFee = Money.Round(deliveryFee),
            Total = total,
            Promotion = promotion,
            CouponCode = Promotion.NormalizeCode(request.CouponCode),
            MinimumOrderValue = minimum,
            EstimatedMinutes = unit.EstimatedPrepMinutes +
                               (request.FulfillmentType == FulfillmentType.Delivery ? unit.EstimatedDeliveryMinutes : 0),
            Blockers = blockers,
            PizzaPricingRule = pricingPolicy.Name
        };
    }

    private PricedLine PriceItem(UnitCatalog catalog, CartItemRequest item, int index)
    {
        if (item.Quantity is < 1 or > 50) throw new DomainException("Quantidade inválida.");
        return item.Kind switch
        {
            OrderItemKind.Product => PriceProduct(catalog, item, index),
            OrderItemKind.Pizza => PricePizza(catalog, item, index),
            OrderItemKind.Combo => PriceCombo(catalog, item, index),
            _ => throw new DomainException("Tipo de item inválido.")
        };
    }

    private static PricedLine PriceProduct(UnitCatalog catalog, CartItemRequest item, int index)
    {
        if (item.ProductId is not { } productId || !catalog.Products.TryGetValue(productId, out var p) ||
            p.Product.Type != ProductType.Simple || p.Price is null)
            throw new DomainException("Produto indisponível nesta unidade.");
        if (item.CrustId is not null) throw new DomainException("Somente pizzas têm borda.");

        var addons = PriceAddons(catalog, productId, item.AddonIds);
        var addonsUnit = addons.Sum(a => a.Price);
        return new PricedLine
        {
            Index = index,
            Kind = OrderItemKind.Product,
            ProductId = productId,
            CategoryId = p.Product.CategoryId,
            Name = p.Product.Name,
            Description = p.Product.Description,
            Addons = addons,
            Quantity = item.Quantity,
            UnitPrice = p.Price.Value,
            AddonsUnitPrice = addonsUnit,
            LineTotal = Money.Round((p.Price.Value + addonsUnit) * item.Quantity),
            Notes = item.Notes?.Trim()
        };
    }

    private PricedLine PricePizza(UnitCatalog catalog, CartItemRequest item, int index)
    {
        if (item.ProductId is not { } productId || !catalog.Products.TryGetValue(productId, out var p) ||
            p.Product.Type != ProductType.Pizza)
            throw new DomainException("Pizza indisponível nesta unidade.");
        if (item.PizzaSizeId is not { } sizeId || !catalog.Sizes.TryGetValue(sizeId, out var size))
            throw new DomainException("Tamanho de pizza inválido.");

        var flavors = PriceFlavors(catalog, productId, size.Id, size.Name, size.MaxFlavors, item.FlavorIds);
        var basePrice = pricingPolicy.CalculateBasePrice(flavors.Select(f => f.Price).ToList());
        var addons = PriceAddons(catalog, productId, item.AddonIds);
        var addonsUnit = addons.Sum(a => a.Price);
        var crust = PriceCrust(catalog, productId, item.CrustId);
        var crustUnit = crust?.Price ?? 0m;

        return new PricedLine
        {
            Index = index,
            Kind = OrderItemKind.Pizza,
            ProductId = productId,
            CategoryId = p.Product.CategoryId,
            Name = $"{p.Product.Name} {size.Name}",
            Description = string.Join(" / ", flavors.Select(f => f.Name)),
            SizeId = size.Id,
            SizeName = size.Name,
            Flavors = flavors,
            Addons = addons,
            Quantity = item.Quantity,
            UnitPrice = basePrice,
            AddonsUnitPrice = addonsUnit,
            Crust = crust,
            CrustUnitPrice = crustUnit,
            LineTotal = Money.Round((basePrice + addonsUnit + crustUnit) * item.Quantity),
            Notes = item.Notes?.Trim()
        };
    }

    private static PricedLine PriceCombo(UnitCatalog catalog, CartItemRequest item, int index)
    {
        if (item.ComboId is not { } comboId || !catalog.Combos.TryGetValue(comboId, out var combo))
            throw new DomainException("Combo indisponível nesta unidade.");
        if (item.AddonIds.Count > 0) throw new DomainException("Combos não aceitam adicionais.");
        if (item.CrustId is not null) throw new DomainException("Escolha a borda de cada pizza do combo.");

        var components = new List<PricedComponent>();
        foreach (var ci in combo.Combo.Items)
        {
            var product = catalog.Products[ci.ProductId!.Value].Product;
            if (ci.Type == ComboItemType.Product)
            {
                components.Add(new PricedComponent(OrderItemKind.Product, product.Id, product.Name, product.Description,
                    ci.Quantity, null, null, []));
                continue;
            }

            var size = catalog.Sizes[ci.PizzaSizeId!.Value];
            var selections = item.ComboPizzas.Where(s => s.ComboItemId == ci.Id).ToList();
            if (selections.Count != ci.Quantity)
                throw new DomainException($"Escolha os sabores de {ci.Quantity} pizza(s) {size.Name} do combo.");
            foreach (var selection in selections)
            {
                var flavors = PriceFlavors(catalog, product.Id, size.Id, size.Name, size.MaxFlavors, selection.FlavorIds);
                var crust = PriceCrust(catalog, product.Id, selection.CrustId);
                components.Add(new PricedComponent(OrderItemKind.Pizza, product.Id, $"{product.Name} {size.Name}",
                    string.Join(" / ", flavors.Select(f => f.Name)), 1, size.Id, size.Name, flavors, crust));
            }
        }
        if (item.ComboPizzas.Any(s => combo.Combo.Items.All(ci => ci.Id != s.ComboItemId)))
            throw new DomainException("Seleção de pizza não pertence ao combo.");
        var crustsUnit = components.Sum(c => c.Crust?.Price ?? 0m);

        return new PricedLine
        {
            Index = index,
            Kind = OrderItemKind.Combo,
            ComboId = comboId,
            Name = combo.Combo.Name,
            Description = combo.Combo.Description,
            Components = components,
            Quantity = item.Quantity,
            UnitPrice = combo.Price,
            CrustUnitPrice = crustsUnit,
            LineTotal = Money.Round((combo.Price + crustsUnit) * item.Quantity),
            Notes = item.Notes?.Trim()
        };
    }

    private static List<PricedFlavor> PriceFlavors(
        UnitCatalog catalog, Guid productId, Guid sizeId, string sizeName, int maxFlavors, IReadOnlyList<Guid> flavorIds)
    {
        PizzaComposition.EnsureValid(sizeName, maxFlavors, flavorIds);
        var result = new List<PricedFlavor>();
        foreach (var flavorId in flavorIds)
        {
            if (!catalog.Flavors.TryGetValue(flavorId, out var flavor) || flavor.ProductId != productId)
                throw new DomainException("Sabor indisponível nesta unidade.");
            if (!catalog.FlavorPrices.TryGetValue((flavorId, sizeId), out var price))
                throw new DomainException($"O sabor {flavor.Name} não está disponível no tamanho {sizeName}.");
            result.Add(new PricedFlavor(flavor.Id, flavor.Name, price));
        }
        return result;
    }

    private static List<PricedAddon> PriceAddons(UnitCatalog catalog, Guid productId, IReadOnlyList<Guid> addonIds)
    {
        if (addonIds.Distinct().Count() != addonIds.Count) throw new DomainException("Adicional repetido.");
        var allowed = catalog.ProductAddons[productId].ToHashSet();
        return addonIds.Select(id =>
        {
            if (!allowed.Contains(id) || !catalog.Addons.TryGetValue(id, out var addon))
                throw new DomainException("Adicional indisponível para este item nesta unidade.");
            if (addon.Addon.IsCrust)
                throw new DomainException("A borda é escolhida à parte: só uma borda por pizza.");
            return new PricedAddon(id, addon.Addon.Name, addon.Price);
        }).ToList();
    }

    /// <summary>Borda da pizza: no máximo uma, ativa na unidade e oferecida pelo produto. Nula = tradicional.</summary>
    private static PricedAddon? PriceCrust(UnitCatalog catalog, Guid productId, Guid? crustId)
    {
        if (crustId is not { } id) return null;
        var crust = catalog.CrustsFor(productId).FirstOrDefault(c => c.Addon.Id == id);
        if (crust.Addon is null)
            throw new DomainException(catalog.Products.TryGetValue(productId, out var p) && !p.Product.OffersCrust
                ? "Esta pizza não oferece escolha de borda."
                : "Borda indisponível nesta unidade.");
        return new PricedAddon(id, crust.Addon.Name, crust.Price);
    }

    private async Task<Address?> ResolveAddressAsync(CartRequest request, CancellationToken ct)
    {
        if (request.CustomerAddressId is { } addressId)
        {
            var userId = currentUser.RequireUserId();
            var saved = await db.CustomerAddresses.AsNoTracking()
                .FirstOrDefaultAsync(a => a.Id == addressId && a.UserId == userId, ct)
                ?? throw new NotFoundException("Endereço não encontrado.");
            return saved.Address;
        }
        return request.DeliveryAddress?.ToDomain();
    }

    /// <summary>
    /// Cupom informado: precisa ser válido, senão a cotação é rejeitada. Sem cupom: aplica a melhor
    /// promoção automática elegível. No MVP, no máximo uma promoção por pedido.
    /// </summary>
    private async Task<(Promotion? Promotion, decimal Discount)> ResolvePromotionAsync(
        string? couponCode, Guid unitId, IReadOnlyList<PricedLine> lines, DateTime now, CancellationToken ct)
    {
        var code = Promotion.NormalizeCode(couponCode);
        IQueryable<Promotion> query = db.Promotions.AsNoTracking()
            .Include(p => p.Units).Include(p => p.Products).Include(p => p.Categories);

        if (code is not null)
        {
            var promo = await query.FirstOrDefaultAsync(p => p.CouponCode == code, ct)
                        ?? throw new BusinessRuleException("Cupom inválido.");
            var evaluation = PromotionEvaluator.Evaluate(promo, unitId, lines, now);
            if (!evaluation.IsApplicable) throw new BusinessRuleException($"Cupom não aplicável: {evaluation.Reason}.");
            return (promo, evaluation.Discount);
        }

        var automatic = await query.Where(p => p.CouponCode == null && p.IsActive && p.ValidFrom <= now && p.ValidUntil >= now)
            .ToListAsync(ct);
        return automatic
            .Select(p => (Promotion: p, Eval: PromotionEvaluator.Evaluate(p, unitId, lines, now)))
            .Where(x => x.Eval.IsApplicable)
            .OrderByDescending(x => x.Eval.Discount)
            .Select(x => ((Promotion?)x.Promotion, x.Eval.Discount))
            .FirstOrDefault();
    }
}
