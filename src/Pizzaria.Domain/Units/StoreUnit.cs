using Pizzaria.Domain.Common;

namespace Pizzaria.Domain.Units;

/// <summary>Identidade e configurações globais da empresa (registro único).</summary>
public class BusinessSettings : Entity
{
    public string TradeName { get; set; } = "";
    public string? LegalName { get; set; }
    public string? LogoUrl { get; set; }
    public string? Phone { get; set; }
    public string? Email { get; set; }
    public DateTime UpdatedAt { get; set; }
}

/// <summary>Unidade operacional (filial) da única empresa do sistema.</summary>
public class StoreUnit : Entity
{
    public string Name { get; set; } = "";
    public string Code { get; set; } = "";
    public string Phone { get; set; } = "";
    public Address Address { get; set; } = new();
    public string TimeZoneId { get; set; } = "America/Sao_Paulo";

    public bool IsActive { get; set; } = true;
    public bool IsAcceptingOrders { get; set; } = true;
    public bool OffersDelivery { get; set; } = true;
    public bool OffersPickup { get; set; } = true;

    /// <summary>Taxa padrão; a área de entrega pode sobrescrever.</summary>
    public decimal DeliveryFee { get; set; }
    public decimal MinimumOrderValue { get; set; }
    public int EstimatedPrepMinutes { get; set; } = 30;
    public int EstimatedDeliveryMinutes { get; set; } = 30;

    public bool AcceptsOnlinePayment { get; set; } = true;
    public bool AcceptsCashOnSite { get; set; } = true;
    public bool AcceptsCardOnSite { get; set; } = true;

    public DateTime CreatedAt { get; set; }

    public List<StoreHours> Hours { get; set; } = [];
    public List<DeliveryArea> DeliveryAreas { get; set; } = [];

    public bool AcceptsPaymentMethod(PaymentMethod method) => method switch
    {
        PaymentMethod.Online => AcceptsOnlinePayment,
        PaymentMethod.CashOnSite => AcceptsCashOnSite,
        PaymentMethod.CardOnSite => AcceptsCardOnSite,
        _ => false
    };

    public bool OffersFulfillment(FulfillmentType type) =>
        type == FulfillmentType.Delivery ? OffersDelivery : OffersPickup;

    /// <summary>
    /// Verifica o horário de funcionamento no fuso da unidade. Janelas em que o fechamento é
    /// menor ou igual à abertura atravessam a meia-noite (abertura == fechamento significa 24h).
    /// </summary>
    public bool IsOpenAt(DateTime utcNow)
    {
        var tz = ResolveTimeZone(TimeZoneId);
        var local = TimeZoneInfo.ConvertTimeFromUtc(DateTime.SpecifyKind(utcNow, DateTimeKind.Utc), tz);
        var time = TimeOnly.FromDateTime(local);
        var today = local.DayOfWeek;
        var yesterday = today == DayOfWeek.Sunday ? DayOfWeek.Saturday : today - 1;

        foreach (var h in Hours.Where(h => !h.IsClosed))
        {
            var crossesMidnight = h.CloseTime <= h.OpenTime;
            if (h.DayOfWeek == today)
            {
                if (!crossesMidnight && time >= h.OpenTime && time < h.CloseTime) return true;
                if (crossesMidnight && time >= h.OpenTime) return true;
            }
            if (h.DayOfWeek == yesterday && crossesMidnight && time < h.CloseTime) return true;
        }
        return false;
    }

    private static TimeZoneInfo ResolveTimeZone(string id)
    {
        try { return TimeZoneInfo.FindSystemTimeZoneById(id); }
        catch (TimeZoneNotFoundException) { return TimeZoneInfo.Utc; }
    }
}

public class StoreHours : Entity
{
    public Guid StoreUnitId { get; set; }
    public DayOfWeek DayOfWeek { get; set; }
    public TimeOnly OpenTime { get; set; }
    public TimeOnly CloseTime { get; set; }
    public bool IsClosed { get; set; }
}

/// <summary>
/// Área de entrega por bairro e/ou faixa de CEP. Sem geolocalização no MVP:
/// o endereço é atendido se o bairro normalizado coincidir ou o CEP estiver na faixa.
/// </summary>
public class DeliveryArea : Entity
{
    public Guid StoreUnitId { get; set; }
    public string Name { get; set; } = "";
    public string? Neighborhood { get; set; }
    public string? ZipCodeStart { get; set; }
    public string? ZipCodeEnd { get; set; }
    /// <summary>Taxa específica da área; nula usa a taxa padrão da unidade.</summary>
    public decimal? Fee { get; set; }
    /// <summary>Pedido mínimo específico; nulo usa o da unidade.</summary>
    public decimal? MinimumOrderValue { get; set; }
    public bool IsActive { get; set; } = true;

    public bool Matches(string? zipCode, string? neighborhood)
    {
        if (!IsActive) return false;

        if (!string.IsNullOrWhiteSpace(Neighborhood) && !string.IsNullOrWhiteSpace(neighborhood) &&
            Address.NormalizeText(Neighborhood) == Address.NormalizeText(neighborhood))
            return true;

        var zip = Address.NormalizeZip(zipCode);
        if (zip.Length == 8 && !string.IsNullOrEmpty(ZipCodeStart))
        {
            var start = Address.NormalizeZip(ZipCodeStart);
            var end = string.IsNullOrEmpty(ZipCodeEnd) ? start : Address.NormalizeZip(ZipCodeEnd);
            return string.CompareOrdinal(zip, start) >= 0 && string.CompareOrdinal(zip, end) <= 0;
        }
        return false;
    }
}
