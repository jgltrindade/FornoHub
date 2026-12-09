import { CurrencyPipe, DatePipe } from '@angular/common';
import { Component, DestroyRef, inject, input, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { filter, firstValueFrom } from 'rxjs';
import { AdminApi } from '../admin/admin.api';
import { errorMessage } from '../core/http-errors';
import { FULFILLMENT_LABEL, OrderDetail, OrderStatus, PAYMENT_METHOD_LABEL, PAYMENT_STATUS_LABEL, STATUS_LABEL } from '../core/models';
import { RealtimeService } from '../core/realtime.service';
import { UiService } from '../core/ui.service';
import { addressLine } from '../core/util';
import { StatusBadge } from '../shared/status-badge';

/** Detalhe operacional do pedido: itens, pagamento, histórico e transições permitidas pelo backend. */
@Component({
  selector: 'app-ops-order-detail',
  imports: [CurrencyPipe, DatePipe, FormsModule, RouterLink, StatusBadge],
  template: `
    <div class="container stack">
      <a routerLink="/operacao" class="small">← Fila de pedidos</a>
      @if (order(); as o) {
        <div class="row between">
          <h1>Pedido #{{ o.code }}</h1>
          <app-status-badge [status]="o.status" />
        </div>
        <div class="grid-2">
          <section class="card stack">
            <h2>Cliente</h2>
            <span>{{ o.customerName }} @if (o.customerPhone) { • {{ o.customerPhone }} }</span>
            <span>{{ o.storeUnitName }} • {{ fulfillment[o.fulfillmentType] }} • {{ o.createdAt | date: 'dd/MM/yyyy HH:mm' }}</span>
            @if (o.deliveryAddress) {
              <span>{{ line(o.deliveryAddress) }} @if (o.deliveryAddress.complement) { — {{ o.deliveryAddress.complement }} }</span>
              @if (o.deliveryAddress.reference) { <span class="small muted">Ref.: {{ o.deliveryAddress.reference }}</span> }
            }
            @if (o.notes) { <div class="alert warn">Obs.: {{ o.notes }}</div> }
          </section>
          <section class="card stack">
            <h2>Pagamento</h2>
            <span>{{ method[o.paymentMethod] }} — <app-status-badge [payment]="o.paymentStatus" /></span>
            <span>Total: <strong>{{ o.total | currency: 'BRL' }}</strong></span>
            @for (p of o.payments; track p.id) {
              <span class="small muted">{{ p.createdAt | date: 'HH:mm' }} • {{ p.provider }} • {{ p.amount | currency: 'BRL' }} • {{ paymentLabel[p.status] }}</span>
            }
            <div class="row">
              @if (o.canConfirmOnSitePayment) { <button class="btn" (click)="confirmPayment()" [disabled]="busy()">Confirmar recebimento</button> }
              @if (o.paymentMethod === 'Online' && o.paymentStatus === 'Pending') { <button class="btn" (click)="sync()" [disabled]="busy()">Consultar gateway</button> }
            </div>
          </section>
        </div>

        <section class="card stack">
          <h2>Itens</h2>
          @for (i of o.items; track i.id) {
            <div class="row between item">
              <div>
                <strong>{{ i.quantity }}× {{ i.name }}</strong>
                @if (i.flavors.length) { <div>{{ names(i.flavors) }}</div> }
                @if (i.crustName) { <div class="small"><strong>Borda:</strong> {{ i.crustName }}</div> }
                @for (a of i.addons; track a.name) { <div class="small">+ {{ a.name }}</div> }
                @for (c of i.components; track c.id) { <div class="small">• {{ c.quantity }}× {{ c.name }} {{ names(c.flavors) }}@if (c.crustName) { · <strong>{{ c.crustName }}</strong> }</div> }
                @if (i.notes) { <div class="small"><strong>Obs.:</strong> {{ i.notes }}</div> }
              </div>
              <span>{{ i.lineTotal | currency: 'BRL' }}</span>
            </div>
          }
        </section>

        @if (o.allowedTransitions.length) {
          <section class="card stack">
            <h2>Atualizar status</h2>
            <label class="field">Observação (opcional)<input [(ngModel)]="note" maxlength="300"></label>
            <div class="row">
              @for (s of o.allowedTransitions; track s) {
                <button class="btn" [class.primary]="s !== 'Cancelled'" [class.danger]="s === 'Cancelled'" (click)="change(s)" [disabled]="busy()">{{ label[s] }}</button>
              }
            </div>
          </section>
        }

        <section class="card stack">
          <h2>Histórico</h2>
          <table class="table">
            <thead><tr><th>Quando</th><th>De</th><th>Para</th><th>Por</th><th>Obs.</th></tr></thead>
            <tbody>
              @for (h of o.history; track h.changedAt + h.toStatus) {
                <tr><td>{{ h.changedAt | date: 'dd/MM HH:mm:ss' }}</td><td>{{ h.fromStatus ? label[h.fromStatus] : '—' }}</td>
                  <td>{{ label[h.toStatus] }}</td><td>{{ h.changedByName }}</td><td>{{ h.note }}</td></tr>
              }
            </tbody>
          </table>
        </section>
      } @else if (error()) {
        <div class="alert error">{{ error() }}</div>
      } @else {
        <div class="empty"><span class="spinner"></span></div>
      }
    </div>
  `,
  styles: `.item { border-bottom: 1px solid var(--line); padding-bottom: .5rem; }`
})
export class OpsOrderDetailPage implements OnInit {
  readonly id = input.required<string>();
  private readonly api = inject(AdminApi);
  private readonly ui = inject(UiService);
  private readonly realtime = inject(RealtimeService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly label = STATUS_LABEL;
  protected readonly method = PAYMENT_METHOD_LABEL;
  protected readonly paymentLabel = PAYMENT_STATUS_LABEL;
  protected readonly fulfillment = FULFILLMENT_LABEL;
  protected readonly line = addressLine;
  protected readonly order = signal<OrderDetail | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly busy = signal(false);
  protected note = '';

  ngOnInit() {
    void this.load();
    this.realtime.events.pipe(filter(e => e.order.id === this.id()), takeUntilDestroyed(this.destroyRef)).subscribe(() => void this.load());
  }

  async load() {
    try { this.order.set(await firstValueFrom(this.api.order(this.id()))); }
    catch (e) { this.error.set(errorMessage(e)); }
  }

  names(f: { name: string }[]) { return f.map(x => x.name).join(' / '); }

  private async run(action: () => Promise<OrderDetail>, message: string) {
    this.busy.set(true);
    try { this.order.set(await action()); this.ui.success(message); this.note = ''; }
    catch (e) { this.ui.error(errorMessage(e)); await this.load(); }
    finally { this.busy.set(false); }
  }

  async change(status: OrderStatus) {
    if (status === 'Cancelled' && !(await this.ui.confirm('Cancelar este pedido? Essa ação não pode ser desfeita.', { title: 'Cancelar pedido', confirmLabel: 'Cancelar pedido', danger: true }))) return;
    await this.run(() => firstValueFrom(this.api.changeStatus(this.id(), status, this.note || undefined)), `Status alterado para ${this.label[status]}.`);
  }

  async confirmPayment() {
    if (!(await this.ui.confirm('Confirmar que o pagamento foi recebido na entrega/retirada?', { confirmLabel: 'Confirmar recebimento' }))) return;
    await this.run(() => firstValueFrom(this.api.confirmOnSitePayment(this.id())), 'Pagamento confirmado.');
  }

  sync() { return this.run(() => firstValueFrom(this.api.syncPayment(this.id())), 'Pagamento consultado no gateway.'); }
}
