using System.Collections.Concurrent;
using Microsoft.Extensions.Logging;
using Pizzaria.Application.Common;

namespace Pizzaria.Infrastructure.Email;

public sealed record DevMailMessage(DateTime SentAt, string To, string Subject, string Body);

/// <summary>Caixa de saída em memória para desenvolvimento (evita registrar tokens em logs).</summary>
public sealed class DevMailbox
{
    private readonly ConcurrentQueue<DevMailMessage> _messages = new();

    public void Add(DevMailMessage message)
    {
        _messages.Enqueue(message);
        while (_messages.Count > 50 && _messages.TryDequeue(out _)) { }
    }

    public IReadOnlyList<DevMailMessage> List() => _messages.Reverse().ToList();
}

public sealed class DevEmailSender(DevMailbox mailbox, TimeProvider clock) : IAccountEmailSender
{
    public Task SendPasswordResetAsync(string email, string name, string resetToken, CancellationToken ct)
    {
        mailbox.Add(new DevMailMessage(clock.GetUtcNow().UtcDateTime, email, "Recuperação de senha",
            $"Olá, {name}. Use o código abaixo para redefinir sua senha (válido por tempo limitado):\n{resetToken}\n" +
            $"Link: /recuperar-senha?email={Uri.EscapeDataString(email)}&token={Uri.EscapeDataString(resetToken)}"));
        return Task.CompletedTask;
    }
}

/// <summary>
/// Placeholder para ambientes publicados enquanto não houver provedor de e-mail (SMTP/serviço transacional).
/// Não registra o token.
/// </summary>
public sealed class NotConfiguredEmailSender(ILogger<NotConfiguredEmailSender> logger) : IAccountEmailSender
{
    public Task SendPasswordResetAsync(string email, string name, string resetToken, CancellationToken ct)
    {
        logger.LogWarning("Envio de e-mail não configurado: solicitação de recuperação de senha não pôde ser entregue.");
        return Task.CompletedTask;
    }
}
