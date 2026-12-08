using Microsoft.AspNetCore.Diagnostics;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Pizzaria.Application.Common;
using Pizzaria.Domain.Common;

namespace Pizzaria.Api.Errors;

/// <summary>Converte exceções em respostas Problem Details consistentes (RNF-005).</summary>
public sealed class GlobalExceptionHandler(IProblemDetailsService problemDetails, ILogger<GlobalExceptionHandler> logger) : IExceptionHandler
{
    public async ValueTask<bool> TryHandleAsync(HttpContext context, Exception exception, CancellationToken ct)
    {
        var (status, title, errors) = exception switch
        {
            NotFoundException e => (StatusCodes.Status404NotFound, e.Message, null),
            ForbiddenAccessException e => (StatusCodes.Status403Forbidden, e.Message, null),
            UnauthorizedException e => (StatusCodes.Status401Unauthorized, e.Message, null),
            ConflictException e => (StatusCodes.Status409Conflict, e.Message, null),
            DbUpdateConcurrencyException => (StatusCodes.Status409Conflict, "O registro foi alterado por outra pessoa. Atualize e tente novamente.", null),
            BusinessRuleException e => (StatusCodes.Status422UnprocessableEntity, e.Message, e.Errors),
            DomainException e => (StatusCodes.Status422UnprocessableEntity, e.Message, (IReadOnlyList<string>?)[e.Message]),
            BadHttpRequestException e => (e.StatusCode, "Requisição inválida.", null),
            _ => (StatusCodes.Status500InternalServerError, "Ocorreu um erro inesperado.", null)
        };

        if (status >= 500) logger.LogError(exception, "Erro não tratado em {Path}", context.Request.Path);
        else logger.LogInformation("Requisição recusada ({Status}): {Message}", status, exception.Message);

        context.Response.StatusCode = status;
        var problem = new ProblemDetails { Status = status, Title = title, Instance = context.Request.Path };
        if (errors is not null) problem.Extensions["errors"] = errors;
        return await problemDetails.TryWriteAsync(new ProblemDetailsContext { HttpContext = context, ProblemDetails = problem, Exception = exception });
    }
}
