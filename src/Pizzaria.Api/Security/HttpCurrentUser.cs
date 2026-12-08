using System.Security.Claims;
using Pizzaria.Application.Common;
using Pizzaria.Domain.Common;

namespace Pizzaria.Api.Security;

public sealed class HttpCurrentUser(IHttpContextAccessor accessor) : ICurrentUser
{
    private ClaimsPrincipal? Principal => accessor.HttpContext?.User;

    public Guid? UserId => Guid.TryParse(Principal?.FindFirstValue(AppClaims.Subject), out var id) ? id : null;
    public string? Name => Principal?.FindFirstValue(AppClaims.Name);
    public UserRole? Role => Enum.TryParse<UserRole>(Principal?.FindFirstValue(AppClaims.Role), out var role) ? role : null;
}

public static class Policies
{
    public const string Customer = nameof(Customer);
    public const string Staff = nameof(Staff);
    public const string Admin = nameof(Admin);
    public const string Managers = nameof(Managers);

    public static void Configure(Microsoft.AspNetCore.Authorization.AuthorizationOptions options)
    {
        options.AddPolicy(Customer, p => p.RequireRole(nameof(UserRole.Customer)));
        options.AddPolicy(Staff, p => p.RequireRole(RoleGroups.Staff.Select(r => r.ToString())));
        options.AddPolicy(Admin, p => p.RequireRole(nameof(UserRole.OwnerAdmin)));
        options.AddPolicy(Managers, p => p.RequireRole(nameof(UserRole.OwnerAdmin), nameof(UserRole.UnitManager)));
    }
}
