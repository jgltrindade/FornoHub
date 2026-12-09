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
