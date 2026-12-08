using System.Globalization;
using System.Text;

namespace Pizzaria.Domain.Common;

/// <summary>Endereço postal (value object persistido como owned type).</summary>
public class Address
{
    public string Street { get; set; } = "";
    public string Number { get; set; } = "";
    public string? Complement { get; set; }
    public string Neighborhood { get; set; } = "";
    public string City { get; set; } = "";
    public string State { get; set; } = "";
    public string ZipCode { get; set; } = "";
    public string? Reference { get; set; }

    public Address Clone() => (Address)MemberwiseClone();

    public static string NormalizeZip(string? zip) =>
        new((zip ?? "").Where(char.IsDigit).ToArray());

    /// <summary>Normaliza texto para comparação: minúsculas, sem acentos e espaços extras.</summary>
    public static string NormalizeText(string? value)
    {
        if (string.IsNullOrWhiteSpace(value)) return "";
        var decomposed = value.Trim().ToLowerInvariant().Normalize(NormalizationForm.FormD);
        var sb = new StringBuilder(decomposed.Length);
        foreach (var c in decomposed)
        {
            if (CharUnicodeInfo.GetUnicodeCategory(c) != UnicodeCategory.NonSpacingMark) sb.Append(c);
        }
        return string.Join(' ', sb.ToString().Normalize(NormalizationForm.FormC)
            .Split(' ', StringSplitOptions.RemoveEmptyEntries));
    }
}
