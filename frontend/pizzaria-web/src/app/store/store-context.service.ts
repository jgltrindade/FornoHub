import { computed, inject, Injectable, signal } from '@angular/core';
import { Address, FulfillmentType, UnitPublic } from '../core/models';
import { UiService } from '../core/ui.service';
import { CartStore } from './cart.store';

interface StoreContextState {
  fulfillment: FulfillmentType | null;
  unit: UnitPublic | null;
  deliveryAddress: Address | null;
  customerAddressId: string | null;
}

const STORAGE_KEY = 'fornohub.store-context';

/** Escolhas do cliente antes de montar o pedido: modalidade, unidade e endereço de entrega. */
@Injectable({ providedIn: 'root' })
export class StoreContextService {
  private readonly cart = inject(CartStore);
  private readonly ui = inject(UiService);
  private readonly state = signal<StoreContextState>(this.load());

  readonly fulfillment = computed(() => this.state().fulfillment);
  readonly unit = computed(() => this.state().unit);
  readonly deliveryAddress = computed(() => this.state().deliveryAddress);
  readonly customerAddressId = computed(() => this.state().customerAddressId);
  readonly isReady = computed(() => !!this.state().unit && !!this.state().fulfillment);

  /** Seleciona unidade/modalidade; se o carrinho tiver itens de outra unidade, pede confirmação. */
  async select(fulfillment: FulfillmentType, unit: UnitPublic, address: Address | null, customerAddressId: string | null): Promise<boolean> {
    const changed = await this.cart.changeUnit(unit.id, () =>
      this.ui.confirm(`Seu carrinho tem itens de outra unidade. Ao trocar para ${unit.name}, ele será esvaziado e o cardápio/preços serão recarregados.`,
        { title: 'Trocar de unidade?', confirmLabel: 'Trocar e limpar carrinho', danger: true }));
    if (!changed) return false;
    this.save({ fulfillment, unit, deliveryAddress: fulfillment === 'Delivery' ? address : null, customerAddressId: fulfillment === 'Delivery' ? customerAddressId : null });
    return true;
  }

  refreshUnit(unit: UnitPublic) {
    if (this.state().unit?.id === unit.id) this.save({ ...this.state(), unit });
  }

  private save(state: StoreContextState) {
    this.state.set(state);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }

  private load(): StoreContextState {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) return JSON.parse(raw) as StoreContextState;
    } catch { /* estado inválido */ }
    return { fulfillment: null, unit: null, deliveryAddress: null, customerAddressId: null };
  }
}
