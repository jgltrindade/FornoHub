using Microsoft.Extensions.DependencyInjection;
using Pizzaria.Application.Common;
using Pizzaria.Application.Features.Audit;
using Pizzaria.Application.Features.Auth;
using Pizzaria.Application.Features.Cart;
using Pizzaria.Application.Features.Catalog;
using Pizzaria.Application.Features.Combos;
using Pizzaria.Application.Features.Customers;
using Pizzaria.Application.Features.Dashboard;
using Pizzaria.Application.Features.Orders;
using Pizzaria.Application.Features.Promotions;
using Pizzaria.Application.Features.Storefront;
using Pizzaria.Application.Features.Units;
using Pizzaria.Application.Features.Users;
using Pizzaria.Domain.Pricing;

namespace Pizzaria.Application;

public static class DependencyInjection
{
    public static IServiceCollection AddApplication(this IServiceCollection services)
    {
        services.AddSingleton<IPizzaPricingPolicy, HighestFlavorPricePolicy>();
        services.AddScoped<UnitAccessService>();
        services.AddScoped<UnitCatalogLoader>();
        services.AddScoped<StorefrontService>();
        services.AddScoped<CartPricingService>();
        services.AddScoped<OrderReader>();
        services.AddScoped<OrderService>();
        services.AddScoped<PaymentService>();
        services.AddScoped<AuthService>();
        services.AddScoped<CustomerService>();
        services.AddScoped<UnitAdminService>();
        services.AddScoped<CatalogAdminService>();
        services.AddScoped<ComboService>();
        services.AddScoped<PromotionService>();
        services.AddScoped<UserAdminService>();
        services.AddScoped<DashboardService>();
        services.AddScoped<AuditService>();
        return services;
    }
}
