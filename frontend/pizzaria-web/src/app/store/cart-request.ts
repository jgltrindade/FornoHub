import { CartRequest } from '../core/models';
import { CartStore } from './cart.store';
import { StoreContextService } from './store-context.service';

/** Monta a requisição de cotação/checkout a partir do contexto e do carrinho. */
export function buildCartRequest(context: StoreContextService, cart: CartStore): CartRequest | null {
  const unit = context.unit();
  const fulfillment = context.fulfillment();
  if (!unit || !fulfillment) return null;
  return {
    storeUnitId: unit.id,
    fulfillmentType: fulfillment,
    deliveryAddress: fulfillment === 'Delivery' && !context.customerAddressId() ? context.deliveryAddress() : null,
    customerAddressId: fulfillment === 'Delivery' ? context.customerAddressId() : null,
    couponCode: cart.couponCode(),
    items: cart.toItems()
  };
}
