import { HttpErrorResponse } from '@angular/common/http';

/** Extrai mensagens legíveis de respostas Problem Details da API. */
export function errorMessages(error: unknown): string[] {
  if (!(error instanceof HttpErrorResponse)) return ['Ocorreu um erro inesperado.'];
  if (error.status === 0) return ['Não foi possível conectar ao servidor.'];
  const body = error.error;
  if (body && typeof body === 'object') {
    const errors = body.errors;
    if (Array.isArray(errors) && errors.length) {
      return body.title && !errors.includes(body.title) && errors.length > 1 ? [body.title, ...errors] : errors;
    }
    if (errors && typeof errors === 'object') {
      return Object.values(errors as Record<string, string[]>).flat();
    }
    if (body.title) return [body.title];
  }
  if (error.status === 403) return ['Você não tem permissão para esta ação.'];
  if (error.status === 429) return ['Muitas tentativas. Aguarde um instante.'];
  return ['Ocorreu um erro inesperado.'];
}

export function errorMessage(error: unknown): string {
  return errorMessages(error).join(' ');
}
