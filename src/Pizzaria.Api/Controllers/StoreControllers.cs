using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Pizzaria.Api.Security;
using Pizzaria.Application.Common;
using Pizzaria.Application.Features.Auth;
using Pizzaria.Application.Features.Cart;
using Pizzaria.Application.Features.Customers;
using Pizzaria.Application.Features.Orders;
using Pizzaria.Application.Features.Storefront;
using Pizzaria.Domain.Common;

namespace Pizzaria.Api.Controllers;

[ApiController]
[Produces("application/json")]
public abstract class ApiControllerBase : ControllerBase;

/// <summary>Autenticação de clientes e funcionários.</summary>
[Route("api/v1/auth")]
[EnableRateLimiting(RateLimitPolicies.Auth)]
public sealed class AuthController(AuthService auth) : ApiControllerBase
{
    [HttpPost("register")]
    public Task<AuthResponse> Register(RegisterRequest request, CancellationToken ct) => auth.RegisterCustomerAsync(request, ct);

    [HttpPost("login")]
    public Task<AuthResponse> Login(LoginRequest request, CancellationToken ct) => auth.LoginAsync(request, ct);

    [HttpPost("refresh")]
    public Task<AuthResponse> Refresh(RefreshRequest request, CancellationToken ct) => auth.RefreshAsync(request, ct);

    [HttpPost("logout")]
    public async Task<IActionResult> Logout(RefreshRequest request, CancellationToken ct)
    {
        await auth.LogoutAsync(request, ct);
        return NoContent();
    }

    [HttpPost("forgot-password")]
    public async Task<IActionResult> ForgotPassword(ForgotPasswordRequest request, CancellationToken ct)
    {
        await auth.ForgotPasswordAsync(request, ct);
        return Accepted();
    }

    [HttpPost("reset-password")]
    public async Task<IActionResult> ResetPassword(ResetPasswordRequest request, CancellationToken ct)
    {
        await auth.ResetPasswordAsync(request, ct);
        return NoContent();
    }

    [Authorize, HttpGet("me"), DisableRateLimiting]
    public Task<CurrentUserDto> Me(CancellationToken ct) => auth.GetCurrentAsync(ct);
}

/// <summary>Consultas públicas da loja: unidades, elegibilidade de entrega e cardápio por unidade.</summary>
[Route("api/v1/units")]
public sealed class UnitsController(StorefrontService store) : ApiControllerBase
{
    [HttpGet]
    public Task<IReadOnlyList<UnitPublicDto>> List([FromQuery] FulfillmentType? fulfillment, CancellationToken ct) =>
        store.ListUnitsAsync(fulfillment, ct);

    [HttpGet("{id:guid}")]
    public Task<UnitPublicDto> Get(Guid id, CancellationToken ct) => store.GetUnitAsync(id, ct);

    [HttpGet("{id:guid}/catalog")]
    public Task<UnitCatalogDto> Catalog(Guid id, CancellationToken ct) => store.GetCatalogAsync(id, ct);

    /// <summary>Unidades que entregam no endereço informado (enviado no corpo para não expor dados na URL).</summary>
    [HttpPost("delivery-eligibility")]
    public Task<IReadOnlyList<EligibleUnitDto>> DeliveryEligibility(DeliveryEligibilityRequest request, CancellationToken ct) =>
        store.FindDeliveryUnitsAsync(request, ct);

    /// <summary>Endereço do CEP e unidades que entregam nele (CEP no corpo, não na URL). Limitado por IP: consulta um serviço externo.</summary>
    [HttpPost("zip-lookup")]
    [EnableRateLimiting(RateLimitPolicies.ZipLookup)]
    public Task<ZipLookupDto> ZipLookup(ZipLookupRequest request, CancellationToken ct) => store.LookupZipAsync(request, ct);
}

[Route("api/v1/cart")]
public sealed class CartController(CartPricingService pricing) : ApiControllerBase
{
    /// <summary>Valida o carrinho e calcula preços, descontos e taxas no backend.</summary>
    [HttpPost("quote")]
    public Task<QuoteDto> Quote(CartRequest request, CancellationToken ct) => pricing.QuoteAsync(request, ct);
}

/// <summary>Dados do próprio cliente.</summary>
[Route("api/v1/me")]
[Authorize(Policy = Policies.Customer)]
public sealed class MeController(CustomerService customers, OrderService orders) : ApiControllerBase
{
    [HttpPut("profile")]
    public async Task<IActionResult> UpdateProfile(UpdateProfileRequest request, CancellationToken ct)
    {
        await customers.UpdateProfileAsync(request, ct);
        return NoContent();
    }

