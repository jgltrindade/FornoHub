using System.ComponentModel.DataAnnotations;
using Microsoft.EntityFrameworkCore;
using Pizzaria.Application.Common;
using Pizzaria.Domain.Common;
using Pizzaria.Domain.Users;

namespace Pizzaria.Application.Features.Users;

public sealed class UserFilter : PageRequest
{
    public UserRole? Role { get; set; }
    public Guid? UnitId { get; set; }
    [MaxLength(80)] public string? Search { get; set; }
}

public sealed class CreateStaffRequest
{
    [Required, MaxLength(120)] public string Name { get; set; } = "";
    [Required, EmailAddress, MaxLength(200)] public string Email { get; set; } = "";
    [MaxLength(30)] public string? Phone { get; set; }
    [Required, MinLength(8), MaxLength(100)] public string Password { get; set; } = "";
    [Required] public UserRole Role { get; set; }
    public List<Guid> UnitIds { get; set; } = [];
}

public sealed class UpdateUserRequest
{
    [Required, MaxLength(120)] public string Name { get; set; } = "";
    [MaxLength(30)] public string? Phone { get; set; }
    [Required] public UserRole Role { get; set; }
    public bool IsActive { get; set; } = true;
    public List<Guid> UnitIds { get; set; } = [];
    /// <summary>Opcional: redefine a senha do funcionário.</summary>
    [MinLength(8), MaxLength(100)] public string? NewPassword { get; set; }
}

public sealed record UserListItemDto(Guid Id, string Name, string Email, string? Phone, UserRole Role, bool IsActive, IReadOnlyList<Guid> UnitIds, DateTime CreatedAt);

/// <summary>Gestão de usuários e vínculos com unidades (somente OwnerAdmin).</summary>
public sealed class UserAdminService(IAppDbContext db, IPasswordHasher hasher, ICurrentUser currentUser, TimeProvider clock)
{
    public async Task<PagedResult<UserListItemDto>> ListAsync(UserFilter f, CancellationToken ct)
    {
        currentUser.EnsureRole(UserRole.OwnerAdmin);
        var query = db.Users.AsNoTracking().AsQueryable();
        if (f.Role is { } role) query = query.Where(u => u.Role == role);
        if (f.UnitId is { } unitId) query = query.Where(u => u.StoreUnits.Any(s => s.StoreUnitId == unitId));
        if (!string.IsNullOrWhiteSpace(f.Search))
        {
            var s = f.Search.Trim();
            query = query.Where(u => u.Name.Contains(s) || u.Email.Contains(s));
        }
        return await query.OrderBy(u => u.Name)
            .Select(u => new UserListItemDto(u.Id, u.Name, u.Email, u.Phone, u.Role, u.IsActive,
                u.StoreUnits.Select(s => s.StoreUnitId).ToList(), u.CreatedAt))
            .ToPagedAsync(f, ct);
    }

    public async Task<IdResponse> CreateStaffAsync(CreateStaffRequest r, CancellationToken ct)
    {
        currentUser.EnsureRole(UserRole.OwnerAdmin);
        if (r.Role == UserRole.Customer) throw new BusinessRuleException("Clientes devem se cadastrar pela loja.");
        var normalized = User.Normalize(r.Email);
        if (await db.Users.AnyAsync(u => u.NormalizedEmail == normalized, ct)) throw new ConflictException("Já existe um usuário com este e-mail.");
        var units = await ValidateUnitsAsync(r.Role, r.UnitIds, ct);

        var user = new User
        {
            Name = r.Name.Trim(), Email = r.Email.Trim(), NormalizedEmail = normalized, Phone = r.Phone?.Trim(),
            Role = r.Role, CreatedAt = clock.GetUtcNow().UtcDateTime, PasswordHash = hasher.Hash(r.Password)
        };
        db.Users.Add(user);
        db.UserStoreUnits.AddRange(units.Select(u => new UserStoreUnit { UserId = user.Id, StoreUnitId = u }));
        await db.SaveChangesAsync(ct);
        return new IdResponse(user.Id);
    }

    public async Task UpdateAsync(Guid id, UpdateUserRequest r, CancellationToken ct)
    {
        currentUser.EnsureRole(UserRole.OwnerAdmin);
        var user = await db.Users.Include(u => u.StoreUnits).FirstOrDefaultAsync(u => u.Id == id, ct)
                   ?? throw new NotFoundException("Usuário não encontrado.");
        if ((user.Role == UserRole.Customer) != (r.Role == UserRole.Customer))
            throw new BusinessRuleException("Não é possível converter clientes em funcionários (ou vice-versa).");
        if (id == currentUser.UserId && (r.Role != UserRole.OwnerAdmin || !r.IsActive))
            throw new BusinessRuleException("Você não pode remover seu próprio acesso de administrador.");
        var units = await ValidateUnitsAsync(r.Role, r.UnitIds, ct);

        user.Name = r.Name.Trim();
        user.Phone = r.Phone?.Trim();
        user.Role = r.Role;
        user.IsActive = r.IsActive;
        if (!string.IsNullOrEmpty(r.NewPassword)) user.PasswordHash = hasher.Hash(r.NewPassword);

        db.UserStoreUnits.RemoveRange(user.StoreUnits.Where(s => !units.Contains(s.StoreUnitId)));
        db.UserStoreUnits.AddRange(units.Where(u => user.StoreUnits.All(s => s.StoreUnitId != u))
            .Select(u => new UserStoreUnit { UserId = user.Id, StoreUnitId = u }));
        if (!r.IsActive)
            await db.RefreshTokens.Where(t => t.UserId == id && t.RevokedAt == null)
                .ForEachAsync(t => t.RevokedAt = clock.GetUtcNow().UtcDateTime, ct);
        await db.SaveChangesAsync(ct);
    }

    private async Task<List<Guid>> ValidateUnitsAsync(UserRole role, List<Guid> unitIds, CancellationToken ct)
    {
        var ids = unitIds.Distinct().ToList();
        if (role is UserRole.Customer or UserRole.OwnerAdmin) return []; // admin global não precisa de vínculo
        if (ids.Count == 0) throw new BusinessRuleException("Vincule o funcionário a pelo menos uma unidade.");
        if (await db.StoreUnits.CountAsync(u => ids.Contains(u.Id), ct) != ids.Count)
            throw new BusinessRuleException("Unidade inválida.");
        return ids;
    }
}
