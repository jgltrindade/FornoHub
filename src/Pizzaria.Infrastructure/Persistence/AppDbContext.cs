using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Microsoft.EntityFrameworkCore.Storage.ValueConversion;
using Pizzaria.Application.Common;
using Pizzaria.Domain.Auditing;
using Pizzaria.Domain.Catalog;
using Pizzaria.Domain.Common;
using Pizzaria.Domain.Orders;
using Pizzaria.Domain.Payments;
using Pizzaria.Domain.Promotions;
using Pizzaria.Domain.Units;
using Pizzaria.Domain.Users;

namespace Pizzaria.Infrastructure.Persistence;

public sealed class AppDbContext(DbContextOptions<AppDbContext> options) : DbContext(options), IAppDbContext
{
    public DbSet<BusinessSettings> BusinessSettings => Set<BusinessSettings>();
    public DbSet<StoreUnit> StoreUnits => Set<StoreUnit>();
    public DbSet<StoreHours> StoreHours => Set<StoreHours>();
    public DbSet<DeliveryArea> DeliveryAreas => Set<DeliveryArea>();
    public DbSet<User> Users => Set<User>();
    public DbSet<UserStoreUnit> UserStoreUnits => Set<UserStoreUnit>();
    public DbSet<RefreshToken> RefreshTokens => Set<RefreshToken>();
    public DbSet<CustomerAddress> CustomerAddresses => Set<CustomerAddress>();
    public DbSet<Category> Categories => Set<Category>();
    public DbSet<Product> Products => Set<Product>();
    public DbSet<UnitProduct> UnitProducts => Set<UnitProduct>();
    public DbSet<PizzaSize> PizzaSizes => Set<PizzaSize>();
    public DbSet<PizzaFlavor> PizzaFlavors => Set<PizzaFlavor>();
    public DbSet<UnitFlavorPrice> UnitFlavorPrices => Set<UnitFlavorPrice>();
    public DbSet<Addon> Addons => Set<Addon>();
    public DbSet<UnitAddon> UnitAddons => Set<UnitAddon>();
    public DbSet<ProductAddon> ProductAddons => Set<ProductAddon>();
    public DbSet<Combo> Combos => Set<Combo>();
    public DbSet<ComboItem> ComboItems => Set<ComboItem>();
    public DbSet<UnitCombo> UnitCombos => Set<UnitCombo>();
    public DbSet<Promotion> Promotions => Set<Promotion>();
    public DbSet<PromotionUnit> PromotionUnits => Set<PromotionUnit>();
    public DbSet<PromotionProduct> PromotionProducts => Set<PromotionProduct>();
    public DbSet<PromotionCategory> PromotionCategories => Set<PromotionCategory>();
    public DbSet<Order> Orders => Set<Order>();
    public DbSet<OrderItem> OrderItems => Set<OrderItem>();
    public DbSet<OrderStatusHistory> OrderStatusHistory => Set<OrderStatusHistory>();
    public DbSet<Payment> Payments => Set<Payment>();
    public DbSet<PaymentWebhookEvent> PaymentWebhookEvents => Set<PaymentWebhookEvent>();
    public DbSet<AuditLog> AuditLogs => Set<AuditLog>();

    protected override void ConfigureConventions(ModelConfigurationBuilder builder)
    {
        // Dinheiro sempre decimal com precisão explícita.
        builder.Properties<decimal>().HavePrecision(10, 2);
        builder.Properties<decimal?>().HavePrecision(10, 2);
        // Datas armazenadas em UTC e devolvidas com Kind=Utc.
        builder.Properties<DateTime>().HaveConversion<UtcDateTimeConverter>();
        builder.Properties<DateTime?>().HaveConversion<NullableUtcDateTimeConverter>();
        // Enums legíveis no banco.
        foreach (var enumType in new[] { typeof(UserRole), typeof(ProductType), typeof(FulfillmentType), typeof(OrderStatus),
                     typeof(PaymentStatus), typeof(PaymentMethod), typeof(OrderItemKind), typeof(ComboItemType), typeof(DiscountType) })
        {
            builder.Properties(enumType).HaveConversion<string>().HaveMaxLength(32);
        }
        builder.Properties<string>().HaveMaxLength(500);
    }

