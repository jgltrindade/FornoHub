import { Component, inject, input, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../core/auth.service';
import { DEMO_MODE } from '../core/demo-mode';
import { errorMessages } from '../core/http-errors';
import { UiService } from '../core/ui.service';

/** Aceita apenas caminhos internos como destino pós-login (evita redirecionamento aberto). */
function safeReturnUrl(url: string | undefined | null): string | null {
  return url && url.startsWith('/') && !url.startsWith('//') ? url : null;
}

@Component({
  selector: 'app-login-page',
  imports: [FormsModule, RouterLink],
  template: `
    <div class="container narrow stack">
      <h1>Entrar</h1>
      <form class="card stack" (ngSubmit)="submit()">
        <label class="field">E-mail<input type="email" [(ngModel)]="email" name="email" required autocomplete="username"></label>
        <label class="field">Senha<input type="password" [(ngModel)]="password" name="password" required autocomplete="current-password"></label>
        @for (e of errors(); track e) { <div class="alert error">{{ e }}</div> }
        <button class="btn primary" type="submit" [disabled]="busy()">{{ busy() ? 'Entrando…' : 'Entrar' }}</button>
        <div class="row between small">
          <a routerLink="/recuperar-senha">Esqueci minha senha</a>
          <a routerLink="/cadastro" [queryParams]="{ returnUrl: returnUrl() }">Criar conta</a>
        </div>
      </form>
      @if (demo) {
        <section class="card stack demo" aria-labelledby="demo-title">
          <div>
            <p class="eyebrow" id="demo-title">Demonstração · contas de teste</p>
            <p class="small muted">Os dados são fictícios e ficam salvos só neste navegador. Senha de todas: <code>{{ demoPassword }}</code></p>
          </div>
          <div class="demo-grid">
            @for (a of demoAccounts; track a.email) {
              <button type="button" class="btn ghost sm" (click)="useDemo(a.email)" [disabled]="busy()">
                <strong>{{ a.label }}</strong><span class="small muted">{{ a.hint }}</span>
              </button>
            }
          </div>
        </section>
      }
    </div>
  `,
  styles: `
    .narrow { max-width: 460px; }
    .demo-grid { display: grid; grid-template-columns: 1fr 1fr; gap: .5rem; }
    .demo-grid .btn { flex-direction: column; align-items: flex-start; gap: .1rem; height: auto; padding: .6rem .9rem; border-radius: 14px; text-align: left; }
  `
})
export class LoginPage {
  protected readonly demo = DEMO_MODE;
  protected readonly demoPassword = 'Demo@12345';
  protected readonly demoAccounts = [
    { label: 'Cliente', hint: 'Pedir e acompanhar', email: 'cliente@fornohub.local' },
    { label: 'Administrador', hint: 'Dashboard e cadastros', email: 'admin@fornohub.local' },
    { label: 'Cozinha Centro', hint: 'Fila do forno', email: 'cozinha.centro@fornohub.local' },
    { label: 'Atendente Centro', hint: 'Confirmar e despachar', email: 'atendente.centro@fornohub.local' },
    { label: 'Entregador Centro', hint: 'Saída e entrega', email: 'entregador.centro@fornohub.local' },
    { label: 'Gerente Filial', hint: 'Gestão da unidade', email: 'gerente.filial@fornohub.local' }
  ];

  useDemo(email: string) {
    this.email = email;
    this.password = this.demoPassword;
    void this.submit();
  }

  readonly returnUrl = input<string>();
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  protected email = '';
  protected password = '';
  protected readonly errors = signal<string[]>([]);
  protected readonly busy = signal(false);

  async submit() {
    this.busy.set(true);
    this.errors.set([]);
    try {
      const user = await this.auth.login(this.email.trim(), this.password);
      await this.router.navigateByUrl(safeReturnUrl(this.returnUrl()) ?? this.auth.homeFor(user));
    } catch (e) { this.errors.set(errorMessages(e)); }
    finally { this.busy.set(false); }
  }
}

@Component({
  selector: 'app-register-page',
  imports: [FormsModule, RouterLink],
  template: `
    <div class="container narrow stack">
      <h1>Criar conta</h1>
      <form class="card stack" (ngSubmit)="submit()">
        <label class="field">Nome<input [(ngModel)]="name" name="name" required autocomplete="name"></label>
        <label class="field">E-mail<input type="email" [(ngModel)]="email" name="email" required autocomplete="email"></label>
        <label class="field">Telefone<input [(ngModel)]="phone" name="phone" inputmode="tel" autocomplete="tel"></label>
        <label class="field">Senha<input type="password" [(ngModel)]="password" name="password" required minlength="8" autocomplete="new-password">
          <span class="hint">Mínimo de 8 caracteres, com letras e números.</span></label>
        @for (e of errors(); track e) { <div class="alert error">{{ e }}</div> }
        <button class="btn primary" type="submit" [disabled]="busy()">Cadastrar</button>
        <a class="small" routerLink="/entrar">Já tenho conta</a>
      </form>
    </div>
  `,
  styles: `.narrow { max-width: 460px; }`
})
export class RegisterPage {
  readonly returnUrl = input<string>();
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  protected name = '';
  protected email = '';
  protected phone = '';
  protected password = '';
  protected readonly errors = signal<string[]>([]);
  protected readonly busy = signal(false);

  async submit() {
    this.busy.set(true);
    this.errors.set([]);
    try {
      await this.auth.register({ name: this.name.trim(), email: this.email.trim(), phone: this.phone.trim() || undefined, password: this.password });
      await this.router.navigateByUrl(safeReturnUrl(this.returnUrl()) ?? '/');
    } catch (e) { this.errors.set(errorMessages(e)); }
    finally { this.busy.set(false); }
  }
}

/** Solicitação e redefinição de senha (o link chega por e-mail com e-mail e token na URL). */
@Component({
  selector: 'app-password-page',
  imports: [FormsModule, RouterLink],
  template: `
    <div class="container narrow stack">
      <h1>Recuperar senha</h1>
      @if (!token()) {
        <form class="card stack" (ngSubmit)="request()">
          <p class="small muted">Informe seu e-mail. Se houver uma conta, enviaremos um link para redefinir a senha.</p>
          <label class="field">E-mail<input type="email" [(ngModel)]="emailValue" name="email" required></label>
          @if (sent()) { <div class="alert ok">Se o e-mail estiver cadastrado, você receberá as instruções em instantes.</div> }
          <button class="btn primary" type="submit" [disabled]="busy()">Enviar link</button>
        </form>
      } @else {
        <form class="card stack" (ngSubmit)="reset()">
          <label class="field">Nova senha<input type="password" [(ngModel)]="password" name="password" required minlength="8" autocomplete="new-password"></label>
          @for (e of errors(); track e) { <div class="alert error">{{ e }}</div> }
          <button class="btn primary" type="submit" [disabled]="busy()">Redefinir senha</button>
        </form>
      }
      <a class="small" routerLink="/entrar">Voltar ao login</a>
    </div>
  `,
  styles: `.narrow { max-width: 460px; }`
})
export class PasswordPage implements OnInit {
  readonly email = input<string>();
  readonly token = input<string>();
  private readonly auth = inject(AuthService);
  private readonly ui = inject(UiService);
  private readonly router = inject(Router);
  protected emailValue = '';
  protected password = '';
  protected readonly sent = signal(false);
  protected readonly busy = signal(false);
  protected readonly errors = signal<string[]>([]);

  ngOnInit() { this.emailValue = this.email() ?? ''; }

  async request() {
    this.busy.set(true);
    try { await this.auth.forgotPassword(this.emailValue.trim()); this.sent.set(true); }
    catch (e) { this.ui.error(errorMessages(e)[0]); }
    finally { this.busy.set(false); }
  }

  async reset() {
    this.busy.set(true);
    this.errors.set([]);
    try {
      await this.auth.resetPassword(this.email() ?? '', this.token()!, this.password);
      this.ui.success('Senha redefinida. Entre com a nova senha.');
      await this.router.navigateByUrl('/entrar');
    } catch (e) { this.errors.set(errorMessages(e)); }
    finally { this.busy.set(false); }
  }
}
