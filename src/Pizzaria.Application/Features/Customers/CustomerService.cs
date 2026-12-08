using System.ComponentModel.DataAnnotations;
using Microsoft.EntityFrameworkCore;
using Pizzaria.Application.Common;
using Pizzaria.Domain.Common;
using Pizzaria.Domain.Users;

namespace Pizzaria.Application.Features.Customers;

public sealed class UpdateProfileRequest
{
    [Required, MaxLength(120)] public string Name { get; set; } = "";
    [MaxLength(30)] public string? Phone { get; set; }
}

public sealed class SaveAddressRequest
{
    [Required, MaxLength(60)] public string Label { get; set; } = "";
    [Required] public AddressDto Address { get; set; } = new();
}

public sealed record CustomerAddressDto(Guid Id, string Label, AddressDto Address);

/// <summary>Dados do próprio cliente (perfil e endereços). Coleta apenas o necessário para o pedido (LGPD).</summary>
public sealed class CustomerService(IAppDbContext db, ICurrentUser currentUser, TimeProvider clock)
{
    public async Task UpdateProfileAsync(UpdateProfileRequest request, CancellationToken ct)
    {
        var userId = currentUser.RequireUserId();
        var user = await db.Users.FirstAsync(u => u.Id == userId, ct);
        user.Name = request.Name.Trim();
        user.Phone = request.Phone?.Trim();
        await db.SaveChangesAsync(ct);
    }

    public async Task<IReadOnlyList<CustomerAddressDto>> ListAddressesAsync(CancellationToken ct)
    {
        var userId = RequireCustomer();
        var list = await db.CustomerAddresses.AsNoTracking().Where(a => a.UserId == userId)
            .OrderBy(a => a.Label).ToListAsync(ct);
        return list.Select(a => new CustomerAddressDto(a.Id, a.Label, AddressDto.From(a.Address))).ToList();
    }

    public async Task<CustomerAddressDto> CreateAddressAsync(SaveAddressRequest request, CancellationToken ct)
    {
        var userId = RequireCustomer();
        var address = new CustomerAddress
        {
            UserId = userId, Label = request.Label.Trim(), Address = request.Address.ToDomain(),
            CreatedAt = clock.GetUtcNow().UtcDateTime
        };
        db.CustomerAddresses.Add(address);
        await db.SaveChangesAsync(ct);
        return new CustomerAddressDto(address.Id, address.Label, AddressDto.From(address.Address));
    }

    public async Task<CustomerAddressDto> UpdateAddressAsync(Guid id, SaveAddressRequest request, CancellationToken ct)
    {
        var address = await FindOwnAsync(id, ct);
        address.Label = request.Label.Trim();
        address.Address = request.Address.ToDomain();
        await db.SaveChangesAsync(ct);
        return new CustomerAddressDto(address.Id, address.Label, AddressDto.From(address.Address));
    }

    public async Task DeleteAddressAsync(Guid id, CancellationToken ct)
    {
        var address = await FindOwnAsync(id, ct);
        db.CustomerAddresses.Remove(address);
        await db.SaveChangesAsync(ct);
    }

    private async Task<CustomerAddress> FindOwnAsync(Guid id, CancellationToken ct)
    {
        var userId = RequireCustomer();
        return await db.CustomerAddresses.FirstOrDefaultAsync(a => a.Id == id && a.UserId == userId, ct)
               ?? throw new NotFoundException("Endereço não encontrado.");
    }

    private Guid RequireCustomer()
    {
        currentUser.EnsureRole(UserRole.Customer);
        return currentUser.RequireUserId();
    }
}
