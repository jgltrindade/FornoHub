import { HttpErrorResponse, HttpInterceptorFn, HttpRequest } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, switchMap, throwError } from 'rxjs';
import { AuthService } from './auth.service';

const withToken = (req: HttpRequest<unknown>, token: string | null) =>
  token ? req.clone({ setHeaders: { Authorization: `Bearer ${token}` } }) : req;

/** Anexa o token às chamadas da API e tenta renovar a sessão uma vez em caso de 401. */
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const auth = inject(AuthService);
  if (!req.url.startsWith('/api/')) return next(req);
  const isAuthCall = req.url.startsWith('/api/v1/auth/') && !req.url.endsWith('/me');

  return next(withToken(req, auth.accessToken)).pipe(
    catchError((error: unknown) => {
      if (!(error instanceof HttpErrorResponse) || error.status !== 401 || isAuthCall || !auth.refreshToken) {
        return throwError(() => error);
      }
      return auth.refresh().pipe(
        switchMap(res => next(withToken(req, res.accessToken))),
        catchError(refreshError => {
          void auth.logout(false);
          return throwError(() => refreshError);
        })
      );
    })
  );
};
