import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from './auth.service';
import { UserRole } from './models';

/** Protege rotas por perfil. A autorização real é sempre feita no backend. */
export function roleGuard(...roles: UserRole[]): CanActivateFn {
  return (_route, state) => {
    const auth = inject(AuthService);
    const router = inject(Router);
    if (!auth.isLoggedIn()) return router.createUrlTree(['/entrar'], { queryParams: { returnUrl: state.url } });
    if (roles.length && !auth.hasRole(...roles)) return router.createUrlTree(['/']);
    return true;
  };
}
