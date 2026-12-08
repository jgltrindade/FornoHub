using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.ChangeTracking;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Pizzaria.Application.Common;
using Pizzaria.Domain.Auditing;
using Pizzaria.Domain.Catalog;
using Pizzaria.Domain.Promotions;
using Pizzaria.Domain.Units;
using Pizzaria.Domain.Users;

namespace Pizzaria.Infrastructure.Persistence;

/// <summary>
/// Trilha de auditoria automática para alterações de preço, disponibilidade, promoções, permissões
/// e configurações de unidade. Campos sensíveis (senha, tokens) nunca são registrados.
/// </summary>
public sealed class AuditSaveChangesInterceptor(ICurrentUser currentUser, TimeProvider clock) : SaveChangesInterceptor
{
    private static readonly HashSet<Type> AuditedTypes =
    [
        typeof(StoreUnit), typeof(StoreHours), typeof(DeliveryArea),
        typeof(UnitProduct), typeof(UnitFlavorPrice), typeof(UnitAddon), typeof(UnitCombo),
        typeof(Product), typeof(PizzaFlavor), typeof(Addon), typeof(Combo),
        typeof(Promotion), typeof(PromotionUnit), typeof(PromotionProduct), typeof(PromotionCategory),
        typeof(User), typeof(UserStoreUnit)
    ];

    private static readonly HashSet<string> SensitiveProperties =
        ["PasswordHash", "PasswordResetTokenHash", "PasswordResetExpiresAt", "NormalizedEmail"];

    public override ValueTask<InterceptionResult<int>> SavingChangesAsync(
        DbContextEventData eventData, InterceptionResult<int> result, CancellationToken cancellationToken = default)
    {
        AddAuditEntries(eventData.Context);
        return base.SavingChangesAsync(eventData, result, cancellationToken);
    }

    public override InterceptionResult<int> SavingChanges(DbContextEventData eventData, InterceptionResult<int> result)
    {
        AddAuditEntries(eventData.Context);
        return base.SavingChanges(eventData, result);
    }

    private void AddAuditEntries(DbContext? context)
    {
        if (context is null) return;
        var now = clock.GetUtcNow().UtcDateTime;
        var logs = new List<AuditLog>();

        foreach (var entry in context.ChangeTracker.Entries()
                     .Where(e => AuditedTypes.Contains(e.Entity.GetType()) &&
                                 e.State is EntityState.Added or EntityState.Modified or EntityState.Deleted))
        {
            var changes = DescribeChanges(entry);
            if (entry.State == EntityState.Modified && changes.Count == 0) continue;

            logs.Add(new AuditLog
            {
                CreatedAt = now,
                UserId = currentUser.UserId,
                EntityType = entry.Metadata.ClrType.Name,
                EntityKey = string.Join("|", entry.Metadata.FindPrimaryKey()!.Properties.Select(p => entry.Property(p.Name).CurrentValue)),
                Action = entry.State.ToString(),
                Changes = Truncate(JsonSerializer.Serialize(changes), 4000)
            });
        }
        if (logs.Count > 0) context.Set<AuditLog>().AddRange(logs);
    }

    private static Dictionary<string, object?> DescribeChanges(EntityEntry entry)
    {
        var result = new Dictionary<string, object?>();
        foreach (var prop in entry.Properties.Where(p => !SensitiveProperties.Contains(p.Metadata.Name)))
        {
            switch (entry.State)
            {
                case EntityState.Added:
                    result[prop.Metadata.Name] = prop.CurrentValue;
                    break;
                case EntityState.Deleted:
                    result[prop.Metadata.Name] = prop.OriginalValue;
                    break;
                case EntityState.Modified when prop.IsModified && !Equals(prop.OriginalValue, prop.CurrentValue):
                    result[prop.Metadata.Name] = new { from = prop.OriginalValue, to = prop.CurrentValue };
                    break;
            }
        }
        return result;
    }

    private static string Truncate(string value, int max) => value.Length <= max ? value : value[..max];
}
