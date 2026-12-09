import { CurrencyPipe } from '@angular/common';
import { Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter, map } from 'rxjs';
import { AuthService } from '../core/auth.service';
import { DEMO_MODE, resetDemo } from '../core/demo-mode';
import { RealtimeService } from '../core/realtime.service';
import { UiService } from '../core/ui.service';
import { CartStore } from '../store/cart.store';
import { CartTotalService } from '../store/cart-total.service';
import { MenuSectionsService } from '../store/menu-sections.service';
import { StoreContextService } from '../store/store-context.service';

@Component({
  selector: 'app-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, CurrencyPipe],
  template: `
    <header class="topbar">
      <div class="bar">
      <nav class="pill" [class.staff]="auth.isStaff()" aria-label="Principal">
        <a routerLink="/" class="logo" aria-label="FornoHub — início">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2c1 3 4 4.5 4 8.5A4 4 0 0 1 8 10.5c0-1.6.8-2.7 1.6-3.6.3 1.6 1.2 2.6 2.4 2.6C12.8 7.8 11 5.6 12 2z"></path><path d="M4 21h16"></path><path d="M6 21a6 6 0 0 1 12 0"></path></svg>
          <span>Forno<span class="hub">Hub</span></span>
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
          @if (auth.isCustomer()) {
            <a routerLink="/meus-pedidos" routerLinkActive="active" class="icon-btn m-only" aria-label="Meus pedidos">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 2h12v20l-3-2-3 2-3-2-3 2z"></path><path d="M9 7h6M9 11h6M9 15h4"></path></svg></a>
            <a routerLink="/minha-conta" routerLinkActive="active" class="icon-btn ring m-only" aria-label="Minha conta">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="4"></circle><path d="M4 21a8 8 0 0 1 16 0"></path></svg></a>
          }
          @if (auth.isLoggedIn()) {
            <span class="who small" [title]="realtime.connected() ? 'Tempo real conectado' : 'Tempo real indisponível (atualização periódica)'">
              <span class="dot" [class.on]="realtime.connected()"></span>{{ auth.user()?.name }}
            </span>
            <button class="btn sm ghost logout" (click)="auth.logout()" aria-label="Sair">
              <svg class="m-only" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path><path d="M16 17l5-5-5-5M21 12H9"></path></svg>
              <span class="d-only">Sair</span></button>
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

      @if (!auth.isStaff() && context.unit(); as unit) {
        <div class="ext ext-unit">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 9l1.5-5h15L21 9"></path><path d="M4 9v11h16V9"></path><path d="M9 20v-6h6v6"></path></svg>
          <span class="ext-text"><strong>{{ context.fulfillment() === 'Delivery' ? 'Entrega' : 'Retirada' }}</strong><span class="muted"> · {{ unit.name }}</span></span>
          <a routerLink="/" class="ext-swap">Trocar</a>
        </div>
      }
      @if (!auth.isStaff() && context.isReady() && menu.sections().length) {
        <div class="ext ext-menu">
          <span class="ext-eyebrow">Cardápio</span>
          <nav class="chips" aria-label="Seções do cardápio">
            @for (sec of menu.sections(); track sec.id) {
              <button type="button" class="chip" [class.active]="onMenu() && menu.active() === sec.id"
                [attr.aria-current]="onMenu() && menu.active() === sec.id ? 'true' : null" (click)="openSection(sec.id)">{{ sec.name }}</button>
            }
          </nav>
        </div>
      }
      </div>
    </header>

    @if (!auth.isStaff()) {
      <a routerLink="/carrinho" class="fab" [class.has-items]="!cart.isEmpty()" [attr.aria-label]="'Carrinho, ' + cart.count() + (cart.count() === 1 ? ' item' : ' itens') + (cartTotal.total() !== null ? ', ' + (cartTotal.total() | currency: 'BRL') : '')">
        <span class="fab-icon">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="9" cy="20" r="1.4"></circle><circle cx="18" cy="20" r="1.4"></circle><path d="M2 3h3l2.6 12.2a2 2 0 0 0 2 1.6h8.2a2 2 0 0 0 2-1.5L22 7H6"></path></svg>
          @if (!cart.isEmpty()) { <span class="fab-badge" aria-hidden="true">{{ cart.count() }}</span> }
        </span>
        @if (!cart.isEmpty()) {
          @if (cartTotal.total(); as total) { <span class="fab-total">{{ total | currency: 'BRL' }}</span> } @else { <span>Ver carrinho</span> }
        }
      </a>
    }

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
    .bar { max-width: 1320px; margin: 0 auto; background: rgba(27, 23, 20, .9); backdrop-filter: blur(10px);
      border: 1px solid #3a322c; border-radius: 28px; overflow: hidden; color: var(--flour); }
    .pill { display: flex; align-items: center; gap: .75rem; flex-wrap: wrap; padding: .45rem .45rem .45rem 1.1rem; }
    .logo { display: inline-flex; align-items: center; gap: .5rem; text-decoration: none; color: var(--flour); font: 800 1.3rem var(--font-display); letter-spacing: -0.02em; }
    .logo svg { color: var(--ember); }
    .logo .hub { color: var(--ember); }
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
    .m-only, .ext, .fab { display: none; }
    .icon-btn { width: 44px; height: 44px; flex: none; border-radius: 50%; align-items: center; justify-content: center; color: var(--flour); text-decoration: none; }
    .icon-btn.ring { border: 1px solid #3a322c; }
    .icon-btn.active { background: #26201c; }

    /* Celular: header em uma linha; modalidade/unidade e seções do cardápio estendem o header por baixo; carrinho flutuante. */
    @media (max-width: 720px) {
      .topbar { padding: .75rem .75rem 0; }
      .bar { border-radius: 26px; background: #1b1714; box-shadow: 0 14px 30px rgba(0,0,0,.45); }
      .pill { flex-wrap: nowrap; gap: .4rem; min-height: 60px; padding: .5rem .5rem .5rem 1rem; }
      .logo { flex: 1 1 auto; min-width: 0; font-size: 1.25rem; }
      .unit-chip, .who, .cart-btn, .d-only { display: none; }
      .links { display: none; }
      .pill.staff .links { display: flex; flex: 0 1 auto; flex-wrap: nowrap; gap: 0; }
      .pill.staff .links a { padding: .55rem .6rem; font-size: .9rem; white-space: nowrap; }
      .pill.staff .logo span { display: none; }
      .m-only { display: inline-flex; }
      .actions { gap: .25rem; flex: none; }
      .logout { width: 44px; height: 44px; padding: 0; border-radius: 50%; justify-content: center; border-color: transparent !important; }

      .ext { display: flex; border-top: 1px solid #3a322c; }
      .ext-unit { align-items: center; gap: .5rem; min-height: 48px; padding: 2px 6px 2px 1rem; background: #221c18; font-size: .9rem; }
      .ext-unit svg { flex: none; color: var(--ember-light); }
      .ext-text { flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .ext-text strong { font-weight: 600; }
      .ext-swap { min-height: 44px; display: inline-flex; align-items: center; padding: 0 .75rem; border-radius: 999px; color: var(--ember-light); font-weight: 600; text-decoration: none; }
      .ext-menu { flex-direction: column; gap: .5rem; padding: .6rem 0 .75rem; background: #26201c; }
      .ext-eyebrow { padding: 0 1rem; font: 600 .65rem var(--font-mono); letter-spacing: .1em; text-transform: uppercase; color: #b8ada2; }
      .chips { display: flex; gap: .4rem; padding: 0 1rem; overflow-x: auto; scrollbar-width: none; }
      .chips::-webkit-scrollbar { display: none; }
      .chip { flex: none; min-height: 40px; padding: 0 1rem; border-radius: 999px; border: 1px solid #3a322c; background: transparent; color: var(--flour); font: 600 .88rem var(--font-ui); cursor: pointer; }
      .chip.active { background: var(--flour); border-color: var(--flour); color: var(--coal); font-weight: 700; }

      .fab { position: fixed; z-index: 30; right: 1rem; bottom: 1.5rem; height: 60px; min-width: 60px; box-sizing: border-box; padding: 0 18px;
        display: inline-flex; align-items: center; justify-content: center; gap: .75rem; border-radius: 999px; background: var(--ember); color: var(--coal);
        text-decoration: none; font-weight: 700; box-shadow: 0 14px 30px rgba(0,0,0,.55), 0 0 0 4px rgba(18,15,13,.85); }
      .fab.has-items { padding: 0 22px 0 18px; }
      .fab-icon { position: relative; display: inline-flex; }
      .fab-total { font-family: var(--font-mono); font-weight: 600; }
      .fab-badge { position: absolute; top: -8px; right: -10px; min-width: 20px; height: 20px; box-sizing: border-box; padding: 0 5px; border-radius: 999px;
        background: var(--coal); color: var(--flour); font: 700 11px/20px var(--font-mono); text-align: center; }
      main { padding-bottom: 5rem; }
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
    @media (max-width: 720px) { .toasts { bottom: 6.25rem; } }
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
  protected readonly menu = inject(MenuSectionsService);
  protected readonly cartTotal = inject(CartTotalService);
  private readonly router = inject(Router);
  private readonly url = toSignal(this.router.events.pipe(filter(e => e instanceof NavigationEnd), map(e => e.urlAfterRedirects)),
    { initialValue: this.router.url });
  protected readonly onMenu = computed(() => this.url().split(/[?#]/)[0] === '/cardapio');

  /** Abre a seção no cardápio (navega até ele se preciso) e leva a lista para baixo do header. */
  async openSection(id: string) {
    this.menu.active.set(id);
    if (!this.onMenu()) { await this.router.navigateByUrl('/cardapio'); return; }
    const items = document.querySelector('.items');
    if (items && items.getBoundingClientRect().top < 240) items.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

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
