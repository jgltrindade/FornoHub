import { CurrencyPipe, DatePipe } from '@angular/common';
import { Component, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { errorMessage } from '../../core/http-errors';
import { OrderSummary } from '../../core/models';
import { RealtimeService } from '../../core/realtime.service';
import { StatusBadge } from '../../shared/status-badge';
import { StoreApi } from '../store.api';

@Component({
  selector: 'app-my-orders-page',
  imports: [CurrencyPipe, DatePipe, RouterLink, StatusBadge],
  template: `
    <div class="container stack">
      <h1>Meus pedidos</h1>
      @if (error()) { <div class="alert error">{{ error() }}</div> }
      @for (o of orders(); track o.id) {
        <a class="card row between order" [routerLink]="['/pedido', o.id]">
          <div class="stack tight">
            <strong>#{{ o.code }} • {{ o.storeUnitName }}</strong>
            <span class="small muted">{{ o.createdAt | date: 'dd/MM/yyyy HH:mm' }} • {{ o.itemCount }} item(ns)</span>
          </div>
          <div class="row">
            <app-status-badge [status]="o.status" />
            <span class="price">{{ o.total | currency: 'BRL' }}</span>
          </div>
        </a>
      } @empty {
        @if (!loading()) { <div class="empty">Você ainda não fez pedidos. <a routerLink="/">Começar</a></div> }
      }
      @if (page() < totalPages()) { <button class="btn" (click)="load(page() + 1)">Carregar mais</button> }
    </div>
  `,
  styles: `.order { text-decoration: none; color: inherit; flex-wrap: wrap; } .tight { gap: .15rem; }`
})
export class MyOrdersPage implements OnInit {
  private readonly api = inject(StoreApi);
  private readonly realtime = inject(RealtimeService);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly orders = signal<OrderSummary[]>([]);
  protected readonly page = signal(1);
  protected readonly totalPages = signal(1);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);

  ngOnInit() {
    void this.load(1);
    this.realtime.events.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(e =>
      this.orders.update(list => list.some(o => o.id === e.order.id) ? list.map(o => o.id === e.order.id ? e.order : o) : [e.order, ...list]));
  }

  async load(page: number) {
    this.loading.set(true);
    try {
      const res = await firstValueFrom(this.api.myOrders(page));
      this.orders.update(list => page === 1 ? res.items : [...list, ...res.items]);
      this.page.set(res.page);
      this.totalPages.set(res.totalPages);
    } catch (e) { this.error.set(errorMessage(e)); }
    finally { this.loading.set(false); }
  }
}
