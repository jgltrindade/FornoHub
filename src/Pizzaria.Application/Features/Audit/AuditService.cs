using Microsoft.EntityFrameworkCore;
using Pizzaria.Application.Common;
using Pizzaria.Domain.Common;

namespace Pizzaria.Application.Features.Audit;

public sealed class AuditFilter : PageRequest
{
    public string? EntityType { get; set; }
}

public sealed record AuditLogDto(Guid Id, DateTime CreatedAt, Guid? UserId, string? UserName, string EntityType, string EntityKey, string Action, string? Changes);

public sealed class AuditService(IAppDbContext db, ICurrentUser currentUser)
{
    public async Task<PagedResult<AuditLogDto>> ListAsync(AuditFilter f, CancellationToken ct)
    {
        currentUser.EnsureRole(UserRole.OwnerAdmin);
        var query = db.AuditLogs.AsNoTracking().AsQueryable();
        if (!string.IsNullOrWhiteSpace(f.EntityType)) query = query.Where(a => a.EntityType == f.EntityType);
        return await (from a in query
                      join u in db.Users on a.UserId equals u.Id into users
                      from u in users.DefaultIfEmpty()
                      orderby a.CreatedAt descending
                      select new AuditLogDto(a.Id, a.CreatedAt, a.UserId, u != null ? u.Name : null, a.EntityType, a.EntityKey, a.Action, a.Changes))
            .ToPagedAsync(f, ct);
    }
}
