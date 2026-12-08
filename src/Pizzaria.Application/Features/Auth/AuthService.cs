using System.ComponentModel.DataAnnotations;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using Pizzaria.Application.Common;
using Pizzaria.Domain.Common;
using Pizzaria.Domain.Users;

namespace Pizzaria.Application.Features.Auth;

public sealed class RegisterRequest
{
    [Required, MaxLength(120)] public string Name { get; set; } = "";
    [Required, EmailAddress, MaxLength(200)] public string Email { get; set; } = "";
    [MaxLength(30)] public string? Phone { get; set; }
    [Required, MinLength(8), MaxLength(100)] public string Password { get; set; } = "";
}

public sealed class LoginRequest
{
    [Required, EmailAddress] public string Email { get; set; } = "";
    [Required] public string Password { get; set; } = "";
}

public sealed class RefreshRequest
{
    [Required] public string RefreshToken { get; set; } = "";
}

public sealed class ForgotPasswordRequest
{
    [Required, EmailAddress] public string Email { get; set; } = "";
}

public sealed class ResetPasswordRequest
{
    [Required, EmailAddress] public string Email { get; set; } = "";
    [Required] public string Token { get; set; } = "";
    [Required, MinLength(8), MaxLength(100)] public string NewPassword { get; set; } = "";
}

public sealed record UnitRefDto(Guid Id, string Name, string Code);

public sealed record CurrentUserDto(Guid Id, string Name, string Email, string? Phone, UserRole Role, bool AllUnits, IReadOnlyList<UnitRefDto> Units);

public sealed record AuthResponse(string AccessToken, DateTime AccessTokenExpiresAt, string RefreshToken, CurrentUserDto User);

public sealed class AuthOptions
{
    public const string Section = "Auth";
    public int RefreshTokenDays { get; set; } = 7;
    public int PasswordResetMinutes { get; set; } = 60;
}

