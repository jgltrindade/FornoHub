import { effect, inject, Injectable, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { buildCartRequest } from './cart-request';
import { CartStore } from './cart.store';
import { StoreApi } from './store.api';
import { StoreContextService } from './store-context.service';

/** Total do carrinho cotado pela unidade (RN-012), para o botão flutuante do carrinho. */
@Injectable({ providedIn: 'root' })
export class CartTotalService {
  private readonly api = inject(StoreApi);
  private readonly cart = inject(CartStore);
  private readonly context = inject(StoreContextService);
  private seq = 0;

  /** null enquanto não há itens, a cotação não chegou ou falhou. */
  readonly total = signal<number | null>(null);

  constructor() {
    effect(() => {
      const request = buildCartRequest(this.context, this.cart);
      const seq = ++this.seq;
      if (!request || request.items.length === 0) { this.total.set(null); return; }
      firstValueFrom(this.api.quote(request))
        .then(q => { if (seq === this.seq) this.total.set(q.total); })
        .catch(() => { if (seq === this.seq) this.total.set(null); });
    });
  }
}
