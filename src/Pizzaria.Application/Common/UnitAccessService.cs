using Microsoft.EntityFrameworkCore;
using Pizzaria.Domain.Common;
using Pizzaria.Domain.Orders;

namespace Pizzaria.Application.Common;

/// <summary>
/// Aplica o escopo de unidades no backend (RN-020): OwnerAdmin acessa todas; demais funcionários
/// somente as vinculadas em UserStoreUnit. Os vínculos são lidos do banco a cada requisição para
/// refletir alterações imediatamente (não dependem de claims do token).
/// </summary>
public sealed class UnitAccessService(IAppDbContext db, ICurrentUser currentUser)
{
    private HashSet<Guid>? _cachedUnits;
    private bool _loaded;

    public bool IsGlobalAdmin => currentUser.Role == UserRole.OwnerAdmin;

    /// <summary>Unidades acessíveis ao funcionário atual; null significa todas (administrador global).</summary>
    public async Task<HashSet<Guid>?> GetAccessibleUnitIdsAsync(CancellationToken ct)
    {
        if (!currentUser.IsAuthenticated) throw new UnauthorizedException();
        if (currentUser.Role is null || !RoleGroups.IsStaff(currentUser.Role.Value)) throw new ForbiddenAccessException();
        if (IsGlobalAdmin) return null;
        if (_loaded) return _cachedUnits;

        var userId = currentUser.RequireUserId();
        _cachedUnits = (await db.UserStoreUnits.Where(x => x.UserId == userId)
            .Select(x => x.StoreUnitId).ToListAsync(ct)).ToHashSet();
        _loaded = true;
        return _cachedUnits;
    }

    public async Task<bool> CanAccessUnitAsync(Guid unitId, CancellationToken ct)
    {
        var units = await GetAccessibleUnitIdsAsync(ct);
        return units is null || units.Contains(unitId);
    }

    public async Task EnsureCanAccessUnitAsync(Guid unitId, CancellationToken ct)
    {
        if (!await CanAccessUnitAsync(unitId, ct))
            throw new ForbiddenAccessException("Você não tem acesso a esta unidade.");
    }

    /// <summary>
    /// Resolve o filtro de unidades para listagens: unidade solicitada (validada) ou todas as acessíveis.
    /// Retorna null quando não há restrição (admin sem filtro).
    /// </summary>
    public async Task<HashSet<Guid>?> ResolveUnitFilterAsync(Guid? requestedUnitId, CancellationToken ct)
    {
        if (requestedUnitId is { } id)
        {
            await EnsureCanAccessUnitAsync(id, ct);
            return [id];
        }
        return await GetAccessibleUnitIdsAsync(ct);
    }

    public StatusChangeActor CurrentActor() =>
        new(currentUser.RequireUserId(), currentUser.Name ?? "Usuário", currentUser.Role);
}
