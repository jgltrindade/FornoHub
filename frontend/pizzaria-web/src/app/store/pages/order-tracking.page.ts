import { CurrencyPipe, DatePipe } from '@angular/common';
import { Component, DestroyRef, inject, input, OnDestroy, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { filter, firstValueFrom } from 'rxjs';
import { errorMessage } from '../../core/http-errors';
import { OrderDetail, OrderStatus, PAYMENT_METHOD_LABEL, STATUS_LABEL } from '../../core/models';
import { RealtimeService } from '../../core/realtime.service';
import { UiService } from '../../core/ui.service';
import { addressLine } from '../../core/util';
import { StatusBadge } from '../../shared/status-badge';
import { StoreApi } from '../store.api';

const DELIVERY_STEPS: OrderStatus[] = ['Received', 'Confirmed', 'Preparing', 'ReadyForPickup', 'OutForDelivery', 'Completed'];
const PICKUP_STEPS: OrderStatus[] = ['Received', 'Confirmed', 'Preparing', 'ReadyForPickup', 'Completed'];

/** Acompanhamento do pedido: SignalR com fallback por consulta periódica (RN-019). */
@Component({
  selector: 'app-order-tracking-page',
  imports: [CurrencyPipe, DatePipe, FormsModule, RouterLink, StatusBadge],
  template: `
    <div class="track-page">
    <div aria-hidden="true" class="glow"></div>
    <div class="container stack narrow">
      @if (order(); as o) {
        <div class="row between">
          <span class="code">Pedido #{{ o.code }}</span>
          @if (realtime.connected()) {
            <span class="badge ok"><span class="live" aria-hidden="true"></span>Ao vivo</span>
          } @else {
            <span class="badge">Atualiza a cada 15 s</span>
          }
        </div>

        <section class="stack hero-text">
          <p class="eyebrow">{{ o.storeUnitName }} · {{ o.fulfillmentType === 'Delivery' ? 'Entrega' : 'Retirada' }} · {{ o.createdAt | date: 'dd/MM HH:mm' }}</p>
          @let h = headline(o);
          <h1 class="headline">{{ h.before }} <em class="serif">{{ h.word }}</em>{{ h.after }}</h1>
          <p class="muted lead"><app-status-badge [status]="o.status" [label]="stepLabel(o, o.status)" /></p>
        </section>

        @if (o.status !== 'Cancelled') {
          <ol class="steps" aria-label="Andamento do pedido" [style.grid-template-columns]="'repeat(' + steps(o).length + ', minmax(0, 1fr))'">
            @for (s of steps(o); track s; let i = $index) {
              <li [class.done]="reached(o, s)" [class.current]="o.status === s && s !== 'Completed'" [attr.aria-current]="o.status === s ? 'step' : null" [style.--i]="i">
                <span class="bar"></span>
                <span class="step-name">{{ stepLabel(o, s) }}</span>
                @if (timeFor(o, s); as t) { <span class="step-time">{{ t | date: 'HH:mm' }}</span> }
              </li>
            }
          </ol>
        }

        @if (o.status === 'AwaitingPayment') {
          <section class="card stack">
            <h2>Pagamento: <app-status-badge [payment]="o.paymentStatus" /></h2>
            @if (o.paymentStatus === 'Pending') {
              <p>Estamos aguardando a confirmação do provedor de pagamento.</p>
              <button class="btn" (click)="sync()" [disabled]="busy()">Verificar pagamento</button>
            }
            @if (o.canRetryPayment) {
              <p>O pagamento não foi aprovado. Você pode tentar novamente.</p>
              <label class="field">Simulação do gateway
                <select [(ngModel)]="simulation"><option value="approved">Aprovar</option><option value="rejected">Recusar</option><option value="pending">Pendente</option></select>
              </label>
              <button class="btn primary" (click)="retry()" [disabled]="busy()">Tentar pagar novamente</button>
            }
          </section>
        }

        <article class="ticket-paper" aria-label="Comanda do pedido">
          <div class="sec">
            <div class="line cap"><span>Comanda</span><span>{{ o.createdAt | date: 'dd/MM · HH:mm' }}</span></div>
            @for (i of o.items; track i.id) {
              <div class="line">
                <span class="stack tight">
                  <strong>{{ i.quantity }}× {{ i.name.toUpperCase() }}</strong>
                  @if (i.flavors.length) { <span class="small muted">{{ flavorNames(i.flavors) }}</span> }
                  @if (i.crustName) { <span class="small muted">{{ i.crustName }}</span> }
                  @for (a of i.addons; track a.name) { <span class="small muted">+ {{ a.name }}</span> }
                  @for (c of i.components; track c.id) { <span class="small muted">• {{ c.quantity }}× {{ c.name }} {{ flavorNames(c.flavors) }}@if (c.crustName) { · {{ c.crustName }} }</span> }
                  @if (i.notes) { <span class="small muted">Obs.: {{ i.notes }}</span> }
                </span>
                <span>{{ i.lineTotal | currency: 'BRL' : '' }}</span>
              </div>
            }
          </div>
          <div class="perf" aria-hidden="true"><span></span></div>
          <dl class="sec totals">
            <div class="line"><dt>Subtotal</dt><dd>{{ o.subtotal | currency: 'BRL' : '' }}</dd></div>
            @if (o.discountTotal > 0) { <div class="line good"><dt>{{ o.promotionName || 'Desconto' }}</dt><dd>−{{ o.discountTotal | currency: 'BRL' : '' }}</dd></div> }
            @if (o.fulfillmentType === 'Delivery') { <div class="line"><dt>Entrega</dt><dd>{{ o.deliveryFee | currency: 'BRL' : '' }}</dd></div> }
            <div class="line total"><dt>TOTAL</dt><dd class="price">{{ o.total | currency: 'BRL' }}</dd></div>
          </dl>
          <div class="sec ruled small">
            <span class="line"><span>{{ methodLabel[o.paymentMethod] }}</span><app-status-badge [payment]="o.paymentStatus" /></span>
            @if (o.deliveryAddress) { <span class="muted ui">Entregar em: {{ line(o.deliveryAddress) }}</span> }
          </div>
        </article>

        <section class="card stack">
          <h2>Histórico</h2>
          <ul class="small">
            @for (h of o.history; track h.changedAt + h.toStatus) {
              <li>{{ h.changedAt | date: 'dd/MM HH:mm' }} — {{ stepLabel(o, h.toStatus) }} @if (h.note) { <span class="muted">({{ h.note }})</span> }</li>
            }
          </ul>
        </section>

        <div class="row actions">
          <a routerLink="/meus-pedidos" class="btn light">Meus pedidos</a>
          @if (o.allowedTransitions.includes('Cancelled')) {
            <button class="btn danger" (click)="cancel()" [disabled]="busy()">Cancelar pedido</button>
          }
        </div>
      } @else if (error()) {
        <div class="alert error">{{ error() }}</div>
      } @else {
        <div class="empty"><span class="spinner"></span></div>
      }
    </div>
    </div>
  `,
  styles: `
    .track-page { position: relative; overflow: hidden; }
    .glow { position: absolute; left: -160px; top: -200px; width: 720px; height: 480px; pointer-events: none; background: radial-gradient(closest-side, rgba(255,91,35,.30), rgba(18,15,13,0)); }
    .narrow { position: relative; max-width: 640px; padding-top: 2rem; gap: 1.25rem; }
    .code { font: 600 1rem var(--font-mono); }
    .live { width: 7px; height: 7px; border-radius: 50%; background: currentColor; }
    .hero-text { gap: .5rem; }
    .headline { margin: 0; font-size: clamp(2.8rem, 9vw, 4rem); line-height: .95; letter-spacing: -0.04em; font-stretch: 85%; }
    .lead { margin: 0; }
    .steps { margin: 0; padding: 0; list-style: none; display: grid; gap: 6px; }
    .steps li { display: flex; flex-direction: column; gap: .4rem; min-width: 0; }
    /* Barra: o preenchimento cresce etapa por etapa ao abrir; a etapa atual pulsa com um brilho correndo. */
    .steps .bar { position: relative; height: 6px; border-radius: 3px; background: var(--line); overflow: hidden; }
    .steps .bar::after { content: ''; position: absolute; inset: 0 auto 0 0; width: 0; border-radius: inherit; background: var(--brand);
      transition: width .7s cubic-bezier(.2, .8, .2, 1); }
    .steps li.done .bar::after { width: 100%; animation: fill .6s cubic-bezier(.2, .8, .2, 1) calc(var(--i) * 140ms) both; }
    .steps li.current .bar::after { width: 55%; background: linear-gradient(90deg, var(--brand) 0%, var(--ember-light) 45%, var(--brand) 90%); background-size: 200% 100%;
      animation: fill .6s cubic-bezier(.2, .8, .2, 1) calc(var(--i) * 140ms) both, flow 1.4s linear calc(var(--i) * 140ms + .6s) infinite; }
    .steps li.current .bar { animation: glow 1.8s ease-in-out infinite; }
    @keyframes fill { from { width: 0; } }
    @keyframes flow { from { background-position: 100% 0; } to { background-position: -100% 0; } }
    @keyframes glow { 50% { box-shadow: 0 0 12px rgba(255, 91, 35, .55); } }
    @media (prefers-reduced-motion: reduce) { .steps .bar, .steps .bar::after { animation: none !important; transition: none; } }
    .step-name { font-size: .78rem; font-weight: 600; color: var(--faint); overflow-wrap: anywhere; }
    .steps li.done .step-name { color: var(--ink); }
    .steps li.current .step-name { color: var(--brand-dark); font-weight: 700; }
    .step-time { font: 400 .7rem var(--font-mono); color: var(--faint); }
    .cap { font-size: .75rem; letter-spacing: .08em; text-transform: uppercase; color: #5f5750; }
    .tight { gap: .15rem; min-width: 0; }
    .totals { margin: 0; }
    .totals dd { margin: 0; }
    .ui { font-family: var(--font-ui); }
    .actions { gap: .6rem; }
  `
})
export class OrderTrackingPage implements OnInit, OnDestroy {
  readonly id = input.required<string>();
  private readonly api = inject(StoreApi);
  protected readonly realtime = inject(RealtimeService);
  private readonly ui = inject(UiService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly label = STATUS_LABEL;
  protected readonly methodLabel = PAYMENT_METHOD_LABEL;
  protected readonly line = addressLine;
  protected readonly order = signal<OrderDetail | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly busy = signal(false);
  protected simulation = 'approved';
  private timer?: ReturnType<typeof setInterval>;

  ngOnInit() {
    void this.load();
    this.realtime.events.pipe(filter(e => e.order.id === this.id()), takeUntilDestroyed(this.destroyRef)).subscribe(() => void this.load());
    // Fallback: consulta periódica quando a conexão em tempo real não estiver ativa.
    this.timer = setInterval(() => { if (!this.realtime.connected() && !this.isFinal()) void this.load(); }, 15000);
  }

  ngOnDestroy() { clearInterval(this.timer); }

  private isFinal() { const s = this.order()?.status; return s === 'Completed' || s === 'Cancelled'; }

  async load() {
    try { this.order.set(await firstValueFrom(this.api.order(this.id()))); this.error.set(null); }
    catch (e) { this.error.set(errorMessage(e)); }
  }

  steps(o: OrderDetail) { return o.fulfillmentType === 'Delivery' ? DELIVERY_STEPS : PICKUP_STEPS; }

  /** Nomes que o cliente vê: na entrega "A caminho" e "Entregue"; na retirada "Retirado". */
  stepLabel(o: OrderDetail, s: OrderStatus) {
    if (o.fulfillmentType === 'Delivery') {
      if (s === 'OutForDelivery') return 'A caminho';
      if (s === 'Completed') return 'Entregue';
    } else if (s === 'Completed') return 'Retirado';
    return this.label[s];
  }
  reached(o: OrderDetail, s: OrderStatus) {
    const steps = this.steps(o);
    return steps.indexOf(o.status) >= steps.indexOf(s);
  }
  flavorNames(f: { name: string }[]) { return f.map(x => x.name).join(' / '); }

  /** Hora em que o pedido chegou a cada etapa, a partir do histórico. */
  timeFor(o: OrderDetail, s: OrderStatus): string | null {
    return o.history.find(h => h.toStatus === s)?.changedAt ?? null;
  }

  /** Título grande da página, com uma palavra em destaque conforme o status. */
  headline(o: OrderDetail): { before: string; word: string; after: string } {
    switch (o.status) {
      case 'AwaitingPayment': return { before: 'Aguardando o', word: 'pagamento', after: '.' };
      case 'Received': return { before: 'Pedido', word: 'recebido', after: '.' };
      case 'Confirmed': return { before: 'Pedido', word: 'confirmado', after: '.' };
      case 'Preparing': return { before: 'No', word: 'forno', after: ' agora.' };
      case 'ReadyForPickup': return o.fulfillmentType === 'Delivery'
        ? { before: 'Pronto, esperando o', word: 'entregador', after: '.' }
        : { before: 'Pronto para', word: 'retirar', after: '.' };
      case 'OutForDelivery': return { before: 'Pedido a', word: 'caminho', after: '.' };
      case 'Completed': return { before: 'Bom', word: 'apetite', after: '!' };
      case 'Cancelled': return { before: 'Pedido', word: 'cancelado', after: '.' };
      default: return { before: 'Pedido', word: 'em andamento', after: '.' };
    }
  }

  private async run(action: () => Promise<OrderDetail>, success: string) {
    this.busy.set(true);
    try { this.order.set(await action()); this.ui.success(success); }
    catch (e) { this.ui.error(errorMessage(e)); }
    finally { this.busy.set(false); }
  }

  sync() { return this.run(() => firstValueFrom(this.api.syncPayment(this.id())), 'Status do pagamento atualizado.'); }
  retry() { return this.run(() => firstValueFrom(this.api.retryPayment(this.id(), this.simulation)), 'Nova tentativa de pagamento enviada.'); }

  async cancel() {
    if (!(await this.ui.confirm('Deseja realmente cancelar este pedido?', { title: 'Cancelar pedido', confirmLabel: 'Cancelar pedido', danger: true }))) return;
    await this.run(() => firstValueFrom(this.api.cancel(this.id())), 'Pedido cancelado.');
  }
}