    [HttpGet("addresses")]
    public Task<IReadOnlyList<CustomerAddressDto>> Addresses(CancellationToken ct) => customers.ListAddressesAsync(ct);

    [HttpPost("addresses")]
    public Task<CustomerAddressDto> CreateAddress(SaveAddressRequest request, CancellationToken ct) => customers.CreateAddressAsync(request, ct);

    [HttpPut("addresses/{id:guid}")]
    public Task<CustomerAddressDto> UpdateAddress(Guid id, SaveAddressRequest request, CancellationToken ct) => customers.UpdateAddressAsync(id, request, ct);

    [HttpDelete("addresses/{id:guid}")]
    public async Task<IActionResult> DeleteAddress(Guid id, CancellationToken ct)
    {
        await customers.DeleteAddressAsync(id, ct);
        return NoContent();
    }

    [HttpGet("orders")]
    public Task<PagedResult<OrderSummaryDto>> Orders([FromQuery] PageRequest page, CancellationToken ct) => orders.ListMineAsync(page, ct);
}

/// <summary>Checkout, consulta e operação de pedidos.</summary>
[Route("api/v1/orders")]
[Authorize]
public sealed class OrdersController(OrderService orders, PaymentService payments) : ApiControllerBase
{
    [HttpPost, Authorize(Policy = Policies.Customer)]
    public async Task<ActionResult<OrderDetailDto>> Checkout(CheckoutRequest request, CancellationToken ct)
    {
        var order = await orders.CheckoutAsync(request, ct);
        return CreatedAtAction(nameof(Get), new { id = order.Id }, order);
    }

    /// <summary>Lista pedidos das unidades autorizadas (funcionários), com filtros por unidade, data e status.</summary>
    [HttpGet, Authorize(Policy = Policies.Staff)]
    public Task<PagedResult<OrderSummaryDto>> List([FromQuery] OrderFilter filter, CancellationToken ct) => orders.ListForStaffAsync(filter, ct);

    [HttpGet("{id:guid}")]
    public Task<OrderDetailDto> Get(Guid id, CancellationToken ct) => orders.GetAsync(id, ct);

    [HttpPost("{id:guid}/status")]
    public Task<OrderDetailDto> ChangeStatus(Guid id, ChangeStatusRequest request, CancellationToken ct) => orders.ChangeStatusAsync(id, request, ct);

    /// <summary>Nova tentativa de pagamento online (após recusa).</summary>
    [HttpPost("{id:guid}/payments"), Authorize(Policy = Policies.Customer)]
    public Task<OrderDetailDto> RetryPayment(Guid id, RetryPaymentRequest request, CancellationToken ct) => payments.RetryAsync(id, request, ct);

    /// <summary>Consulta o gateway para atualizar um pagamento pendente (alternativa ao webhook).</summary>
    [HttpPost("{id:guid}/payments/sync")]
    public Task<OrderDetailDto> SyncPayment(Guid id, CancellationToken ct) => payments.SyncAsync(id, ct);

    [HttpPost("{id:guid}/payments/confirm-on-site"), Authorize(Policy = Policies.Staff)]
    public Task<OrderDetailDto> ConfirmOnSite(Guid id, CancellationToken ct) => orders.ConfirmOnSitePaymentAsync(id, ct);
}

/// <summary>Notificações dos provedores de pagamento.</summary>
[Route("api/v1/payments/webhooks")]
[AllowAnonymous]
[EnableRateLimiting(RateLimitPolicies.Webhooks)]
public sealed class PaymentWebhooksController(PaymentService payments) : ApiControllerBase
{
    private const int MaxBodyBytes = 64 * 1024;

    [HttpPost("{provider}")]
    [RequestSizeLimit(MaxBodyBytes)]
    public async Task<IActionResult> Receive(string provider, CancellationToken ct)
    {
        using var reader = new StreamReader(Request.Body);
        var body = await reader.ReadToEndAsync(ct);
        var headers = Request.Headers.ToDictionary(h => h.Key, h => h.Value.ToString(), StringComparer.OrdinalIgnoreCase);
        var result = await payments.ProcessWebhookAsync(provider, headers, body, ct);
        return Ok(result);
    }
}

public static class RateLimitPolicies
{
    public const string Auth = "auth";
    public const string Webhooks = "webhooks";
    public const string ZipLookup = "zip-lookup";
}
