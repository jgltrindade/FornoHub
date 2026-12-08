import { CurrencyPipe } from '@angular/common';
import { Component, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { AuthService } from '../../core/auth.service';
import { errorMessages } from '../../core/http-errors';
import { CartRequest, FULFILLMENT_LABEL, Quote } from '../../core/models';
import { UiService } from '../../core/ui.service';
import { CartStore } from '../cart.store';
import { StoreApi } from '../store.api';
import { StoreContextService } from '../store-context.service';

/** Monta a requisição de cotação/checkout a partir do contexto e do carrinho. */
export function buildCartRequest(context: StoreContextService, cart: CartStore): CartRequest | null {
  const unit = context.unit();
  const fulfillment = context.fulfillment();
  if (!unit || !fulfillment) return null;
  return {
    storeUnitId: unit.id,
    fulfillmentType: fulfillment,
    deliveryAddress: fulfillment === 'Delivery' && !context.customerAddressId() ? context.deliveryAddress() : null,
    customerAddressId: fulfillment === 'Delivery' ? context.customerAddressId() : null,
    couponCode: cart.couponCode(),
    items: cart.toItems()
  };
}

/** Carrinho: valores sempre recalculados pelo backend (RN-012). */
@Component({
  selector: 'app-cart-page',
  imports: [CurrencyPipe, FormsModule, RouterLink],
  template: `
    <div class="container stack narrow">
      <div class="stack head">
        <p class="eyebrow">{{ context.unit()?.name }} · {{ fulfillmentLabel[context.fulfillment() ?? 'Pickup'] }} · <a routerLink="/">trocar</a></p>
        <h1 class="title">Seu <em class="serif">pedido</em></h1>
      </div>
      @if (cart.isEmpty()) {
        <div class="card empty">Seu carrinho está vazio. <a routerLink="/cardapio">Ver cardápio</a></div>
      } @else {
        <article class="ticket-paper" aria-label="Comanda do pedido">
          <div class="sec">
            <div class="line cap"><span>Comanda · Seu pedido</span><span>{{ cart.count() }} {{ cart.count() === 1 ? 'item' : 'itens' }}</span></div>
            @for (line of cart.lines(); track line.key; let i = $index) {
              <div class="item">
                <div class="line">
                  <span class="stack tight">
                    <strong>{{ line.quantity }}× {{ line.label.toUpperCase() }}</strong>
                    @if (line.detail) { <span class="small muted">{{ line.detail }}</span> }
                    @if (line.notes) { <span class="small muted">Obs.: {{ line.notes }}</span> }
                  </span>
                  <span class="price">{{ quote()?.lines?.[i]?.lineTotal | currency: 'BRL' : '' }}</span>
                </div>
                <div class="row controls">
                  <button class="btn sm" (click)="setQty(line.key, line.quantity - 1)" [disabled]="line.quantity <= 1" [attr.aria-label]="'Diminuir ' + line.label">−</button>
                  <span aria-live="polite">{{ line.quantity }}</span>
                  <button class="btn sm" (click)="setQty(line.key, line.quantity + 1)" [attr.aria-label]="'Aumentar ' + line.label">+</button>
                  <button class="btn sm ghost remove" (click)="remove(line.key, line.label)">Remover</button>
                </div>
              </div>
            }
          </div>

          <div class="perf" aria-hidden="true"><span></span></div>

          <div class="sec">
            <form class="coupon" (ngSubmit)="applyCoupon()">
              <label class="sr-only" for="coupon">Cupom</label>
              <input id="coupon" [(ngModel)]="coupon" name="coupon" placeholder="CUPOM (ex.: BEMVINDO10)" autocapitalize="characters">
              <button class="btn sm" type="submit">Aplicar</button>
              @if (cart.couponCode()) { <button class="btn sm ghost" type="button" (click)="removeCoupon()">Remover</button> }
            </form>

            @for (e of errors(); track e) { <div class="alert error">{{ e }}</div> }

            @if (quote(); as q) {
              <dl class="totals">
                <div class="line"><dt>Subtotal</dt><dd>{{ q.subtotal | currency: 'BRL' : '' }}</dd></div>
                @if (q.promotion) {
                  <div class="line good"><dt>{{ q.promotion.name }}</dt><dd>−{{ q.discountTotal | currency: 'BRL' : '' }}</dd></div>
                }
                @if (q.fulfillmentType === 'Delivery') {
                  <div class="line"><dt>Entrega{{ q.deliveryAreaName ? ' · ' + q.deliveryAreaName : '' }}</dt><dd>{{ q.deliveryFee | currency: 'BRL' : '' }}</dd></div>
                }
                <div class="line total"><dt>TOTAL</dt><dd class="price">{{ q.total | currency: 'BRL' }}</dd></div>
              </dl>
            } @else if (loading()) {
              <div class="empty"><span class="spinner"></span></div>
            }
          </div>

          @if (quote(); as q) {
            <div class="sec ruled">
              <div class="line small"><span>{{ fulfillmentLabel[q.fulfillmentType] }} · ~{{ q.estimatedMinutes }} min</span>
                <span class="pill-ok">{{ q.canCheckout ? 'PRONTO' : 'PENDENTE' }}</span></div>
              @for (b of q.blockers; track b) { <div class="alert warn ui">{{ b }}</div> }
              <button class="btn dark block big" [disabled]="!q.canCheckout" (click)="checkout()">
                {{ auth.isCustomer() ? 'Finalizar pedido' : 'Entrar para finalizar' }}
              </button>
              <span class="small muted ui">Valores calculados pela {{ context.unit()?.name }} no momento do pedido.</span>
            </div>
          }
        </article>
        <div class="row between">
          <a class="btn" routerLink="/cardapio">Continuar escolhendo</a>
          <button class="btn ghost danger" (click)="clear()">Esvaziar carrinho</button>
        </div>
      }
    </div>
  `,
  styles: `
    .narrow { max-width: 640px; padding-top: 2.5rem; gap: 1.25rem; }
    .head { gap: .5rem; }
    .title { margin: 0; font-size: clamp(2.6rem, 7vw, 4rem); line-height: .95; letter-spacing: -0.04em; font-stretch: 85%; }
    .cap { font-size: .75rem; letter-spacing: .08em; text-transform: uppercase; color: #5f5750; }
    .item { display: flex; flex-direction: column; gap: .4rem; padding-bottom: .7rem; border-bottom: 1px dashed #d9d1c7; }
    .item:last-child { border-bottom: 0; padding-bottom: 0; }
    .tight { gap: .15rem; min-width: 0; }
    .controls { gap: .5rem; font-family: var(--font-ui); }
    .controls .btn.sm { min-width: 36px; padding: 0 .6rem; }
    .remove { color: #b91c1c; margin-left: auto; }
    .coupon { display: flex; gap: .5rem; align-items: center; }
    .coupon input { flex: 1; min-height: 40px; text-transform: uppercase; }
    .totals { margin: 0; display: flex; flex-direction: column; gap: .5rem; }
    .totals dd { margin: 0; }
    .ui { font-family: var(--font-ui); }
    .big { min-height: 54px; font-size: 1rem; }
  `
})
export class CartPage {
  protected readonly cart = inject(CartStore);
  protected readonly context = inject(StoreContextService);
  protected readonly auth = inject(AuthService);
  private readonly api = inject(StoreApi);
  private readonly ui = inject(UiService);
  private readonly router = inject(Router);

  protected readonly fulfillmentLabel = FULFILLMENT_LABEL;
  protected readonly quote = signal<Quote | null>(null);
  protected readonly loading = signal(false);
  protected readonly errors = signal<string[]>([]);
  protected coupon = this.cart.couponCode() ?? '';
  private seq = 0;

  constructor() {
    effect(() => {
      this.cart.lines();
      this.cart.couponCode();
      void this.refresh();
    });
  }

  async refresh() {
    const request = buildCartRequest(this.context, this.cart);
    if (!request || request.items.length === 0) { this.quote.set(null); return; }
    const seq = ++this.seq;
    this.loading.set(true);
    try {
      const q = await firstValueFrom(this.api.quote(request));
      if (seq !== this.seq) return;
      this.quote.set(q);
      this.errors.set([]);
    } catch (e) {
      if (seq !== this.seq) return;
      this.quote.set(null);
      this.errors.set(errorMessages(e));
    } finally {
      if (seq === this.seq) this.loading.set(false);
    }
  }

  setQty(key: string, qty: number) { this.cart.setQuantity(key, qty); }

  async remove(key: string, label: string) {
    if (await this.ui.confirm(`Remover "${label}" do carrinho?`, { confirmLabel: 'Remover', danger: true })) this.cart.remove(key);
  }

  async clear() {
    if (await this.ui.confirm('Remover todos os itens do carrinho?', { confirmLabel: 'Esvaziar', danger: true })) this.cart.clear();
  }

  applyCoupon() { this.cart.setCoupon(this.coupon); }
  removeCoupon() { this.coupon = ''; this.cart.setCoupon(null); }

  async checkout() {
    if (!this.auth.isCustomer()) {
      await this.router.navigate(['/entrar'], { queryParams: { returnUrl: '/checkout' } });
      return;
    }
    await this.router.navigateByUrl('/checkout');
  }
}
