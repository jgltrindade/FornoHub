using Pizzaria.Domain.Common;

namespace Pizzaria.Domain.Users;

/// <summary>
/// Usuário (cliente ou funcionário). Cada usuário possui um único perfil (Role);
/// funcionários não-administradores são limitados às unidades em UserStoreUnits.
/// </summary>
public class User : Entity
{
    public string Name { get; set; } = "";
    public string Email { get; set; } = "";
    public string NormalizedEmail { get; set; } = "";
    public string? Phone { get; set; }
    public string PasswordHash { get; set; } = "";
    public UserRole Role { get; set; }
    public bool IsActive { get; set; } = true;
    public DateTime CreatedAt { get; set; }

    public string? PasswordResetTokenHash { get; set; }
    public DateTime? PasswordResetExpiresAt { get; set; }

    public List<UserStoreUnit> StoreUnits { get; set; } = [];
    public List<CustomerAddress> Addresses { get; set; } = [];

    public static string Normalize(string email) => email.Trim().ToUpperInvariant();
}

public class UserStoreUnit
{
    public Guid UserId { get; set; }
    public Guid StoreUnitId { get; set; }
}

public class RefreshToken : Entity
{
    public Guid UserId { get; set; }
    public string TokenHash { get; set; } = "";
    public DateTime CreatedAt { get; set; }
    public DateTime ExpiresAt { get; set; }
    public DateTime? RevokedAt { get; set; }

    public bool IsActive(DateTime now) => RevokedAt is null && ExpiresAt > now;
}

public class CustomerAddress : Entity
{
    public Guid UserId { get; set; }
    public string Label { get; set; } = "";
    public Address Address { get; set; } = new();
    public DateTime CreatedAt { get; set; }
}
