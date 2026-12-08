using Microsoft.AspNetCore.Identity;
using Pizzaria.Application.Common;
using Pizzaria.Domain.Users;

namespace Pizzaria.Infrastructure.Security;

/// <summary>Usa o PasswordHasher do ASP.NET Core Identity (PBKDF2 com salt e iterações) — RNF-003.</summary>
public sealed class IdentityPasswordHasher : IPasswordHasher
{
    private static readonly PasswordHasher<User> Hasher = new();
    private static readonly User Dummy = new();

    public string Hash(string password) => Hasher.HashPassword(Dummy, password);

    public bool Verify(string hash, string password) =>
        !string.IsNullOrEmpty(hash) && Hasher.VerifyHashedPassword(Dummy, hash, password) != PasswordVerificationResult.Failed;
}
