using System.Buffers.Text;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.JsonWebTokens;
using Microsoft.IdentityModel.Tokens;
using Pizzaria.Application.Common;
using Pizzaria.Domain.Users;

namespace Pizzaria.Api.Security;

public sealed class JwtOptions
{
    public const string Section = "Jwt";
    public string Issuer { get; set; } = "pizzaria-api";
    public string Audience { get; set; } = "pizzaria-web";
    /// <summary>Chave HMAC com pelo menos 32 bytes. Configure por variável de ambiente/user-secrets.</summary>
    public string SigningKey { get; set; } = "";
    public int AccessTokenMinutes { get; set; } = 30;

    public SymmetricSecurityKey GetKey()
    {
        var bytes = Encoding.UTF8.GetBytes(SigningKey ?? "");
        if (bytes.Length < 32) throw new InvalidOperationException("Jwt:SigningKey deve ter pelo menos 32 bytes.");
        return new SymmetricSecurityKey(bytes);
    }
}

public static class AppClaims
{
    public const string Subject = "sub";
    public const string Name = "name";
    public const string Email = "email";
    public const string Role = "role";
}

/// <summary>Emite JWT com o relógio real do sistema, o mesmo usado na validação pelo JwtBearer.</summary>
public sealed class JwtTokenService(IOptions<JwtOptions> options) : ITokenService
{
    private static readonly JsonWebTokenHandler Handler = new();

    public AccessToken CreateAccessToken(User user)
    {
        var o = options.Value;
        var now = DateTime.UtcNow;
        var expires = now.AddMinutes(o.AccessTokenMinutes);
        var token = Handler.CreateToken(new SecurityTokenDescriptor
        {
            Issuer = o.Issuer,
            Audience = o.Audience,
            IssuedAt = now,
            NotBefore = now,
            Expires = expires,
            Subject = new ClaimsIdentity(
            [
                new Claim(AppClaims.Subject, user.Id.ToString()),
                new Claim(AppClaims.Name, user.Name),
                new Claim(AppClaims.Email, user.Email),
                new Claim(AppClaims.Role, user.Role.ToString())
            ]),
            SigningCredentials = new SigningCredentials(o.GetKey(), SecurityAlgorithms.HmacSha256)
        });
        return new AccessToken(token, expires);
    }

    public (string Token, string Hash) CreateOpaqueToken()
    {
        var token = Base64Url.EncodeToString(RandomNumberGenerator.GetBytes(32));
        return (token, HashOpaqueToken(token));
    }

    public string HashOpaqueToken(string token) =>
        Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(token)));
}
