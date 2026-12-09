using System.Net;
using System.Text.Json;
using Microsoft.Extensions.Logging;
using Pizzaria.Application.Features.Storefront;

namespace Pizzaria.Infrastructure.AddressLookup;

/// <summary>Consulta pública do ViaCEP. Erros de rede ou tempo esgotado viram Unavailable (o cliente digita o endereço).</summary>
public sealed class ViaCepZipCodeLookup(HttpClient http, ILogger<ViaCepZipCodeLookup> log) : IZipCodeLookup
{
    public async Task<ZipCodeResult> FindAsync(string zipCode, CancellationToken ct)
    {
        try
        {
            using var response = await http.GetAsync($"ws/{zipCode}/json/", ct);
            if (response.StatusCode == HttpStatusCode.BadRequest) return ZipCodeResult.NotFound;
            if (!response.IsSuccessStatusCode)
            {
                log.LogWarning("ViaCEP respondeu {Status}.", (int)response.StatusCode);
                return ZipCodeResult.Unavailable;
            }
            await using var stream = await response.Content.ReadAsStreamAsync(ct);
            using var doc = await JsonDocument.ParseAsync(stream, cancellationToken: ct);
            var root = doc.RootElement;
            if (root.ValueKind != JsonValueKind.Object || root.TryGetProperty("erro", out _)) return ZipCodeResult.NotFound;
            string Text(string name) => root.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString()!.Trim() : "";
            return new ZipCodeResult(ZipLookupStatus.Found,
                new ZipCodeAddress(zipCode, Text("logradouro"), Text("bairro"), Text("localidade"), Text("uf").ToUpperInvariant()));
        }
        catch (Exception e) when (!ct.IsCancellationRequested && e is HttpRequestException or TaskCanceledException or JsonException)
        {
            log.LogWarning(e, "Consulta de CEP indisponível.");
            return ZipCodeResult.Unavailable;
        }
    }
}

/// <summary>CEPs fictícios da "Cidade Demo", usados pelo seed de demonstração (não existem na base dos Correios).</summary>
public sealed class DemoZipCodeDirectory : IZipCodeLookup
{
    private static readonly Dictionary<string, (string Street, string Neighborhood)> Entries = new()
    {
        ["99010000"] = ("Rua Fictícia das Oliveiras", "Centro"),
        ["99010500"] = ("Rua Imaginária", "Centro"),
        ["99010800"] = ("Avenida das Palmeiras", "Centro"),
        ["99020000"] = ("Avenida Exemplo", "Jardim das Flores"),
        ["99020450"] = ("Alameda dos Ipês", "Jardim das Flores"),
        ["99030120"] = ("Travessa das Acácias", "Vila Nova"),
        ["99040000"] = ("Estrada do Horto", "Parque Distante")
    };

    public Task<ZipCodeResult> FindAsync(string zipCode, CancellationToken ct) =>
        Task.FromResult(Entries.TryGetValue(zipCode, out var e)
            ? new ZipCodeResult(ZipLookupStatus.Found, new ZipCodeAddress(zipCode, e.Street, e.Neighborhood, "Cidade Demo", "SP"))
            : ZipCodeResult.NotFound);
}

/// <summary>Tenta cada fonte em ordem: a primeira que encontrar vence; se alguma falhou e nenhuma achou, Unavailable.</summary>
public sealed class CompositeZipCodeLookup(IReadOnlyList<IZipCodeLookup> sources) : IZipCodeLookup
{
    public async Task<ZipCodeResult> FindAsync(string zipCode, CancellationToken ct)
    {
        var unavailable = false;
        foreach (var source in sources)
        {
            var result = await source.FindAsync(zipCode, ct);
            if (result.Status == ZipLookupStatus.Found) return result;
            unavailable |= result.Status == ZipLookupStatus.Unavailable;
        }
        return unavailable ? ZipCodeResult.Unavailable : ZipCodeResult.NotFound;
    }
}
