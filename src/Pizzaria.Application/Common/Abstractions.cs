using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Pizzaria.Domain.Auditing;
using Pizzaria.Domain.Catalog;
using Pizzaria.Domain.Common;
using Pizzaria.Domain.Orders;
using Pizzaria.Domain.Payments;
using Pizzaria.Domain.Promotions;
using Pizzaria.Domain.Units;
using Pizzaria.Domain.Users;

namespace Pizzaria.Application.Common;

/// <summary>
/// Contrato de persistência usado pelos casos de uso. Expõe DbSets do EF Core de forma pragmática
/// (sem repositórios genéricos), mantendo a implementação concreta na Infrastructure.
/// </summary>
public interface IAppDbContext
{
    DbSet<BusinessSettings> BusinessSettings { get; }
    DbSet<StoreUnit> StoreUnits { get; }
    DbSet<StoreHours> StoreHours { get; }
    DbSet<DeliveryArea> DeliveryAreas { get; }
    DbSet<User> Users { get; }
    DbSet<UserStoreUnit> UserStoreUnits { get; }
    DbSet<RefreshToken> RefreshTokens { get; }
    DbSet<CustomerAddress> CustomerAddresses { get; }
    DbSet<Category> Categories { get; }
    DbSet<Product> Products { get; }
    DbSet<UnitProduct> UnitProducts { get; }
    DbSet<PizzaSize> PizzaSizes { get; }
    DbSet<PizzaFlavor> PizzaFlavors { get; }
    DbSet<UnitFlavorPrice> UnitFlavorPrices { get; }
    DbSet<Addon> Addons { get; }
    DbSet<UnitAddon> UnitAddons { get; }
    DbSet<ProductAddon> ProductAddons { get; }
    DbSet<Combo> Combos { get; }
    DbSet<ComboItem> ComboItems { get; }
    DbSet<UnitCombo> UnitCombos { get; }
    DbSet<Promotion> Promotions { get; }
    DbSet<PromotionUnit> PromotionUnits { get; }
    DbSet<PromotionProduct> PromotionProducts { get; }
    DbSet<PromotionCategory> PromotionCategories { get; }
    DbSet<Order> Orders { get; }
    DbSet<OrderItem> OrderItems { get; }
    DbSet<OrderStatusHistory> OrderStatusHistory { get; }
    DbSet<Payment> Payments { get; }
    DbSet<PaymentWebhookEvent> PaymentWebhookEvents { get; }
    DbSet<AuditLog> AuditLogs { get; }

    DatabaseFacade Database { get; }
    Task<int> SaveChangesAsync(CancellationToken cancellationToken = default);
}

public interface ICurrentUser
{
    Guid? UserId { get; }
    string? Name { get; }
    UserRole? Role { get; }
    bool IsAuthenticated => UserId.HasValue;
}

public static class CurrentUserExtensions
{
    public static Guid RequireUserId(this ICurrentUser user) =>
        user.UserId ?? throw new UnauthorizedException();

    public static bool IsInRole(this ICurrentUser user, params UserRole[] roles) =>
        user.Role is { } r && roles.Contains(r);

    public static void EnsureRole(this ICurrentUser user, params UserRole[] roles)
    {
        if (!user.IsAuthenticated) throw new UnauthorizedException();
        if (!user.IsInRole(roles)) throw new ForbiddenAccessException();
    }
}

public interface IPasswordHasher
{
    string Hash(string password);
    bool Verify(string hash, string password);
}

public sealed record AccessToken(string Token, DateTime ExpiresAt);

public interface ITokenService
{
    AccessToken CreateAccessToken(User user);
    /// <summary>Gera um token opaco aleatório (refresh/reset) e seu hash para persistência.</summary>
    (string Token, string Hash) CreateOpaqueToken();
    string HashOpaqueToken(string token);
}

/// <summary>Envio de mensagens de conta (ex.: recuperação de senha). Em desenvolvimento, caixa de saída local.</summary>
public interface IAccountEmailSender
{
    Task SendPasswordResetAsync(string email, string name, string resetToken, CancellationToken ct);
}
