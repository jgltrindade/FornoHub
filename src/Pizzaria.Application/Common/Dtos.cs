using System.ComponentModel.DataAnnotations;
using Pizzaria.Domain.Common;

namespace Pizzaria.Application.Common;

public class AddressDto
{
    [Required, MaxLength(150)] public string Street { get; set; } = "";
    [Required, MaxLength(20)] public string Number { get; set; } = "";
    [MaxLength(100)] public string? Complement { get; set; }
    [Required, MaxLength(100)] public string Neighborhood { get; set; } = "";
    [Required, MaxLength(100)] public string City { get; set; } = "";
    [Required, StringLength(2, MinimumLength = 2)] public string State { get; set; } = "";
    [Required, RegularExpression(@"^\d{5}-?\d{3}$", ErrorMessage = "CEP inválido.")] public string ZipCode { get; set; } = "";
    [MaxLength(150)] public string? Reference { get; set; }

    public Address ToDomain() => new()
    {
        Street = Street.Trim(),
        Number = Number.Trim(),
        Complement = Complement?.Trim(),
        Neighborhood = Neighborhood.Trim(),
        City = City.Trim(),
        State = State.Trim().ToUpperInvariant(),
        ZipCode = Address.NormalizeZip(ZipCode),
        Reference = Reference?.Trim()
    };

    public static AddressDto From(Address a) => new()
    {
        Street = a.Street,
        Number = a.Number,
        Complement = a.Complement,
        Neighborhood = a.Neighborhood,
        City = a.City,
        State = a.State,
        ZipCode = a.ZipCode,
        Reference = a.Reference
    };
}

public sealed record IdResponse(Guid Id);

public sealed record ActiveRequest(bool IsActive);
