using System.ComponentModel.DataAnnotations;

namespace Pizzaria.Application.Features.Storefront;

public enum ZipLookupStatus { Found, NotFound, Unavailable }

/// <summary>Endereço de um CEP. Campos vazios quando a base não os informa (ex.: CEP geral de cidade).</summary>
public sealed record ZipCodeAddress(string ZipCode, string Street, string Neighborhood, string City, string State);

public sealed record ZipCodeResult(ZipLookupStatus Status, ZipCodeAddress? Address)
{
    public static readonly ZipCodeResult NotFound = new(ZipLookupStatus.NotFound, null);
    public static readonly ZipCodeResult Unavailable = new(ZipLookupStatus.Unavailable, null);
}

/// <summary>Consulta de CEP (ViaCEP em produção; diretório fictício na demonstração).</summary>
public interface IZipCodeLookup
{
    /// <param name="zipCode">CEP com 8 dígitos, sem máscara.</param>
    Task<ZipCodeResult> FindAsync(string zipCode, CancellationToken ct);
}

public sealed class ZipLookupRequest
{
    [Required, RegularExpression(@"^\d{5}-?\d{3}$", ErrorMessage = "CEP inválido.")] public string ZipCode { get; set; } = "";
}

public sealed record ZipAddressDto(string Street, string Neighborhood, string City, string State);

/// <summary>CEP consultado e as unidades que entregam nele. Unavailable: a consulta falhou e o endereço deve ser digitado.</summary>
public sealed record ZipLookupDto(string ZipCode, ZipLookupStatus Status, ZipAddressDto? Address, IReadOnlyList<EligibleUnitDto> Units);
