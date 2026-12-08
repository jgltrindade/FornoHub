import { effect, inject, Injectable, OnDestroy, signal } from '@angular/core';
import { HubConnection, HubConnectionBuilder, HubConnectionState, LogLevel } from '@microsoft/signalr';
import { Subject, Subscription } from 'rxjs';
import { AuthService } from './auth.service';
import { demoEvents } from './demo-mode';
import { OrderSummary } from './models';

export type OrderEventType = 'OrderCreated' | 'OrderStatusChanged' | 'PaymentStatusChanged';
export interface OrderEvent { type: OrderEventType; order: OrderSummary; }

/**
 * Conexão SignalR do usuário autenticado. Os grupos são definidos pelo servidor (cliente → próprios pedidos;
 * funcionário → unidades vinculadas). Quando desconectado, as telas usam consulta REST periódica (fallback).
 */
@Injectable({ providedIn: 'root' })
export class RealtimeService implements OnDestroy {
  private readonly auth = inject(AuthService);
  private connection: HubConnection | null = null;
  private demoSub: Subscription | null = null;
  readonly connected = signal(false);
  readonly events = new Subject<OrderEvent>();

  constructor() {
    effect(() => {
      const user = this.auth.user();
      void this.stop().then(() => (user ? this.start() : undefined));
    });
  }

  private async start() {
    if (demoEvents) {
      // Demonstração (GitHub Pages): eventos vêm do backend simulado no navegador.
      this.demoSub = demoEvents.subscribe(e => this.events.next(e));
      this.connected.set(true);
      return;
    }
    const connection = new HubConnectionBuilder()
      .withUrl('/hubs/orders', { accessTokenFactory: () => this.auth.accessToken ?? '' })
      .withAutomaticReconnect([0, 2000, 5000, 10000, 30000])
      .configureLogging(LogLevel.Warning)
      .build();
    (['OrderCreated', 'OrderStatusChanged', 'PaymentStatusChanged'] as OrderEventType[]).forEach(type =>
      connection.on(type, (order: OrderSummary) => this.events.next({ type, order })));
    connection.onreconnecting(() => this.connected.set(false));
    connection.onreconnected(() => this.connected.set(true));
    connection.onclose(() => this.connected.set(false));
    this.connection = connection;
    try {
      await connection.start();
      this.connected.set(true);
    } catch {
      this.connected.set(false);
    }
  }

  private async stop() {
    this.demoSub?.unsubscribe();
    this.demoSub = null;
    const c = this.connection;
    this.connection = null;
    this.connected.set(false);
    if (c && c.state !== HubConnectionState.Disconnected) await c.stop().catch(() => undefined);
  }

  ngOnDestroy() { void this.stop(); }
}
