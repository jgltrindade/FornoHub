using System.Net;
using System.Text.RegularExpressions;
using Microsoft.Extensions.DependencyInjection;
using Pizzaria.Infrastructure.Email;
using Pizzaria.IntegrationTests.Infrastructure;

namespace Pizzaria.IntegrationTests;

public class AuthTests(ApiFactory factory) : IClassFixture<ApiFactory>
{
    [Fact]
    public async Task Customer_can_register_login_refresh_and_logout()
    {
        var client = factory.CreateClient();
        var registered = await (await client.PostJsonAsync("/api/v1/auth/register",
            new { name = "Nova Cliente", email = "nova@example.test", password = "Senha@123" })).ReadJsonAsync(HttpStatusCode.OK);
        Assert.Equal("Customer", registered.GetProperty("user").Str("role"));

        var duplicate = await client.PostJsonAsync("/api/v1/auth/register", new { name = "X", email = "NOVA@example.test", password = "Senha@123" });
        Assert.Equal(HttpStatusCode.Conflict, duplicate.StatusCode);

        var wrong = await client.PostJsonAsync("/api/v1/auth/login", new { email = "nova@example.test", password = "errada123" });
        Assert.Equal(HttpStatusCode.Unauthorized, wrong.StatusCode);

        var refreshToken = registered.Str("refreshToken");
        var refreshed = await (await client.PostJsonAsync("/api/v1/auth/refresh", new { refreshToken })).ReadJsonAsync(HttpStatusCode.OK);
        // Token rotacionado: o antigo não pode ser reutilizado.
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.PostJsonAsync("/api/v1/auth/refresh", new { refreshToken })).StatusCode);

        Assert.Equal(HttpStatusCode.NoContent, (await client.PostJsonAsync("/api/v1/auth/logout", new { refreshToken = refreshed.Str("refreshToken") })).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized,
            (await client.PostJsonAsync("/api/v1/auth/refresh", new { refreshToken = refreshed.Str("refreshToken") })).StatusCode);
    }

    [Fact]
    public async Task Password_can_be_reset_with_emailed_token()
    {
        var client = factory.CreateClient();
        await client.PostJsonAsync("/api/v1/auth/register", new { name = "Reset", email = "reset@example.test", password = "Senha@123" });
        Assert.Equal(HttpStatusCode.Accepted, (await client.PostJsonAsync("/api/v1/auth/forgot-password", new { email = "reset@example.test" })).StatusCode);
        Assert.Equal(HttpStatusCode.Accepted, (await client.PostJsonAsync("/api/v1/auth/forgot-password", new { email = "naoexiste@example.test" })).StatusCode);

        var mail = factory.Services.GetRequiredService<DevMailbox>().List().First(m => m.To == "reset@example.test");
        var token = Regex.Match(mail.Body, @"token=([^\s&]+)").Groups[1].Value;

        Assert.Equal(HttpStatusCode.UnprocessableEntity,
            (await client.PostJsonAsync("/api/v1/auth/reset-password", new { email = "reset@example.test", token = "errado", newPassword = "Nova@1234" })).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent,
            (await client.PostJsonAsync("/api/v1/auth/reset-password", new { email = "reset@example.test", token = Uri.UnescapeDataString(token), newPassword = "Nova@1234" })).StatusCode);
        Assert.Equal(HttpStatusCode.OK,
            (await client.PostJsonAsync("/api/v1/auth/login", new { email = "reset@example.test", password = "Nova@1234" })).StatusCode);
    }

    [Fact]
    public async Task Staff_profile_lists_only_linked_units()
    {
        var admin = await (await (await factory.ClientForAsync(Emails.Admin)).GetAsync("/api/v1/auth/me")).ReadJsonAsync(HttpStatusCode.OK);
        Assert.True(admin.GetProperty("allUnits").GetBoolean());
        Assert.Equal(2, admin.GetProperty("units").GetArrayLength());

        var attendant = await (await (await factory.ClientForAsync(Emails.AttendantCentro)).GetAsync("/api/v1/auth/me")).ReadJsonAsync(HttpStatusCode.OK);
        Assert.Equal("CENTRO", Assert.Single(attendant.GetProperty("units").EnumerateArray()).Str("code"));
    }

    [Fact]
    public async Task Invalid_input_returns_validation_problem()
    {
        var response = await factory.CreateClient().PostJsonAsync("/api/v1/auth/register", new { name = "", email = "invalido", password = "1" });
        var problem = await response.ReadJsonAsync(HttpStatusCode.BadRequest);
        Assert.True(problem.TryGetProperty("errors", out _));
    }
}
