using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using Pizzaria.Application.Common;
using Pizzaria.Domain.Catalog;
using Pizzaria.Domain.Common;
using Pizzaria.Domain.Promotions;
using Pizzaria.Domain.Units;
using Pizzaria.Domain.Users;

namespace Pizzaria.Infrastructure.Persistence;

/// <summary>
/// Dados iniciais. Os dados demonstrativos (duas unidades fictícias, cardápio, usuários) são criados apenas
/// quando habilitados por configuração e o banco ainda não possui unidades. Nenhum endereço/contato é real.
/// </summary>
public sealed class DbSeeder(AppDbContext db, IPasswordHasher hasher, TimeProvider clock, ILogger<DbSeeder> logger)
{
    public const string DemoPassword = "Demo@12345";

    public async Task SeedAsync(bool includeDemoData, CancellationToken ct = default)
    {
        var now = clock.GetUtcNow().UtcDateTime;
        if (!await db.BusinessSettings.AnyAsync(ct))
        {
            db.BusinessSettings.Add(new BusinessSettings
            {
                TradeName = "FornoHub Pizzaria", LegalName = "FornoHub Pizzaria (empresa fictícia)",
                Phone = "(00) 0000-0000", Email = "contato@fornohub.local", UpdatedAt = now
            });
            await db.SaveChangesAsync(ct);
        }

        if (!includeDemoData || await db.StoreUnits.AnyAsync(ct)) return;
        logger.LogInformation("Criando dados demonstrativos");

        // ---------- Unidades ----------
        var centro = new StoreUnit
        {
            Name = "Unidade Centro", Code = "CENTRO", Phone = "(00) 0000-0001", CreatedAt = now,
            Address = new Address { Street = "Rua Esteves Júnior", Number = "120", Neighborhood = "Centro", City = "Florianópolis", State = "SC", ZipCode = "88015130" },
            DeliveryFee = 6m, MinimumOrderValue = 30m, EstimatedPrepMinutes = 25, EstimatedDeliveryMinutes = 20,
            AcceptsOnlinePayment = true, AcceptsCashOnSite = true, AcceptsCardOnSite = true
        };
        // Centro: horário estendido 24h para facilitar a demonstração (abertura == fechamento).
        centro.Hours.AddRange(Enum.GetValues<DayOfWeek>().Select(d => new StoreHours
            { StoreUnitId = centro.Id, DayOfWeek = d, OpenTime = TimeOnly.MinValue, CloseTime = TimeOnly.MinValue }));
        centro.DeliveryAreas.AddRange([
            // Áreas reais do centro de Florianópolis (lojas fictícias): bairro ou faixa de CEP.
            new DeliveryArea { StoreUnitId = centro.Id, Name = "Centro (faixa de CEP)", Neighborhood = "Centro", ZipCodeStart = "88010000", ZipCodeEnd = "88015999", Fee = 5m },
            new DeliveryArea { StoreUnitId = centro.Id, Name = "José Mendes", Neighborhood = "José Mendes", Fee = 7m },
            new DeliveryArea { StoreUnitId = centro.Id, Name = "Agronômica", Neighborhood = "Agronômica", Fee = 9m, MinimumOrderValue = 40m }
        ]);

        var filial = new StoreUnit
        {
            Name = "Unidade Filial", Code = "FILIAL", Phone = "(00) 0000-0002", CreatedAt = now,
            Address = new Address { Street = "Rua Lauro Linhares", Number = "1288", Neighborhood = "Trindade", City = "Florianópolis", State = "SC", ZipCode = "88036002" },
            DeliveryFee = 8m, MinimumOrderValue = 40m, EstimatedPrepMinutes = 30, EstimatedDeliveryMinutes = 25,
            AcceptsOnlinePayment = true, AcceptsCashOnSite = true, AcceptsCardOnSite = false
        };
        filial.Hours.AddRange(Enum.GetValues<DayOfWeek>().Select(d => new StoreHours
        {
            StoreUnitId = filial.Id, DayOfWeek = d, OpenTime = new TimeOnly(11, 0), CloseTime = new TimeOnly(23, 0),
            IsClosed = d == DayOfWeek.Monday
        }));
        filial.DeliveryAreas.AddRange([
            new DeliveryArea { StoreUnitId = filial.Id, Name = "Trindade (faixa de CEP)", Neighborhood = "Trindade", ZipCodeStart = "88036000", ZipCodeEnd = "88036999", Fee = 7m },
            new DeliveryArea { StoreUnitId = filial.Id, Name = "Agronômica", Neighborhood = "Agronômica", Fee = 6m }
        ]);
        db.StoreUnits.AddRange(centro, filial);

        // ---------- Catálogo central ----------
        var catPizzas = new Category { Name = "Pizzas", DisplayOrder = 1 };
        var catBebidas = new Category { Name = "Bebidas", DisplayOrder = 2 };
        var catSobremesas = new Category { Name = "Sobremesas", DisplayOrder = 3 };
        db.Categories.AddRange(catPizzas, catBebidas, catSobremesas);

        var pequena = new PizzaSize { Name = "Pequena", Slices = 4, DiameterCm = 25, MaxFlavors = 1, DisplayOrder = 1 };
        var media = new PizzaSize { Name = "Média", Slices = 6, DiameterCm = 30, MaxFlavors = 2, DisplayOrder = 2 };
        var grande = new PizzaSize { Name = "Grande", Slices = 8, DiameterCm = 35, MaxFlavors = 3, DisplayOrder = 3 };
        db.PizzaSizes.AddRange(pequena, media, grande);

        var pizzaSalgada = new Product { Name = "Pizza Salgada", Description = "Monte sua pizza com até 3 sabores salgados.", Type = ProductType.Pizza, CategoryId = catPizzas.Id, DisplayOrder = 1 };
        var pizzaDoce = new Product { Name = "Pizza Doce", Description = "Pizzas doces para a sobremesa.", ImageUrl = "img/pizza-doce.jpg", Type = ProductType.Pizza, CategoryId = catSobremesas.Id, DisplayOrder = 1 };
        var refriLata = new Product { Name = "Refrigerante Lata 350ml", Type = ProductType.Simple, CategoryId = catBebidas.Id, DisplayOrder = 1 };
        var refri2l = new Product { Name = "Refrigerante 2L", Type = ProductType.Simple, CategoryId = catBebidas.Id, DisplayOrder = 2 };
        var suco = new Product { Name = "Suco Natural 500ml", Description = "Laranja ou limão.", Type = ProductType.Simple, CategoryId = catBebidas.Id, DisplayOrder = 3 };
        var agua = new Product { Name = "Água Mineral 500ml", Type = ProductType.Simple, CategoryId = catBebidas.Id, DisplayOrder = 4 };
        var petit = new Product { Name = "Petit Gâteau", Description = "Com sorvete de creme.", Type = ProductType.Simple, CategoryId = catSobremesas.Id, DisplayOrder = 2 };
        db.Products.AddRange(pizzaSalgada, pizzaDoce, refriLata, refri2l, suco, agua, petit);

        // Produto disponível em uma unidade e indisponível/ausente na outra; preços diferentes por unidade.
        db.UnitProducts.AddRange(
            new UnitProduct { StoreUnitId = centro.Id, ProductId = pizzaSalgada.Id },
            new UnitProduct { StoreUnitId = filial.Id, ProductId = pizzaSalgada.Id },
            new UnitProduct { StoreUnitId = centro.Id, ProductId = pizzaDoce.Id },
            new UnitProduct { StoreUnitId = filial.Id, ProductId = pizzaDoce.Id },
            new UnitProduct { StoreUnitId = centro.Id, ProductId = refriLata.Id, Price = 6.00m },
            new UnitProduct { StoreUnitId = filial.Id, ProductId = refriLata.Id, Price = 6.50m },
            new UnitProduct { StoreUnitId = centro.Id, ProductId = refri2l.Id, Price = 12.00m },
            new UnitProduct { StoreUnitId = filial.Id, ProductId = refri2l.Id, Price = 13.00m },
            new UnitProduct { StoreUnitId = centro.Id, ProductId = suco.Id, Price = 9.00m },
            new UnitProduct { StoreUnitId = centro.Id, ProductId = agua.Id, Price = 4.00m },
            new UnitProduct { StoreUnitId = filial.Id, ProductId = agua.Id, Price = 4.00m },
            new UnitProduct { StoreUnitId = centro.Id, ProductId = petit.Id, Price = 18.00m },
            new UnitProduct { StoreUnitId = filial.Id, ProductId = petit.Id, Price = 19.00m, IsAvailable = false });

        // Sabores: preço base por tamanho (pequena, média, grande); Filial +10%.
        var flavorData = new (Product Product, string Name, string Ingredients, decimal[] Prices, bool FilialAvailable)[]
        {
            (pizzaSalgada, "Mussarela", "Molho de tomate, mussarela, orégano", [32m, 42m, 52m], true),
            (pizzaSalgada, "Calabresa", "Molho de tomate, mussarela, calabresa, cebola", [34m, 45m, 56m], true),
            (pizzaSalgada, "Margherita", "Molho de tomate, mussarela, tomate, manjericão", [36m, 47m, 58m], true),
            (pizzaSalgada, "Frango com Catupiry", "Molho de tomate, frango desfiado, catupiry", [38m, 50m, 62m], true),
            (pizzaSalgada, "Portuguesa", "Presunto, ovo, cebola, ervilha, mussarela", [38m, 50m, 62m], true),
            (pizzaSalgada, "Quatro Queijos", "Mussarela, provolone, parmesão, gorgonzola", [42m, 55m, 68m], false),
            (pizzaDoce, "Chocolate", "Chocolate ao leite e granulado", [36m, 46m, 56m], true),
            (pizzaDoce, "Banana com Canela", "Banana, açúcar, canela e leite condensado", [34m, 44m, 54m], true),
            (pizzaDoce, "Chocolate Branco", "Chocolate branco derretido e raspas de chocolate branco", [38m, 48m, 58m], true),
        };
        var sizes = new[] { pequena, media, grande };
        var order = 0;
        var flavors = new Dictionary<string, PizzaFlavor>();
        foreach (var (product, name, ingredients, prices, filialAvailable) in flavorData)
        {
            var flavor = new PizzaFlavor { ProductId = product.Id, Name = name, Ingredients = ingredients, DisplayOrder = ++order };
            flavors[name] = flavor;
            db.PizzaFlavors.Add(flavor);
            for (var i = 0; i < sizes.Length; i++)
            {
                db.UnitFlavorPrices.Add(new UnitFlavorPrice { StoreUnitId = centro.Id, PizzaFlavorId = flavor.Id, PizzaSizeId = sizes[i].Id, Price = prices[i] });
                if (filialAvailable)
                    db.UnitFlavorPrices.Add(new UnitFlavorPrice { StoreUnitId = filial.Id, PizzaFlavorId = flavor.Id, PizzaSizeId = sizes[i].Id, Price = Money.Round(prices[i] * 1.10m) });
            }
        }

        // Bordas valem para todas as pizzas que oferecem borda (uma por pizza); adicionais são por produto.
        var bordaCatupiry = new Addon { Name = "Borda de Catupiry", IsCrust = true };
        var bordaCheddar = new Addon { Name = "Borda de Cheddar", IsCrust = true };
        var bordaChocolate = new Addon { Name = "Borda de Chocolate", IsCrust = true };
        var bacon = new Addon { Name = "Bacon extra" };
        db.Addons.AddRange(bordaCatupiry, bordaCheddar, bordaChocolate, bacon);
        db.UnitAddons.AddRange(
            new UnitAddon { StoreUnitId = centro.Id, AddonId = bordaCatupiry.Id, Price = 8m },
            new UnitAddon { StoreUnitId = filial.Id, AddonId = bordaCatupiry.Id, Price = 9m },
            new UnitAddon { StoreUnitId = centro.Id, AddonId = bordaCheddar.Id, Price = 8m },
            new UnitAddon { StoreUnitId = filial.Id, AddonId = bordaCheddar.Id, Price = 9m, IsAvailable = false },
            new UnitAddon { StoreUnitId = centro.Id, AddonId = bordaChocolate.Id, Price = 9m },
            new UnitAddon { StoreUnitId = filial.Id, AddonId = bordaChocolate.Id, Price = 10m },
            new UnitAddon { StoreUnitId = centro.Id, AddonId = bacon.Id, Price = 5m },
            new UnitAddon { StoreUnitId = filial.Id, AddonId = bacon.Id, Price = 5.5m });
        db.ProductAddons.AddRange(
            new ProductAddon { ProductId = pizzaSalgada.Id, AddonId = bacon.Id });

        // ---------- Combos ----------
        var comboFamilia = new Combo { Name = "Combo Família", Description = "1 pizza grande (até 3 sabores) + 1 refrigerante 2L.", Price = 79.90m };
        comboFamilia.Items.AddRange([
            new ComboItem { ComboId = comboFamilia.Id, Type = ComboItemType.PizzaSlot, ProductId = pizzaSalgada.Id, PizzaSizeId = grande.Id, Quantity = 1 },
            new ComboItem { ComboId = comboFamilia.Id, Type = ComboItemType.Product, ProductId = refri2l.Id, Quantity = 1 }
        ]);
        var comboDupla = new Combo { Name = "Combo Dupla", Description = "2 pizzas médias + 2 refrigerantes lata.", Price = 99.90m };
        comboDupla.Items.AddRange([
            new ComboItem { ComboId = comboDupla.Id, Type = ComboItemType.PizzaSlot, ProductId = pizzaSalgada.Id, PizzaSizeId = media.Id, Quantity = 2 },
            new ComboItem { ComboId = comboDupla.Id, Type = ComboItemType.Product, ProductId = refriLata.Id, Quantity = 2 }
        ]);
        db.Combos.AddRange(comboFamilia, comboDupla);
        db.UnitCombos.AddRange(
            new UnitCombo { StoreUnitId = centro.Id, ComboId = comboFamilia.Id },
            new UnitCombo { StoreUnitId = filial.Id, ComboId = comboFamilia.Id, Price = 84.90m },
            new UnitCombo { StoreUnitId = centro.Id, ComboId = comboDupla.Id });

        // ---------- Promoções ----------
        var bemVindo = new Promotion
        {
            Name = "Boas-vindas 10%", Description = "10% de desconto em pedidos a partir de R$ 50.", CouponCode = "BEMVINDO10",
            DiscountType = DiscountType.Percentage, DiscountValue = 10m, MinimumOrderValue = 50m,
            ValidFrom = now.AddDays(-1), ValidUntil = now.AddYears(1), CreatedAt = now
        };
        var bebidasFilial = new Promotion
        {
            Name = "Bebidas 15% na Filial", Description = "Desconto automático em bebidas na Unidade Filial.",
            DiscountType = DiscountType.Percentage, DiscountValue = 15m,
            ValidFrom = now.AddDays(-1), ValidUntil = now.AddYears(1), CreatedAt = now
        };
        bebidasFilial.Units.Add(new PromotionUnit { PromotionId = bebidasFilial.Id, StoreUnitId = filial.Id });
        bebidasFilial.Categories.Add(new PromotionCategory { PromotionId = bebidasFilial.Id, CategoryId = catBebidas.Id });
        var expirada = new Promotion
        {
            Name = "Natal (encerrada)", CouponCode = "NATAL2025", DiscountType = DiscountType.FixedAmount, DiscountValue = 15m,
            ValidFrom = new DateTime(2025, 12, 1, 0, 0, 0, DateTimeKind.Utc), ValidUntil = new DateTime(2025, 12, 31, 23, 59, 0, DateTimeKind.Utc), CreatedAt = now
        };
        db.Promotions.AddRange(bemVindo, bebidasFilial, expirada);

        // ---------- Usuários (credenciais somente para ambiente local) ----------
        User NewUser(string name, string email, UserRole role, params StoreUnit[] units)
        {
            var user = new User
            {
                Name = name, Email = email, NormalizedEmail = User.Normalize(email), Role = role, CreatedAt = now,
                PasswordHash = hasher.Hash(DemoPassword), Phone = "(00) 90000-0000"
            };
            user.StoreUnits.AddRange(units.Select(u => new UserStoreUnit { UserId = user.Id, StoreUnitId = u.Id }));
            db.Users.Add(user);
            return user;
        }

        NewUser("Administrador", "admin@fornohub.local", UserRole.OwnerAdmin);
        NewUser("Gerente Centro", "gerente.centro@fornohub.local", UserRole.UnitManager, centro);
        NewUser("Atendente Centro", "atendente.centro@fornohub.local", UserRole.Attendant, centro);
        NewUser("Cozinha Centro", "cozinha.centro@fornohub.local", UserRole.Kitchen, centro);
        NewUser("Entregador Centro", "entregador.centro@fornohub.local", UserRole.Courier, centro);
        NewUser("Gerente Filial", "gerente.filial@fornohub.local", UserRole.UnitManager, filial);
        NewUser("Atendente Filial", "atendente.filial@fornohub.local", UserRole.Attendant, filial);
        NewUser("Cozinha Filial", "cozinha.filial@fornohub.local", UserRole.Kitchen, filial);
        var cliente = NewUser("Cliente Demo", "cliente@fornohub.local", UserRole.Customer);
        cliente.Addresses.Add(new CustomerAddress
        {
            UserId = cliente.Id, Label = "Casa", CreatedAt = now,
            Address = new Address { Street = "Rua Felipe Schmidt", Number = "515", Neighborhood = "Centro", City = "Florianópolis", State = "SC", ZipCode = "88010001" }
        });
        NewUser("Cliente Demo 2", "cliente2@fornohub.local", UserRole.Customer);

        await db.SaveChangesAsync(ct);
    }
}
