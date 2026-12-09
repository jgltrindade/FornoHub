using Pizzaria.Application.Features.Storefront;

namespace Pizzaria.IntegrationTests.Infrastructure;

/// <summary>Consulta de CEP sem rede: CEPs reais do centro de Florianópolis, um que "derruba" o serviço e o resto não existe.</summary>
public sealed class FakeZipCodeLookup : IZipCodeLookup
{
    public const string Unavailable = "88099999";

    private static readonly Dictionary<string, (string Street, string Neighborhood)> Entries = new()
    {
        ["88010001"] = ("Rua Felipe Schmidt", "Centro"),
        ["88020281"] = ("Rua Silva Jardim", "José Mendes"),
        ["88025053"] = ("Rua Frei Caneca", "Agronômica"),
        ["88036002"] = ("Rua Lauro Linhares", "Trindade"),
        ["88062000"] = ("Avenida Afonso Delambert Neto", "Lagoa da Conceição")
    };

    public Task<ZipCodeResult> FindAsync(string zipCode, CancellationToken ct) => Task.FromResult(
        zipCode == Unavailable ? ZipCodeResult.Unavailable
        : Entries.TryGetValue(zipCode, out var e)
            ? new ZipCodeResult(ZipLookupStatus.Found, new ZipCodeAddress(zipCode, e.Street, e.Neighborhood, "Florianópolis", "SC"))
            : ZipCodeResult.NotFound);
}
