import { CurrencyPipe, DatePipe } from '@angular/common';
import { Component, computed, DestroyRef, inject, OnDestroy, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { AdminApi } from '../admin/admin.api';
import { UnitAdmin } from '../admin/admin.models';
import { AuthService } from '../core/auth.service';
import { errorMessage } from '../core/http-errors';
import { FULFILLMENT_LABEL, OrderStatus, OrderSummary, PAYMENT_METHOD_LABEL, STATUS_LABEL } from '../core/models';
import { RealtimeService } from '../core/realtime.service';
import { UiService } from '../core/ui.service';
import { endOfDayIso, startOfDayIso, todayInput } from '../core/util';
import { StatusBadge } from '../shared/status-badge';

const ACTIVE: OrderStatus[] = ['AwaitingPayment', 'Received', 'Confirmed', 'Preparing', 'ReadyForPickup', 'OutForDelivery'];
const FINISHED: OrderStatus[] = ['Completed', 'Cancelled'];
const LATE_AFTER_MINUTES = 30;

/** Próxima ação "natural" de cada etapa, exibida como botão rápido no cartão do pedido. */
const NEXT_ACTION: Partial<Record<OrderStatus, OrderStatus[]>> = {
  Received: ['Confirmed'], Confirmed: ['Preparing'], Preparing: ['ReadyForPickup'],
  ReadyForPickup: ['OutForDelivery', 'Completed'], OutForDelivery: ['Completed']
};

/** Fila operacional (Kanban) por unidade, com atualização em tempo real e consulta periódica de reserva. */
@Component({
  selector: 'app-queue-page',
  imports: [FormsModule, RouterLink, DatePipe, CurrencyPipe, StatusBadge],
  template: `
    <div class="container-wide stack">
      <div class="row between head">
        <div class="stack tight">
          <p class="eyebrow">Operação · cozinha e balcão</p>
          <h1 class="title">Fila do <em class="serif">forno</em></h1>
        </div>
        <span class="badge" [class.ok]="realtime.connected()">
          <span class="live" aria-hidden="true"></span>{{ realtime.connected() ? 'Tempo real' : 'Sem tempo real — atualiza a cada 20 s' }}
        </span>
      </div>

      <dl class="stats">
        <div><dt>Na tela</dt><dd>{{ orders().length }}</dd></div>
        <div><dt>Em andamento</dt><dd>{{ activeCount() }}</dd></div>
        <div [class.alarm]="lateCount() > 0"><dt>Atrasados</dt><dd>{{ lateCount() }}</dd></div>
      </dl>

      <form class="row filters" (ngSubmit)="load()">
        <label class="field">Unidade
          <select [(ngModel)]="unitId" name="unit" (ngModelChange)="load()">
            @if (units().length > 1) { <option [ngValue]="null">Todas as minhas unidades</option> }
            @for (u of units(); track u.id) { <option [ngValue]="u.id">{{ u.name }}</option> }
          </select>
        </label>
        <label class="field">Data<input type="date" [(ngModel)]="date" name="date" (ngModelChange)="load()"></label>
        <label class="field">Código<input [(ngModel)]="code" name="code" placeholder="Buscar código"></label>
        <label class="check"><input type="checkbox" [(ngModel)]="showFinished" name="finished" (ngModelChange)="load()"> Mostrar concluídos/cancelados</label>
        <button class="btn" type="submit">Atualizar</button>
      </form>

      <div class="kanban">
        @for (col of columns(); track col) {
          @let drag = dragging();
          <section class="column" [attr.aria-label]="label[col]"
                   [class.can-drop]="drag && canDrop(drag, col)" [class.no-drop]="drag && drag.status !== col && !canDrop(drag, col)"
                   [class.over]="overColumn() === col"
                   (dragover)="onDragOver($event, col)" (dragleave)="onDragLeave($event, col)" (drop)="onDrop($event, col)">
            <h2><span>{{ label[col] }}</span> <span class="n">{{ byStatus()[col]?.length ?? 0 }}</span></h2>
            @for (o of byStatus()[col] ?? []; track o.id) {
              @let movable = nextFor(o).length > 0 && !busy().has(o.id);
              <article class="ticket" [class.flash]="flash().has(o.id)" [class.late]="isLate(o)"
                       [class.movable]="movable" [class.dragging]="drag?.id === o.id" [attr.draggable]="movable"
                       [attr.aria-description]="movable ? 'Arraste para ' + nextLabels(o) : null"
                       (dragstart)="onDragStart($event, o)" (dragend)="onDragEnd()">
                <div class="row between">
                  <a [routerLink]="['/operacao/pedido', o.id]" class="tcode" draggable="false">#{{ o.code }}</a>
                  <span class="age">{{ minutes(o) }} min</span>
                </div>
                <span class="small pay">{{ method[o.paymentMethod] }} <app-status-badge [payment]="o.paymentStatus" /></span>
                @if (isLate(o)) { <span class="late-tag">Atrasado</span> }
                <span class="small">{{ o.customerName }} · {{ fulfillment[o.fulfillmentType] }} · {{ o.createdAt | date: 'HH:mm' }}</span>
                @if (!unitId) { <span class="small muted">{{ o.storeUnitName }}</span> }
                <span class="small">{{ o.itemCount }} item(ns) • {{ o.total | currency: 'BRL' }}</span>
                <div class="ticket-actions">
                  @for (next of nextFor(o); track next) {
                    <button class="btn sm primary act" (click)="advance(o, next)" [disabled]="busy().has(o.id)" [title]="label[next]">{{ label[next] }}</button>
                  }
                  <a class="btn sm details" [routerLink]="['/operacao/pedido', o.id]" draggable="false">Detalhes</a>
                </div>
              </article>
            } @empty { <p class="muted small empty">{{ drag && canDrop(drag, col) ? 'Solte aqui' : 'Nenhum pedido.' }}</p> }
          </section>
        }
      </div>
    </div>
  `,
  styles: `
    .container-wide { padding: 1.5rem 1rem; max-width: 1600px; margin: 0 auto; gap: 1.1rem; }
    .tight { gap: .35rem; }
    .title { margin: 0; font-size: clamp(2.2rem, 5vw, 3.2rem); line-height: .95; }
    .live { width: 7px; height: 7px; border-radius: 50%; background: currentColor; }
    .stats { margin: 0; display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: .75rem; }
    .stats div { padding: .9rem 1.1rem; border-radius: 18px; background: var(--surface); border: 1px solid var(--line); }
    .stats dt { font: 600 .72rem var(--font-mono); letter-spacing: .08em; text-transform: uppercase; color: var(--muted); }
    .stats dd { margin: .3rem 0 0; font: 800 2rem var(--font-display); }
    .stats .alarm { border-color: var(--brand); }
    .stats .alarm dd { color: var(--brand-dark); }
    .filters { align-items: flex-end; flex-wrap: wrap; }
    .kanban { display: grid; grid-auto-flow: column; grid-auto-columns: minmax(250px, 1fr); gap: .75rem; overflow-x: auto; padding-bottom: .5rem; }
    .column { background: #17130f; border: 1px solid #26201c; border-radius: 20px; padding: .6rem; min-height: 240px; }
    .column h2 { display: flex; justify-content: space-between; align-items: center; margin: .2rem .3rem .6rem; font: 600 .78rem var(--font-mono); letter-spacing: .08em; text-transform: uppercase; color: var(--muted); }
    .column h2 .n { min-width: 26px; padding: .1rem .5rem; border-radius: 999px; background: var(--surface-2); color: var(--ink); text-align: center; }
    .ticket { display: flex; flex-direction: column; gap: .35rem; margin-bottom: .55rem; padding: .8rem .85rem; border-radius: 16px; background: var(--surface); border: 1px solid var(--line); }
    .tcode { font: 600 1rem var(--font-mono); color: var(--ink); text-decoration: none; }
    .age { font: 600 .8rem var(--font-mono); color: var(--muted); }
    .ticket.late { background: var(--flour); color: var(--coal); border-color: var(--flour);
      --ink: var(--coal); --muted: #5f5750; --line: #d9d1c7; --surface-2: #ece5dc;
      --ok: #24603a; --ok-soft: #e8f3ea; --warn: #8a4b06; --warn-soft: #fff6e0; --danger: #b91c1c; --danger-soft: #fdecec; --info: #1d4ed8; --info-soft: #e8efff;
      --brand: var(--ember-ink); --brand-dark: #9a3412; }
    .ticket.late .age { color: var(--ember-ink); }
    .late-tag { align-self: flex-start; padding: .1rem .55rem; border-radius: 999px; background: var(--ember-ink); color: #fff; font: 700 .7rem var(--font-mono); letter-spacing: .06em; text-transform: uppercase; }
    .ticket .btn.primary { color: var(--on-brand); }
    /* Ação e Detalhes sempre na mesma linha, afastados do status do pagamento. */
    .ticket-actions { display: flex; flex-wrap: nowrap; gap: .4rem; margin-top: .75rem; padding-top: .75rem; border-top: 1px dashed var(--line); }
    .ticket-actions .btn { padding: 0 .85rem; white-space: nowrap; }
    .ticket-actions .act { flex: 1 1 auto; min-width: 0; justify-content: center; overflow: hidden; text-overflow: ellipsis; }
    .ticket-actions .details { flex: none; margin-left: auto; }
    .ticket.late .btn.primary { color: #fff; }
    .ticket.flash { animation: flash 2s ease-out; }
    .pay { display: flex; align-items: center; gap: .4rem; flex-wrap: wrap; }
    /* Arrastar cartões entre colunas: só para as etapas que o pedido pode seguir. */
    .ticket.movable { cursor: grab; }
    .ticket.movable:active { cursor: grabbing; }
    .ticket.dragging { opacity: .45; }
    .column { transition: border-color .15s, background .15s, opacity .15s; }
    .column.can-drop { border: 1px dashed var(--ember); }
    .column.over { background: color-mix(in srgb, var(--ember) 12%, #17130f); border-style: solid; }
    .column.no-drop { opacity: .45; }
    @keyframes flash { from { box-shadow: 0 0 0 3px var(--ember); } to { box-shadow: none; } }
  `
})
export class QueuePage implements OnInit, OnDestroy {
  private readonly api = inject(AdminApi);
  private readonly auth = inject(AuthService);
  private readonly ui = inject(UiService);
  protected readonly realtime = inject(RealtimeService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly label = STATUS_LABEL;
  protected readonly fulfillment = FULFILLMENT_LABEL;
  protected readonly method = PAYMENT_METHOD_LABEL;
  protected readonly units = signal<UnitAdmin[]>([]);
  protected readonly orders = signal<OrderSummary[]>([]);
  protected readonly busy = signal(new Set<string>());
  protected readonly flash = signal(new Set<string>());
  protected unitId: string | null = null;
  protected date = todayInput();
  protected code = '';
  protected showFinished = false;
  private timer?: ReturnType<typeof setInterval>;

  protected readonly columns = signal<OrderStatus[]>(ACTIVE);
  protected readonly dragging = signal<OrderSummary | null>(null);
  protected readonly overColumn = signal<OrderStatus | null>(null);
  protected readonly byStatus = computed(() => {
    const groups: Partial<Record<OrderStatus, OrderSummary[]>> = {};
    for (const o of this.orders()) (groups[o.status] ??= []).push(o);
    return groups;
  });

  /** Relógio da fila: recalcula idade e atraso dos pedidos a cada 30 s. */
  protected readonly now = signal(Date.now());
  private clock?: ReturnType<typeof setInterval>;
  protected readonly activeCount = computed(() => this.orders().filter(o => ACTIVE.includes(o.status)).length);
  protected readonly lateCount = computed(() => { this.now(); return this.orders().filter(o => this.isLate(o)).length; });

  minutes(o: OrderSummary) { return Math.max(0, Math.floor((this.now() - new Date(o.createdAt).getTime()) / 60000)); }

  /** Atrasado: pedido ativo há mais de 30 minutos (referência visual para a cozinha; não altera o pedido). */
  isLate(o: OrderSummary) { return ACTIVE.includes(o.status) && o.status !== 'AwaitingPayment' && this.minutes(o) > LATE_AFTER_MINUTES; }

  async ngOnInit() {
    this.clock = setInterval(() => this.now.set(Date.now()), 30000);
    try {
      const units = await firstValueFrom(this.api.units());
      this.units.set(units.filter(u => u.isActive));
      if (this.units().length === 1) this.unitId = this.units()[0].id;
    } catch (e) { this.ui.error(errorMessage(e)); }
    await this.load();

    this.realtime.events.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(e => {
      const o = e.order;
      if (this.unitId && o.storeUnitId !== this.unitId) return;
      if (!this.columns().includes(o.status)) { this.orders.update(list => list.filter(x => x.id !== o.id)); return; }
      this.orders.update(list => list.some(x => x.id === o.id) ? list.map(x => (x.id === o.id ? o : x)) : [...list, o]);
      if (e.type === 'OrderCreated') { this.highlight(o.id); this.ui.info(`Novo pedido #${o.code} — ${o.storeUnitName}`); }
    });
    this.timer = setInterval(() => { if (!this.realtime.connected()) void this.load(); }, 20000);
  }

  ngOnDestroy() { clearInterval(this.timer); clearInterval(this.clock); }

  async load() {
    this.columns.set(this.showFinished ? [...ACTIVE, ...FINISHED] : ACTIVE);
    try {
      const res = await firstValueFrom(this.api.orders({
        unitId: this.unitId, statuses: this.columns(), from: startOfDayIso(this.date), to: endOfDayIso(this.date),
        code: this.code.trim() || undefined, pageSize: 100
      }));
      this.orders.set(res.items.sort((a, b) => a.createdAt.localeCompare(b.createdAt)));
    } catch (e) { this.ui.error(errorMessage(e)); }
  }

  /** Ações rápidas: somente as transições que o backend informaria como válidas para o perfil. */
  nextFor(o: OrderSummary): OrderStatus[] {
    const candidates = NEXT_ACTION[o.status] ?? [];
    return candidates.filter(s =>
      (o.status !== 'ReadyForPickup' || (s === 'OutForDelivery') === (o.fulfillmentType === 'Delivery')) &&
      this.roleCan(s) && (o.paymentMethod !== 'Online' || o.paymentStatus === 'Approved'));
  }

  protected nextLabels(o: OrderSummary) { return this.nextFor(o).map(s => this.label[s]).join(' ou '); }

  /** Soltar só vale nas etapas seguintes permitidas (as mesmas dos botões de ação). */
  protected canDrop(o: OrderSummary, col: OrderStatus) { return this.nextFor(o).includes(col); }

  protected onDragStart(e: DragEvent, o: OrderSummary) {
    if (!this.nextFor(o).length || this.busy().has(o.id)) { e.preventDefault(); return; }
    e.dataTransfer?.setData('text/plain', o.id);
    if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
    this.dragging.set(o);
  }

  protected onDragEnd() { this.dragging.set(null); this.overColumn.set(null); }

  protected onDragOver(e: DragEvent, col: OrderStatus) {
    const o = this.dragging();
    if (!o || !this.canDrop(o, col)) return;
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
    this.overColumn.set(col);
  }

  protected onDragLeave(e: DragEvent, col: OrderStatus) {
    const to = e.relatedTarget as Node | null;
    if (this.overColumn() === col && !(to && (e.currentTarget as HTMLElement).contains(to))) this.overColumn.set(null);
  }

  protected onDrop(e: DragEvent, col: OrderStatus) {
    const o = this.dragging();
    this.onDragEnd();
    if (!o || !this.canDrop(o, col)) return;
    e.preventDefault();
    void this.advance(o, col);
  }

  private roleCan(target: OrderStatus): boolean {
    const role = this.auth.user()?.role;
    if (role === 'OwnerAdmin' || role === 'UnitManager' || role === 'Attendant') return true;
    if (role === 'Kitchen') return target === 'Preparing' || target === 'ReadyForPickup';
    if (role === 'Courier') return target === 'OutForDelivery' || target === 'Completed';
    return false;
  }

  async advance(o: OrderSummary, status: OrderStatus) {
    this.busy.update(s => new Set(s).add(o.id));
    try {
      const updated = await firstValueFrom(this.api.changeStatus(o.id, status));
      this.orders.update(list => list.map(x => (x.id === o.id ? { ...x, status: updated.status, paymentStatus: updated.paymentStatus } : x))
        .filter(x => this.columns().includes(x.status)));
    } catch (e) {
      this.ui.error(errorMessage(e));
      await this.load();
    } finally {
      this.busy.update(s => { const n = new Set(s); n.delete(o.id); return n; });
    }
  }

  private highlight(id: string) {
    this.flash.update(s => new Set(s).add(id));
    setTimeout(() => this.flash.update(s => { const n = new Set(s); n.delete(id); return n; }), 2500);
  }
}
