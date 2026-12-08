using Pizzaria.Domain.Common;
using Pizzaria.Domain.Units;

namespace Pizzaria.UnitTests;

public class StoreUnitTests
{
    // 2026-12-09 é quarta-feira. America/Sao_Paulo = UTC-3.
    private static DateTime LocalToUtc(int day, int hour, int minute = 0) => new DateTime(2026, 12, day, hour, minute, 0, DateTimeKind.Utc).AddHours(3);

    private static StoreUnit Unit(params StoreHours[] hours)
    {
        var unit = new StoreUnit { TimeZoneId = "America/Sao_Paulo" };
        unit.Hours.AddRange(hours);
        return unit;
    }

    [Fact]
    public void Open_only_within_configured_window()
    {
        var unit = Unit(new StoreHours { DayOfWeek = DayOfWeek.Wednesday, OpenTime = new(11, 0), CloseTime = new(23, 0) });
        Assert.True(unit.IsOpenAt(LocalToUtc(9, 15)));
        Assert.False(unit.IsOpenAt(LocalToUtc(9, 10, 59)));
        Assert.False(unit.IsOpenAt(LocalToUtc(9, 23)));
        Assert.False(unit.IsOpenAt(LocalToUtc(10, 15))); // quinta sem horário
    }

    [Fact]
    public void Window_crossing_midnight_is_supported()
    {
        var unit = Unit(new StoreHours { DayOfWeek = DayOfWeek.Wednesday, OpenTime = new(18, 0), CloseTime = new(2, 0) });
        Assert.True(unit.IsOpenAt(LocalToUtc(9, 23, 30)));
        Assert.True(unit.IsOpenAt(LocalToUtc(10, 1, 30))); // madrugada de quinta
        Assert.False(unit.IsOpenAt(LocalToUtc(10, 2, 30)));
    }

    [Fact]
    public void Closed_day_is_respected()
    {
        var unit = Unit(new StoreHours { DayOfWeek = DayOfWeek.Wednesday, OpenTime = new(11, 0), CloseTime = new(23, 0), IsClosed = true });
        Assert.False(unit.IsOpenAt(LocalToUtc(9, 15)));
    }

    [Fact]
    public void Delivery_area_matches_neighborhood_ignoring_accents_and_case()
    {
        var area = new DeliveryArea { Neighborhood = "Jardim das Flôres" };
        Assert.True(area.Matches(null, "  jardim  das flores "));
        Assert.False(area.Matches(null, "Centro"));
    }

    [Fact]
    public void Delivery_area_matches_zip_range()
    {
        var area = new DeliveryArea { ZipCodeStart = "99010000", ZipCodeEnd = "99019999" };
        Assert.True(area.Matches("99015-123", null));
        Assert.False(area.Matches("99020-000", null));
        Assert.False(new DeliveryArea { ZipCodeStart = "99010000", IsActive = false }.Matches("99010000", null));
    }

    [Fact]
    public void Payment_methods_follow_unit_settings()
    {
        var unit = new StoreUnit { AcceptsOnlinePayment = true, AcceptsCashOnSite = false, AcceptsCardOnSite = true };
        Assert.True(unit.AcceptsPaymentMethod(PaymentMethod.Online));
        Assert.False(unit.AcceptsPaymentMethod(PaymentMethod.CashOnSite));
    }
}