public sealed class AuthService(
    IAppDbContext db,
    IPasswordHasher hasher,
    ITokenService tokens,
    IAccountEmailSender emailSender,
    ICurrentUser currentUser,
    Microsoft.Extensions.Options.IOptions<AuthOptions> options,
    TimeProvider clock,
    ILogger<AuthService> logger)
{
    private DateTime Now => clock.GetUtcNow().UtcDateTime;
    private const string InvalidCredentials = "E-mail ou senha inválidos.";

    public async Task<AuthResponse> RegisterCustomerAsync(RegisterRequest request, CancellationToken ct)
    {
        var normalized = User.Normalize(request.Email);
        if (await db.Users.AnyAsync(u => u.NormalizedEmail == normalized, ct))
            throw new ConflictException("Já existe uma conta com este e-mail.");

        var user = new User
        {
            Name = request.Name.Trim(),
            Email = request.Email.Trim(),
            NormalizedEmail = normalized,
            Phone = request.Phone?.Trim(),
            Role = UserRole.Customer,
            CreatedAt = Now
        };
        user.PasswordHash = hasher.Hash(request.Password);
        db.Users.Add(user);
        await db.SaveChangesAsync(ct);
        return await IssueTokensAsync(user, ct);
    }

    public async Task<AuthResponse> LoginAsync(LoginRequest request, CancellationToken ct)
    {
        var normalized = User.Normalize(request.Email);
        var user = await db.Users.FirstOrDefaultAsync(u => u.NormalizedEmail == normalized, ct);
        if (user is null || !user.IsActive || !hasher.Verify(user.PasswordHash, request.Password))
        {
            logger.LogWarning("Falha de login");
            throw new UnauthorizedException(InvalidCredentials);
        }
        return await IssueTokensAsync(user, ct);
    }

    /// <summary>Rotaciona o refresh token: o token usado é revogado e um novo é emitido.</summary>
    public async Task<AuthResponse> RefreshAsync(RefreshRequest request, CancellationToken ct)
    {
        var hash = tokens.HashOpaqueToken(request.RefreshToken);
        var stored = await db.RefreshTokens.FirstOrDefaultAsync(t => t.TokenHash == hash, ct);
        if (stored is null || !stored.IsActive(Now)) throw new UnauthorizedException("Sessão expirada. Entre novamente.");

        var user = await db.Users.FirstOrDefaultAsync(u => u.Id == stored.UserId && u.IsActive, ct)
                   ?? throw new UnauthorizedException("Sessão expirada. Entre novamente.");
        stored.RevokedAt = Now;
        return await IssueTokensAsync(user, ct);
    }

    public async Task LogoutAsync(RefreshRequest request, CancellationToken ct)
    {
        var hash = tokens.HashOpaqueToken(request.RefreshToken);
        var stored = await db.RefreshTokens.FirstOrDefaultAsync(t => t.TokenHash == hash, ct);
        if (stored is { RevokedAt: null })
        {
            stored.RevokedAt = Now;
            await db.SaveChangesAsync(ct);
        }
    }

    /// <summary>Sempre responde da mesma forma para não revelar se o e-mail existe.</summary>
    public async Task ForgotPasswordAsync(ForgotPasswordRequest request, CancellationToken ct)
    {
        var normalized = User.Normalize(request.Email);
        var user = await db.Users.FirstOrDefaultAsync(u => u.NormalizedEmail == normalized && u.IsActive, ct);
        if (user is null) return;

        var (token, hash) = tokens.CreateOpaqueToken();
        user.PasswordResetTokenHash = hash;
        user.PasswordResetExpiresAt = Now.AddMinutes(options.Value.PasswordResetMinutes);
        await db.SaveChangesAsync(ct);
        await emailSender.SendPasswordResetAsync(user.Email, user.Name, token, ct);
    }

    public async Task ResetPasswordAsync(ResetPasswordRequest request, CancellationToken ct)
    {
        var normalized = User.Normalize(request.Email);
        var user = await db.Users.FirstOrDefaultAsync(u => u.NormalizedEmail == normalized && u.IsActive, ct);
        var hash = tokens.HashOpaqueToken(request.Token);
        if (user is null || user.PasswordResetTokenHash != hash || user.PasswordResetExpiresAt is null || user.PasswordResetExpiresAt < Now)
            throw new BusinessRuleException("Link de recuperação inválido ou expirado.");

        user.PasswordHash = hasher.Hash(request.NewPassword);
        user.PasswordResetTokenHash = null;
        user.PasswordResetExpiresAt = null;
        // Encerra sessões existentes após troca de senha.
        await db.RefreshTokens.Where(t => t.UserId == user.Id && t.RevokedAt == null)
            .ForEachAsync(t => t.RevokedAt = Now, ct);
        await db.SaveChangesAsync(ct);
    }

    public async Task<CurrentUserDto> GetCurrentAsync(CancellationToken ct)
    {
        var userId = currentUser.RequireUserId();
        var user = await db.Users.AsNoTracking().FirstOrDefaultAsync(u => u.Id == userId && u.IsActive, ct)
                   ?? throw new UnauthorizedException();
        return await ToDtoAsync(user, ct);
    }

    private async Task<CurrentUserDto> ToDtoAsync(User user, CancellationToken ct)
    {
        IReadOnlyList<UnitRefDto> units = [];
        var allUnits = user.Role == UserRole.OwnerAdmin;
        if (allUnits)
        {
            units = await db.StoreUnits.AsNoTracking().OrderBy(u => u.Name).Select(u => new UnitRefDto(u.Id, u.Name, u.Code)).ToListAsync(ct);
        }
        else if (user.Role != UserRole.Customer)
        {
            units = await (from link in db.UserStoreUnits
                           where link.UserId == user.Id
                           join u in db.StoreUnits on link.StoreUnitId equals u.Id
                           orderby u.Name
                           select new UnitRefDto(u.Id, u.Name, u.Code)).ToListAsync(ct);
        }
        return new CurrentUserDto(user.Id, user.Name, user.Email, user.Phone, user.Role, allUnits, units);
    }

    private async Task<AuthResponse> IssueTokensAsync(User user, CancellationToken ct)
    {
        var access = tokens.CreateAccessToken(user);
        var (refresh, refreshHash) = tokens.CreateOpaqueToken();
        db.RefreshTokens.Add(new RefreshToken
        {
            UserId = user.Id,
            TokenHash = refreshHash,
            CreatedAt = Now,
            ExpiresAt = Now.AddDays(options.Value.RefreshTokenDays)
        });
        await db.SaveChangesAsync(ct);
        return new AuthResponse(access.Token, access.ExpiresAt, refresh, await ToDtoAsync(user, ct));
    }
}
