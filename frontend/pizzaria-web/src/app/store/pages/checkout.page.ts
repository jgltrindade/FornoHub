import { CurrencyPipe } from '@angular/common';
import { Component, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { AuthService } from '../../core/auth.service';
import { errorMessages } from '../../core/http-errors';
import { PAYMENT_METHOD_LABEL, PaymentMethod, Quote } from '../../core/models';
import { addressLine, newId } from '../../core/util';
import { CartStore } from '../cart.store';
import { StoreApi } from '../store.api';
import { StoreContextService } from '../store-context.service';
import { buildCartRequest } from '../cart-request';

/** Revisão final e envio do pedido. O backend revalida tudo e define o valor final (RF-055). */
@Component({
  selector: 'app-checkout-page',
  imports: [CurrencyPipe, FormsModule, RouterLink],
  template: `
    <div class="container stack narrow">
      <h1>Finalizar pedido</h1>
      @if (quote(); as q) {
        <section class="card stack">
          <h2>{{ q.storeUnitName }} — {{ q.fulfillmentType === 'Delivery' ? 'Entrega' : 'Retirada' }}</h2>
          @if (q.fulfillmentType === 'Delivery') {
            <span>Entregar em: <strong>{{ line(context.deliveryAddress()) }}</strong> <a routerLink="/" class="small">(alterar)</a></span>
          } @else {
            <span>Retirar em: <strong>{{ line(context.unit()?.address) }}</strong></span>
          }
          <ul class="small">
            @for (l of q.lines; track l.index) { <li>{{ l.quantity }}× {{ l.name }} — {{ l.lineTotal | currency: 'BRL' }}</li> }
          </ul>
          <div class="row between"><span>Subtotal</span><span>{{ q.subtotal | currency: 'BRL' }}</span></div>
          @if (q.discountTotal > 0) { <div class="row between"><span>Desconto</span><span>− {{ q.discountTotal | currency: 'BRL' }}</span></div> }
          @if (q.fulfillmentType === 'Delivery') { <div class="row between"><span>Entrega</span><span>{{ q.deliveryFee | currency: 'BRL' }}</span></div> }
          <div class="row between"><strong>Total</strong><strong class="price">{{ q.total | currency: 'BRL' }}</strong></div>
        </section>

        <form class="card stack" (ngSubmit)="submit()">
          <fieldset>
            <legend>Forma de pagamento</legend>
            @for (m of q.paymentMethods; track m) {
              <label class="check"><input type="radio" name="method" [value]="m" [(ngModel)]="method"> {{ methodLabel[m] }}</label>
            }
          </fieldset>
          @if (method === 'Online') {
            <label class="field">Simulação do gateway (ambiente de demonstração)
              <select [(ngModel)]="simulation" name="simulation">
                <option value="approved">Aprovar pagamento</option>
                <option value="rejected">Recusar pagamento</option>
                <option value="pending">Deixar pendente</option>
              </select>
            </label>
            <p class="small muted">Nenhum dado de cartão é coletado: o pagamento é processado pelo provedor (simulado).</p>
          }
          <label class="field">Telefone para contato<input [(ngModel)]="phone" name="phone" required inputmode="tel" autocomplete="tel"></label>
          <label class="field">Observações do pedido<textarea [(ngModel)]="notes" name="notes" maxlength="500"></textarea></label>
          @for (b of q.blockers; track b) { <div class="alert warn">{{ b }}</div> }
          @for (e of errors(); track e) { <div class="alert error">{{ e }}</div> }
          <button class="btn primary" type="submit" [disabled]="submitting() || !q.canCheckout || !method">
            {{ submitting() ? 'Enviando…' : 'Confirmar pedido' }}
          </button>
        </form>
      } @else {
        @for (e of errors(); track e) { <div class="alert error">{{ e }}</div> }
        @if (!errors().length) { <div class="empty"><span class="spinner"></span></div> }
        <a class="btn" routerLink="/carrinho">Voltar ao carrinho</a>
      }
    </div>
  `,
  styles: `.narrow { max-width: 720px; }`
})
export class CheckoutPage implements OnInit {
  protected readonly context = inject(StoreContextService);
  private readonly cart = inject(CartStore);
  private readonly api = inject(StoreApi);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  protected readonly methodLabel = PAYMENT_METHOD_LABEL;
  protected readonly line = addressLine;
  protected readonly quote = signal<Quote | null>(null);
  protected readonly errors = signal<string[]>([]);
  protected readonly submitting = signal(false);
  protected method: PaymentMethod | null = null;
  protected simulation = 'approved';
  protected phone = this.auth.user()?.phone ?? '';
  protected notes = '';
  /** Idempotência: o mesmo id é reenviado em caso de duplo clique/retentativa. */
  private readonly clientRequestId = newId();

  async ngOnInit() {
    const request = buildCartRequest(this.context, this.cart);
    if (!request || request.items.length === 0) { await this.router.navigateByUrl('/carrinho'); return; }
    try {
      const q = await firstValueFrom(this.api.quote(request));
      this.quote.set(q);
      this.method = q.paymentMethods[0] ?? null;
    } catch (e) { this.errors.set(errorMessages(e)); }
  }

  async submit() {
    const request = buildCartRequest(this.context, this.cart);
    if (!request || !this.method || this.submitting()) return;
    this.submitting.set(true);
    this.errors.set([]);
    try {
      const order = await firstValueFrom(this.api.checkout({
        ...request, paymentMethod: this.method, notes: this.notes || undefined, contactPhone: this.phone || undefined,
        clientRequestId: this.clientRequestId, paymentSimulation: this.method === 'Online' ? this.simulation : undefined
      }));
      this.cart.clear();
      await this.router.navigate(['/pedido', order.id]);
    } catch (e) {
      this.errors.set(errorMessages(e));
    } finally {
      this.submitting.set(false);
    }
  }
}
