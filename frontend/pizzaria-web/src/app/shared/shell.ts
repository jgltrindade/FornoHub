import { Component, computed, inject } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AuthService } from '../core/auth.service';
import { DEMO_MODE, resetDemo } from '../core/demo-mode';
import { RealtimeService } from '../core/realtime.service';
import { UiService } from '../core/ui.service';
import { CartStore } from '../store/cart.store';
import { StoreContextService } from '../store/store-context.service';

@Component({
  selector: 'app-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  template: `
    <header class="topbar">
      <nav class="pill" aria-label="Principal">
        <a routerLink="/" class="logo" aria-label="FornoHub — início">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2c1 3 4 4.5 4 8.5A4 4 0 0 1 8 10.5c0-1.6.8-2.7 1.6-3.6.3 1.6 1.2 2.6 2.4 2.6C12.8 7.8 11 5.6 12 2z"></path><path d="M4 21h16"></path><path d="M6 21a6 6 0 0 1 12 0"></path></svg>
          <span>FornoHub</span>
        </a>

        @if (!auth.isStaff() && context.unit(); as unit) {
          <a routerLink="/" class="unit-chip" title="Trocar modalidade ou unidade">
            <span class="dot on" aria-hidden="true"></span>
            <span class="unit-text"><strong>{{ context.fulfillment() === 'Delivery' ? 'Entrega' : 'Retirada' }}</strong> · {{ unit.name }}</span>
            <span class="swap">Trocar</span>
          </a>
        }

        <div class="links">
          @if (!auth.isStaff()) {
            <a routerLink="/cardapio" routerLinkActive="active">Cardápio</a>
          }
          @if (auth.isCustomer()) {
            <a routerLink="/meus-pedidos" routerLinkActive="active">Meus pedidos</a>
            <a routerLink="/minha-conta" routerLinkActive="active">Conta</a>
          }
          @if (auth.isStaff()) {
            <a routerLink="/operacao" routerLinkActive="active">Operação</a>
            @if (auth.canManage()) { <a routerLink="/admin" routerLinkActive="active">Administração</a> }
          }
        </div>

        <div class="actions">
          @if (auth.isLoggedIn()) {
            <span class="who small" [title]="realtime.connected() ? 'Tempo real conectado' : 'Tempo real indisponível (atualização periódica)'">
              <span class="dot" [class.on]="realtime.connected()"></span>{{ auth.user()?.name }}
            </span>
            <button class="btn sm ghost" (click)="auth.logout()">Sair</button>
          } @else {
            <a routerLink="/entrar" class="btn sm">Entrar</a>
          }
          @if (!auth.isStaff()) {
            <a routerLink="/carrinho" class="btn sm primary cart-btn" [attr.aria-label]="'Carrinho, ' + cart.count() + ' itens'">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="9" cy="20" r="1.4"></circle><circle cx="18" cy="20" r="1.4"></circle><path d="M2 3h3l2.6 12.2a2 2 0 0 0 2 1.6h8.2a2 2 0 0 0 2-1.5L22 7H6"></path></svg>
              {{ cart.count() }}
            </a>
          }
        </div>
      </nav>
    </header>

    @if (demo) {
      <aside class="demo-strip container" aria-label="Aviso de demonstração">
        <span><span class="demo-dot" aria-hidden="true"></span>Demonstração sem servidor — os dados são fictícios e ficam salvos só neste navegador.</span>
        <button type="button" class="link" (click)="restoreDemo()">Restaurar dados</button>
      </aside>
    }

    <main><router-outlet /></main>

    @if (!auth.isStaff()) {
      <footer class="site-footer">
        <img src="img/fogo-lenha.jpg" alt="" aria-hidden="true" class="footer-fire">
        <div class="container footer-inner">
          <div class="footer-cols">
            <p class="muted about">Pizza de forno, pedida do jeito certo. Projeto demonstrativo — unidades, endereços e contatos são fictícios.</p>
            <nav aria-label="Rodapé" class="footer-nav">
              <div><span class="eyebrow">Loja</span><a routerLink="/cardapio">Cardápio</a><a routerLink="/carrinho">Carrinho</a></div>
              <div><span class="eyebrow">Pedido</span><a routerLink="/">Trocar unidade</a><a routerLink="/meus-pedidos">Acompanhar pedido</a></div>
              <div><span class="eyebrow">Conta</span><a routerLink="/entrar">Entrar</a><a routerLink="/cadastro">Criar conta</a></div>
            </nav>
          </div>
          <p class="wordmark" aria-hidden="true">FornoHub</p>
        </div>
      </footer>
    }

    <div class="toasts" aria-live="polite">
      @for (t of ui.toasts(); track t.id) {
        <div class="toast" [class]="'toast ' + t.kind" (click)="ui.dismiss(t.id)">{{ t.text }}</div>
      }
    </div>

    @if (ui.confirmation(); as c) {
      <div class="modal-backdrop" role="dialog" aria-modal="true" [attr.aria-label]="c.title">
        <div class="modal stack">
          <h2>{{ c.title }}</h2>
          <p>{{ c.message }}</p>
          <div class="row" style="justify-content:flex-end">
            <button class="btn" (click)="c.resolve(false)">Cancelar</button>
            <button class="btn" [class.primary]="!c.danger" [class.danger]="c.danger" [class.solid]="c.danger" (click)="c.resolve(true)">{{ c.confirmLabel }}</button>
          </div>
        </div>
      </div>
    }
  `,
  styles: `
    .demo-strip { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: .25rem 1rem; margin-top: .75rem;
      font-family: var(--font-mono); font-size: .72rem; letter-spacing: .04em; color: var(--faint); }
    .demo-dot { display: inline-block; width: 6px; height: 6px; border-radius: 50%; background: var(--brand); margin-right: .5rem; vertical-align: middle; }
    .demo-strip .link { background: none; border: 0; padding: 0; font: inherit; color: var(--ember-light); text-decoration: underline; cursor: pointer; }
    :host { display: flex; flex-direction: column; min-height: 100vh; }
    main { flex: 1 0 auto; }
    .topbar { position: sticky; top: 0; z-index: 20; padding: .75rem 1rem 0; }
    .pill {
      max-width: 1320px; margin: 0 auto; display: flex; align-items: center; gap: .75rem; flex-wrap: wrap;
      padding: .45rem .45rem .45rem 1.1rem; background: rgba(27, 23, 20, .9); backdrop-filter: blur(10px);
      border: 1px solid #3a322c; border-radius: 28px; color: var(--flour);
    }
    .logo { display: inline-flex; align-items: center; gap: .5rem; text-decoration: none; color: var(--flour); font: 800 1.3rem var(--font-display); letter-spacing: -0.02em; }
    .logo svg { color: var(--ember); }
    .unit-chip { display: inline-flex; align-items: center; gap: .5rem; min-height: 40px; padding: 0 .9rem; border-radius: 999px; background: #26201c; color: var(--flour); text-decoration: none; font-size: .88rem; min-width: 0; }
    .unit-text { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .swap { color: var(--ember-light); font-weight: 600; }
    .links { display: flex; gap: .15rem; flex: 1 1 auto; justify-content: center; flex-wrap: wrap; }
    .links a { padding: .55rem .9rem; border-radius: 999px; text-decoration: none; color: #d9cfc5; font-weight: 500; font-size: .95rem; }
    .links a:hover { color: var(--flour); background: #26201c; }
    .links a.active { color: var(--flour); background: #26201c; }
    .actions { display: flex; align-items: center; gap: .4rem; margin-left: auto; }
    .actions .btn { color: var(--flour); border-color: #3a322c; }
    .actions .btn.primary { color: var(--coal); border-color: var(--ember); background: var(--ember); }
    .who { display: inline-flex; align-items: center; gap: .4rem; color: #b8ada2; padding: 0 .4rem; }
    .dot { width: 8px; height: 8px; border-radius: 50%; background: #6f665f; flex: none; }
    .dot.on { background: #7cc38a; }
    @media (max-width: 720px) {
      .pill { border-radius: 22px; }
      .links { order: 3; flex-basis: 100%; justify-content: flex-start; }
      .unit-chip { order: 4; flex-basis: 100%; }
    }

    .site-footer { position: relative; overflow: hidden; margin-top: 4rem; border-top: 1px solid #26201c; background: var(--coal); color: var(--flour); }
    .footer-fire { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; object-position: 50% 30%; opacity: .75; pointer-events: none;
      -webkit-mask-image: linear-gradient(to top, #000 10%, rgba(0,0,0,.5) 50%, transparent 92%); mask-image: linear-gradient(to top, #000 10%, rgba(0,0,0,.5) 50%, transparent 92%); }
    .footer-inner { position: relative; padding-top: 3.5rem; padding-bottom: 0; display: flex; flex-direction: column; gap: 2.5rem; }
    .footer-cols { display: flex; gap: 2rem; flex-wrap: wrap; justify-content: space-between; }
    .about { flex: 1 1 280px; max-width: 380px; font-size: 1rem; }
    .footer-nav { flex: 2 1 480px; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 1.5rem; }
    .footer-nav div { display: flex; flex-direction: column; gap: .55rem; }
    .footer-nav a { color: var(--flour); text-decoration: none; }
    .footer-nav a:hover { color: var(--ember-light); }
    .wordmark { margin: 0 0 -0.12em; font: 800 22vw/.8 var(--font-display); font-stretch: 75%; letter-spacing: -0.06em; color: #0e0b09; white-space: nowrap; text-align: center; user-select: none; }

    .toasts { position: fixed; bottom: 1rem; right: 1rem; left: 1rem; display: flex; flex-direction: column; gap: .5rem; align-items: flex-end; z-index: 60; pointer-events: none; }
    .toast { pointer-events: auto; max-width: 420px; padding: .8rem 1.1rem; border-radius: 14px; color: var(--coal); box-shadow: 0 18px 40px rgba(0,0,0,.45); cursor: pointer; background: var(--flour); font-weight: 600; }
    .toast.success { background: #7cc38a; }
    .toast.error { background: #ff7a6b; }
  `
})
export class Shell {
  protected readonly auth = inject(AuthService);
  protected readonly ui = inject(UiService);
  protected readonly cart = inject(CartStore);
  protected readonly context = inject(StoreContextService);
  protected readonly realtime = inject(RealtimeService);
  protected readonly year = computed(() => new Date().getFullYear());
  protected readonly demo = DEMO_MODE;

  /** Demonstração: volta aos dados iniciais (pedidos, cadastros e contas criadas são descartados). */
  async restoreDemo() {
    const ok = await this.ui.confirm('Pedidos, cadastros e contas criados nesta demonstração serão descartados.', {
      title: 'Restaurar dados da demonstração', confirmLabel: 'Restaurar', danger: true
    });
    if (!ok) return;
    resetDemo();
    this.cart.clear();
    await this.auth.logout(false);
    location.reload();
  }
}
