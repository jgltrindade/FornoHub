using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Pizzaria.Application.Common;
using Pizzaria.Application.Features.Auth;
using Pizzaria.Application.Features.Storefront;
using Pizzaria.Infrastructure.AddressLookup;
using Pizzaria.Application.Payments;
using Pizzaria.Infrastructure.Email;
using Pizzaria.Infrastructure.Payments;
using Pizzaria.Infrastructure.Persistence;
using Pizzaria.Infrastructure.Security;

namespace Pizzaria.Infrastructure;

public static class DependencyInjection
{
    public static IServiceCollection AddInfrastructure(this IServiceCollection services, IConfiguration config, IHostEnvironment env)
    {
        services.AddSingleton(TimeProvider.System);
        services.AddScoped<AuditSaveChangesInterceptor>();
        services.AddDbContext<AppDbContext>((sp, options) =>
        {
            var connection = config.GetConnectionString("Default")
                             ?? throw new InvalidOperationException("ConnectionStrings:Default não configurada.");
            options.UseSqlServer(connection, sql =>
            {
                sql.UseQuerySplittingBehavior(QuerySplittingBehavior.SplitQuery);
                sql.EnableRetryOnFailure(3);
            });
            options.AddInterceptors(sp.GetRequiredService<AuditSaveChangesInterceptor>());
        });
        services.AddScoped<IAppDbContext>(sp => sp.GetRequiredService<AppDbContext>());
        services.AddScoped<DbSeeder>();

        services.AddSingleton<IPasswordHasher, IdentityPasswordHasher>();
        services.Configure<AuthOptions>(config.GetSection(AuthOptions.Section));

        services.Configure<PaymentOptions>(config.GetSection(PaymentOptions.Section));
        services.Configure<FakeGatewayOptions>(config.GetSection(FakeGatewayOptions.Section));
        services.AddSingleton<FakePaymentGateway>();
        services.AddSingleton<IPaymentGateway>(sp => sp.GetRequiredService<FakePaymentGateway>());
        services.AddSingleton<IPaymentWebhookVerifier, FakeWebhookVerifier>();

        // CEP: diretório fictício da demonstração (dev, testes ou seed demo) e ViaCEP (fora dos testes).
        var demoZips = config.GetValue("AddressLookup:DemoDirectory", env.IsDevelopment() || env.IsEnvironment("Testing") || config.GetValue("Seed:DemoData", false));
        var viaCep = config.GetValue("AddressLookup:UseViaCep", !env.IsEnvironment("Testing"));
        services.AddHttpClient<ViaCepZipCodeLookup>(http =>
        {
            http.BaseAddress = new Uri(config.GetValue("AddressLookup:ViaCepBaseUrl", "https://viacep.com.br/")!);
            http.Timeout = TimeSpan.FromSeconds(4);
        });
        services.AddScoped<IZipCodeLookup>(sp => new CompositeZipCodeLookup([
            .. demoZips ? [new DemoZipCodeDirectory()] : Array.Empty<IZipCodeLookup>(),
            .. viaCep ? [sp.GetRequiredService<ViaCepZipCodeLookup>()] : Array.Empty<IZipCodeLookup>()
        ]));

        services.AddSingleton<DevMailbox>();
        if (env.IsDevelopment() || env.IsEnvironment("Testing"))
            services.AddScoped<IAccountEmailSender, DevEmailSender>();
        else
            services.AddScoped<IAccountEmailSender, NotConfiguredEmailSender>();

        return services;
    }
}
