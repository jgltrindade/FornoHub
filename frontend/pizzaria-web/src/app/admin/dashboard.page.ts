import { CurrencyPipe } from '@angular/common';
import { Component, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { errorMessage } from '../core/http-errors';
import { STATUS_LABEL } from '../core/models';
import { UiService } from '../core/ui.service';
import { endOfDayIso, startOfDayIso, todayInput } from '../core/util';
import { AdminApi } from './admin.api';
import { Dashboard, UnitAdmin } from './admin.models';

@Component({
  selector: 'app-dashboard-page',
  imports: [FormsModule, CurrencyPipe],
  template: `
    <div class="stack tight">
      <p class="eyebrow">Dashboard</p>
      <h1 class="title">Visão do <em class="serif">período</em></h1>
    </div>
    <form class="row filters" (ngSubmit)="load()">
      <label class="field">Unidade
        <select [(ngModel)]="unitId" name="unit">
          @if (units().length > 1) { <option [ngValue]="null">Consolidado (todas)</option> }
          @for (u of units(); track u.id) { <option [ngValue]="u.id">{{ u.name }}</option> }
        </select>
      </label>
      <label class="field">De<input type="date" [(ngModel)]="from" name="from"></label>
      <label class="field">Até<input type="date" [(ngModel)]="to" name="to"></label>
      <button class="btn primary" type="submit">Aplicar</button>
    </form>
    @if (data(); as d) {
      <div class="kpis">
        <div class="card kpi"><span class="muted small">Pedidos</span><strong>{{ d.totalOrders }}</strong></div>
        <div class="card kpi"><span class="muted small">Faturamento</span><strong>{{ d.revenue | currency: 'BRL' }}</strong></div>
        <div class="card kpi"><span class="muted small">Ticket médio</span><strong>{{ d.averageTicket | currency: 'BRL' }}</strong></div>
        <div class="card kpi"><span class="muted small">Em andamento</span><strong>{{ d.openOrders }}</strong></div>
        <div class="card kpi"><span class="muted small">Cancelados</span><strong>{{ d.cancelledOrders }}</strong></div>
      </div>
      <div class="grid-2">
        <section class="card">
          <h2>Por unidade</h2>
          <div class="table-wrap"><table class="table">
            <thead><tr><th>Unidade</th><th class="right">Pedidos</th><th class="right">Faturamento</th><th class="right">Ticket</th><th class="right">Abertos</th></tr></thead>
            <tbody>@for (u of d.byUnit; track u.unitId) {
              <tr><td>{{ u.unitName }}</td><td class="right">{{ u.orders }}</td><td class="right">{{ u.revenue | currency: 'BRL' }}</td>
                <td class="right">{{ u.averageTicket | currency: 'BRL' }}</td><td class="right">{{ u.openOrders }}</td></tr>
            } @empty { <tr><td colspan="5" class="muted">Sem pedidos no período.</td></tr> }</tbody>
          </table></div>
        </section>
        <section class="card">
          <h2>Por status</h2>
          @for (s of d.byStatus; track s.status) {
            <div class="bar-row">
              <span class="small">{{ label[s.status] }}</span>
              <div class="bar"><div [style.width.%]="pct(s.count, d)"></div></div>
              <span class="small right">{{ s.count }}</span>
            </div>
          } @empty { <p class="muted">Sem pedidos no período.</p> }
        </section>
      </div>
      <section class="card">
        <h2>Itens mais vendidos</h2>
        <div class="table-wrap"><table class="table">
          <thead><tr><th>Item</th><th class="right">Quantidade</th><th class="right">Receita</th></tr></thead>
          <tbody>@for (t of d.topItems; track t.name) {
            <tr><td>{{ t.name }}</td><td class="right">{{ t.quantity }}</td><td class="right">{{ t.revenue | currency: 'BRL' }}</td></tr>
          } @empty { <tr><td colspan="3" class="muted">Sem dados.</td></tr> }</tbody>
        </table></div>
      </section>
      <p class="small muted">Faturamento e ticket médio consideram pedidos não cancelados e que já saíram de "aguardando pagamento".</p>
    }
  `,
  styles: `
    :host { display: flex; flex-direction: column; gap: 1rem; }
    .tight { gap: .35rem; }
    .title { margin: 0; font-size: clamp(2.2rem, 4vw, 3rem); line-height: .95; }
    .filters { align-items: flex-end; flex-wrap: wrap; }
    .kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: .75rem; }
    .kpi { display: flex; flex-direction: column; gap: .35rem; }
    .kpi .small { font: 600 .72rem var(--font-mono); letter-spacing: .08em; text-transform: uppercase; }
    .kpi strong { font: 800 1.9rem var(--font-display); letter-spacing: -0.02em; }
    .bar-row { display: grid; grid-template-columns: 150px 1fr 40px; gap: .6rem; align-items: center; margin: .45rem 0; }
    .bar { background: var(--surface-2); border-radius: 999px; height: 12px; overflow: hidden; }
    .bar > div { background: var(--brand); height: 100%; border-radius: 999px; }
    .right { font-family: var(--font-mono); }
  `
})
export class DashboardPage implements OnInit {
  private readonly api = inject(AdminApi);
  private readonly ui = inject(UiService);
  protected readonly label = STATUS_LABEL;
  protected readonly units = signal<UnitAdmin[]>([]);
  protected readonly data = signal<Dashboard | null>(null);
  protected unitId: string | null = null;
  protected from = todayInput();
  protected to = todayInput();

  async ngOnInit() {
    const d = new Date(); d.setDate(d.getDate() - 6);
    this.from = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    try {
      this.units.set(await firstValueFrom(this.api.units()));
      if (this.units().length === 1) this.unitId = this.units()[0].id;
    } catch (e) { this.ui.error(errorMessage(e)); }
    await this.load();
  }

  async load() {
    try { this.data.set(await firstValueFrom(this.api.dashboard({ unitId: this.unitId, from: startOfDayIso(this.from), to: endOfDayIso(this.to) }))); }
    catch (e) { this.ui.error(errorMessage(e)); }
  }

  pct(count: number, d: Dashboard) { return d.totalOrders ? (count / d.totalOrders) * 100 : 0; }
}
