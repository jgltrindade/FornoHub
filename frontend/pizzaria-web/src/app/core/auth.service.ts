import { HttpClient } from '@angular/common/http';
import { computed, inject, Injectable, signal } from '@angular/core';
import { Router } from '@angular/router';
import { firstValueFrom, Observable, shareReplay, tap, finalize } from 'rxjs';
import { AuthResponse, CurrentUser, UserRole } from './models';

interface Session { accessToken: string; accessTokenExpiresAt: string; refreshToken: string; user: CurrentUser; }

const STORAGE_KEY = 'fornohub.session';
export const STAFF_ROLES: UserRole[] = ['OwnerAdmin', 'UnitManager', 'Attendant', 'Kitchen', 'Courier'];

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly session = signal<Session | null>(this.load());
  private refreshing$: Observable<AuthResponse> | null = null;

  readonly user = computed(() => this.session()?.user ?? null);
  readonly isLoggedIn = computed(() => this.session() !== null);
  readonly isCustomer = computed(() => this.user()?.role === 'Customer');
  readonly isStaff = computed(() => !!this.user() && STAFF_ROLES.includes(this.user()!.role));
  readonly isAdmin = computed(() => this.user()?.role === 'OwnerAdmin');
  readonly canManage = computed(() => ['OwnerAdmin', 'UnitManager'].includes(this.user()?.role ?? ''));

  get accessToken(): string | null { return this.session()?.accessToken ?? null; }
  get refreshToken(): string | null { return this.session()?.refreshToken ?? null; }

  hasRole(...roles: UserRole[]): boolean {
    const role = this.user()?.role;
    return !!role && roles.includes(role);
  }

  async login(email: string, password: string): Promise<CurrentUser> {
    const res = await firstValueFrom(this.http.post<AuthResponse>('/api/v1/auth/login', { email, password }));
    this.store(res);
    return res.user;
  }

  async register(data: { name: string; email: string; phone?: string; password: string }): Promise<CurrentUser> {
    const res = await firstValueFrom(this.http.post<AuthResponse>('/api/v1/auth/register', data));
    this.store(res);
    return res.user;
  }

  forgotPassword(email: string) { return firstValueFrom(this.http.post('/api/v1/auth/forgot-password', { email })); }

  resetPassword(email: string, token: string, newPassword: string) {
    return firstValueFrom(this.http.post('/api/v1/auth/reset-password', { email, token, newPassword }));
  }

  /** Renova a sessão; chamadas concorrentes compartilham a mesma requisição. */
  refresh(): Observable<AuthResponse> {
    if (!this.refreshing$) {
      this.refreshing$ = this.http.post<AuthResponse>('/api/v1/auth/refresh', { refreshToken: this.refreshToken }).pipe(
        tap(res => this.store(res)),
        finalize(() => (this.refreshing$ = null)),
        shareReplay(1)
      );
    }
    return this.refreshing$;
  }

  async reloadProfile(): Promise<void> {
    const user = await firstValueFrom(this.http.get<CurrentUser>('/api/v1/auth/me'));
    const current = this.session();
    if (current) this.persist({ ...current, user });
  }

  async logout(redirect = true): Promise<void> {
    const token = this.refreshToken;
    this.persist(null);
    if (token) this.http.post('/api/v1/auth/logout', { refreshToken: token }).subscribe({ error: () => undefined });
    if (redirect) await this.router.navigateByUrl('/');
  }

  /** Destino padrão após login, conforme o perfil. */
  homeFor(user: CurrentUser): string {
    if (user.role === 'Customer') return '/';
    if (user.role === 'Kitchen' || user.role === 'Attendant' || user.role === 'Courier') return '/operacao';
    return '/admin';
  }

  private store(res: AuthResponse) {
    this.persist({ accessToken: res.accessToken, accessTokenExpiresAt: res.accessTokenExpiresAt, refreshToken: res.refreshToken, user: res.user });
  }

  private persist(session: Session | null) {
    this.session.set(session);
    if (session) localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
    else localStorage.removeItem(STORAGE_KEY);
  }

  private load(): Session | null {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? (JSON.parse(raw) as Session) : null;
    } catch {
      return null;
    }
  }
}