    protected override void OnModelCreating(ModelBuilder b)
    {
        b.Entity<BusinessSettings>(e =>
        {
            e.Property(x => x.TradeName).HasMaxLength(120);
        });

        b.Entity<StoreUnit>(e =>
        {
            e.Property(x => x.Name).HasMaxLength(100);
            e.Property(x => x.Code).HasMaxLength(20);
            e.HasIndex(x => x.Code).IsUnique();
            e.Property(x => x.Phone).HasMaxLength(30);
            e.Property(x => x.TimeZoneId).HasMaxLength(60);
            e.OwnsOne(x => x.Address, ConfigureAddress);
            e.HasMany(x => x.Hours).WithOne().HasForeignKey(h => h.StoreUnitId).OnDelete(DeleteBehavior.Cascade);
            e.HasMany(x => x.DeliveryAreas).WithOne().HasForeignKey(a => a.StoreUnitId).OnDelete(DeleteBehavior.Cascade);
        });
        b.Entity<StoreHours>().HasIndex(x => new { x.StoreUnitId, x.DayOfWeek }).IsUnique();
        b.Entity<DeliveryArea>(e =>
        {
            e.Property(x => x.Name).HasMaxLength(100);
            e.Property(x => x.Neighborhood).HasMaxLength(100);
            e.Property(x => x.ZipCodeStart).HasMaxLength(8);
            e.Property(x => x.ZipCodeEnd).HasMaxLength(8);
        });

        b.Entity<User>(e =>
        {
            e.Property(x => x.Name).HasMaxLength(120);
            e.Property(x => x.Email).HasMaxLength(200);
            e.Property(x => x.NormalizedEmail).HasMaxLength(200);
            e.HasIndex(x => x.NormalizedEmail).IsUnique();
            e.Property(x => x.Phone).HasMaxLength(30);
            e.Property(x => x.PasswordHash).HasMaxLength(200);
            e.Property(x => x.PasswordResetTokenHash).HasMaxLength(100);
            e.HasMany(x => x.StoreUnits).WithOne().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
            e.HasMany(x => x.Addresses).WithOne().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
        });
        b.Entity<UserStoreUnit>(e =>
        {
            e.HasKey(x => new { x.UserId, x.StoreUnitId });
            e.HasOne<StoreUnit>().WithMany().HasForeignKey(x => x.StoreUnitId).OnDelete(DeleteBehavior.Restrict);
        });
        b.Entity<RefreshToken>(e =>
        {
            e.Property(x => x.TokenHash).HasMaxLength(100);
            e.HasIndex(x => x.TokenHash).IsUnique();
            e.HasOne<User>().WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
        });
        b.Entity<CustomerAddress>(e =>
        {
            e.Property(x => x.Label).HasMaxLength(60);
            e.OwnsOne(x => x.Address, ConfigureAddress);
        });

        b.Entity<Category>(e => e.Property(x => x.Name).HasMaxLength(80));
        b.Entity<Product>(e =>
        {
            e.Property(x => x.Name).HasMaxLength(120);
            e.HasOne(x => x.Category).WithMany().HasForeignKey(x => x.CategoryId).OnDelete(DeleteBehavior.Restrict);
            e.HasMany(x => x.Units).WithOne().HasForeignKey(x => x.ProductId).OnDelete(DeleteBehavior.Cascade);
            e.HasMany(x => x.Flavors).WithOne(f => f.Product).HasForeignKey(f => f.ProductId).OnDelete(DeleteBehavior.Restrict);
            e.HasMany(x => x.Addons).WithOne().HasForeignKey(x => x.ProductId).OnDelete(DeleteBehavior.Cascade);
        });
        b.Entity<UnitProduct>(e =>
        {
            e.HasKey(x => new { x.StoreUnitId, x.ProductId });
            e.HasOne<StoreUnit>().WithMany().HasForeignKey(x => x.StoreUnitId).OnDelete(DeleteBehavior.Restrict);
        });
        b.Entity<PizzaSize>(e => e.Property(x => x.Name).HasMaxLength(60));
        b.Entity<PizzaFlavor>(e =>
        {
            e.Property(x => x.Name).HasMaxLength(100);
            e.HasMany(x => x.Prices).WithOne().HasForeignKey(x => x.PizzaFlavorId).OnDelete(DeleteBehavior.Cascade);
        });
        b.Entity<UnitFlavorPrice>(e =>
        {
            e.HasIndex(x => new { x.StoreUnitId, x.PizzaFlavorId, x.PizzaSizeId }).IsUnique();
            e.HasOne<StoreUnit>().WithMany().HasForeignKey(x => x.StoreUnitId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne<PizzaSize>().WithMany().HasForeignKey(x => x.PizzaSizeId).OnDelete(DeleteBehavior.Restrict);
        });
        b.Entity<Addon>(e =>
        {
            e.Property(x => x.Name).HasMaxLength(100);
            e.HasMany(x => x.Units).WithOne().HasForeignKey(x => x.AddonId).OnDelete(DeleteBehavior.Cascade);
            e.HasMany(x => x.Products).WithOne().HasForeignKey(x => x.AddonId).OnDelete(DeleteBehavior.Restrict);
        });
        b.Entity<UnitAddon>(e =>
        {
            e.HasKey(x => new { x.StoreUnitId, x.AddonId });
            e.HasOne<StoreUnit>().WithMany().HasForeignKey(x => x.StoreUnitId).OnDelete(DeleteBehavior.Restrict);
        });
        b.Entity<ProductAddon>().HasKey(x => new { x.ProductId, x.AddonId });

        b.Entity<Combo>(e =>
        {
            e.Property(x => x.Name).HasMaxLength(120);
            e.HasMany(x => x.Items).WithOne().HasForeignKey(x => x.ComboId).OnDelete(DeleteBehavior.Cascade);
            e.HasMany(x => x.Units).WithOne().HasForeignKey(x => x.ComboId).OnDelete(DeleteBehavior.Cascade);
        });
        b.Entity<ComboItem>(e =>
        {
            e.HasOne(x => x.Product).WithMany().HasForeignKey(x => x.ProductId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne(x => x.PizzaSize).WithMany().HasForeignKey(x => x.PizzaSizeId).OnDelete(DeleteBehavior.Restrict);
        });
        b.Entity<UnitCombo>(e =>
        {
            e.HasKey(x => new { x.StoreUnitId, x.ComboId });
            e.HasOne<StoreUnit>().WithMany().HasForeignKey(x => x.StoreUnitId).OnDelete(DeleteBehavior.Restrict);
        });

        b.Entity<Promotion>(e =>
        {
            e.Property(x => x.Name).HasMaxLength(120);
            e.Property(x => x.CouponCode).HasMaxLength(40);
            e.HasIndex(x => x.CouponCode).IsUnique().HasFilter("[CouponCode] IS NOT NULL");
            e.HasMany(x => x.Units).WithOne().HasForeignKey(x => x.PromotionId).OnDelete(DeleteBehavior.Cascade);
            e.HasMany(x => x.Products).WithOne().HasForeignKey(x => x.PromotionId).OnDelete(DeleteBehavior.Cascade);
            e.HasMany(x => x.Categories).WithOne().HasForeignKey(x => x.PromotionId).OnDelete(DeleteBehavior.Cascade);
        });
        b.Entity<PromotionUnit>(e =>
        {
            e.HasKey(x => new { x.PromotionId, x.StoreUnitId });
            e.HasOne<StoreUnit>().WithMany().HasForeignKey(x => x.StoreUnitId).OnDelete(DeleteBehavior.Restrict);
        });
        b.Entity<PromotionProduct>(e =>
        {
            e.HasKey(x => new { x.PromotionId, x.ProductId });
            e.HasOne<Product>().WithMany().HasForeignKey(x => x.ProductId).OnDelete(DeleteBehavior.Restrict);
        });
        b.Entity<PromotionCategory>(e =>
        {
            e.HasKey(x => new { x.PromotionId, x.CategoryId });
            e.HasOne<Category>().WithMany().HasForeignKey(x => x.CategoryId).OnDelete(DeleteBehavior.Restrict);
        });

        b.Entity<Order>(e =>
        {
            e.Property(x => x.Code).HasMaxLength(12);
            e.HasIndex(x => x.Code).IsUnique();
            e.Property(x => x.StoreUnitName).HasMaxLength(100);
            e.Property(x => x.CustomerName).HasMaxLength(120);
            e.Property(x => x.CustomerPhone).HasMaxLength(30);
            e.Property(x => x.DeliveryAreaName).HasMaxLength(100);
            e.Property(x => x.PromotionName).HasMaxLength(120);
            e.Property(x => x.CouponCode).HasMaxLength(40);
            e.Property(x => x.ConcurrencyStamp).IsConcurrencyToken();
            e.OwnsOne(x => x.DeliveryAddress, ConfigureAddress);
            e.HasOne<StoreUnit>().WithMany().HasForeignKey(x => x.StoreUnitId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne<User>().WithMany().HasForeignKey(x => x.CustomerId).OnDelete(DeleteBehavior.Restrict);
            e.HasIndex(x => new { x.StoreUnitId, x.Status });
            e.HasIndex(x => new { x.StoreUnitId, x.CreatedAt });
            e.HasIndex(x => new { x.CustomerId, x.CreatedAt });
            e.HasIndex(x => new { x.CustomerId, x.ClientRequestId }).IsUnique().HasFilter("[ClientRequestId] IS NOT NULL");
            e.HasMany(x => x.Items).WithOne().HasForeignKey(x => x.OrderId).OnDelete(DeleteBehavior.Cascade);
            e.HasMany(x => x.StatusHistory).WithOne().HasForeignKey(x => x.OrderId).OnDelete(DeleteBehavior.Cascade);
            e.HasMany(x => x.Payments).WithOne().HasForeignKey(x => x.OrderId).OnDelete(DeleteBehavior.Cascade);
            e.Navigation(x => x.Items).UsePropertyAccessMode(PropertyAccessMode.Property);
        });
        b.Entity<OrderItem>(e =>
        {
            e.Property(x => x.Name).HasMaxLength(200);
            e.Property(x => x.PizzaSizeName).HasMaxLength(60);
            e.Property(x => x.Notes).HasMaxLength(300);
            e.HasOne<OrderItem>().WithMany().HasForeignKey(x => x.ParentItemId).OnDelete(DeleteBehavior.NoAction);
            e.HasMany(x => x.Flavors).WithOne().HasForeignKey(x => x.OrderItemId).OnDelete(DeleteBehavior.Cascade);
            e.HasMany(x => x.Addons).WithOne().HasForeignKey(x => x.OrderItemId).OnDelete(DeleteBehavior.Cascade);
        });
        b.Entity<OrderItemFlavor>().Property(x => x.FlavorName).HasMaxLength(100);
        b.Entity<OrderItemAddon>().Property(x => x.AddonName).HasMaxLength(100);
        b.Entity<OrderStatusHistory>(e =>
        {
            e.Property(x => x.ChangedByName).HasMaxLength(120);
            e.Property(x => x.Note).HasMaxLength(300);
            e.HasIndex(x => new { x.OrderId, x.ChangedAt });
        });

        b.Entity<Payment>(e =>
        {
            e.Property(x => x.Provider).HasMaxLength(40);
            e.Property(x => x.ExternalId).HasMaxLength(100);
            e.Property(x => x.StatusDetail).HasMaxLength(300);
            e.HasIndex(x => new { x.Provider, x.ExternalId }).IsUnique().HasFilter("[ExternalId] IS NOT NULL");
        });
        b.Entity<PaymentWebhookEvent>(e =>
        {
            e.Property(x => x.Provider).HasMaxLength(40);
            e.Property(x => x.ExternalEventId).HasMaxLength(100);
            e.Property(x => x.ExternalPaymentId).HasMaxLength(100);
            e.Property(x => x.EventType).HasMaxLength(60);
            e.Property(x => x.PayloadHash).HasMaxLength(64);
            e.HasIndex(x => new { x.Provider, x.ExternalEventId }).IsUnique();
        });

        b.Entity<AuditLog>(e =>
        {
            e.Property(x => x.EntityType).HasMaxLength(60);
            e.Property(x => x.EntityKey).HasMaxLength(100);
            e.Property(x => x.Action).HasMaxLength(20);
            e.Property(x => x.Changes).HasMaxLength(4000);
            e.HasIndex(x => x.CreatedAt);
        });

        // Ids são gerados no domínio (Guid.NewGuid). Marcá-los como não gerados pelo banco faz o EF tratar
        // filhos novos adicionados a agregados rastreados (pagamentos, histórico) como inserções.
        foreach (var entityType in b.Model.GetEntityTypes().Where(t => typeof(Entity).IsAssignableFrom(t.ClrType) && !t.IsOwned()))
        {
            b.Entity(entityType.ClrType).Property(nameof(Entity.Id)).ValueGeneratedNever();
        }
    }

    private static void ConfigureAddress<T>(OwnedNavigationBuilder<T, Address> a) where T : class
    {
        a.Property(x => x.Street).HasMaxLength(150);
        a.Property(x => x.Number).HasMaxLength(20);
        a.Property(x => x.Complement).HasMaxLength(100);
        a.Property(x => x.Neighborhood).HasMaxLength(100);
        a.Property(x => x.City).HasMaxLength(100);
        a.Property(x => x.State).HasMaxLength(2);
        a.Property(x => x.ZipCode).HasMaxLength(8);
        a.Property(x => x.Reference).HasMaxLength(150);
    }

    private sealed class UtcDateTimeConverter() : ValueConverter<DateTime, DateTime>(
        v => v.Kind == DateTimeKind.Utc ? v : v.ToUniversalTime(),
        v => DateTime.SpecifyKind(v, DateTimeKind.Utc));

    private sealed class NullableUtcDateTimeConverter() : ValueConverter<DateTime?, DateTime?>(
        v => v == null ? v : v.Value.Kind == DateTimeKind.Utc ? v : v.Value.ToUniversalTime(),
        v => v == null ? v : DateTime.SpecifyKind(v.Value, DateTimeKind.Utc));
}
