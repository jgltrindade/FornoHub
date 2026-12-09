import { Component, computed, input } from '@angular/core';
import { OrderStatus, PAYMENT_STATUS_LABEL, PaymentStatus, STATUS_LABEL } from '../core/models';

@Component({
  selector: 'app-status-badge',
  template: `<span class="badge" [class]="'badge ' + tone()">{{ label() }}</span>`
})
export class StatusBadge {
  readonly status = input<OrderStatus | null>(null);
  readonly payment = input<PaymentStatus | null>(null);
  /** Texto próprio para o status (ex.: "Entregue" para o cliente); o tom continua vindo do status. */
  readonly text = input<string | null>(null, { alias: 'label' });

  readonly label = computed(() => {
    const p = this.payment();
    return p ? `Pagamento ${PAYMENT_STATUS_LABEL[p].toLowerCase()}` : this.text() ?? STATUS_LABEL[this.status()!];
  });

  readonly tone = computed(() => {
    const p = this.payment();
    if (p) return p === 'Approved' ? 'ok' : p === 'Pending' ? 'warn' : 'danger';
    switch (this.status()) {
      case 'Completed': return 'ok';
      case 'Cancelled': return 'danger';
      case 'AwaitingPayment': return 'warn';
      case 'Received': return 'info';
      default: return 'brand';
    }
  });
}
