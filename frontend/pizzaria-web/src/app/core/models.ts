export type FulfillmentType = 'Delivery' | 'Pickup';
export type OrderStatus =
  | 'AwaitingPayment' | 'Received' | 'Confirmed' | 'Preparing'
  | 'ReadyForPickup' | 'OutForDelivery' | 'Completed' | 'Cancelled';
export type PaymentStatus = 'Pending' | 'Approved' | 'Rejected' | 'Cancelled' | 'Refunded' | 'NotRequired';
export type PaymentMethod = 'Online' | 'CashOnSite' | 'CardOnSite';
export type UserRole = 'Customer' | 'OwnerAdmin' | 'UnitManager' | 'Attendant' | 'Kitchen' | 'Courier';
export type ProductType = 'Simple' | 'Pizza';
export type OrderItemKind = 'Product' | 'Pizza' | 'Combo';
export type ComboItemType = 'Product' | 'PizzaSlot';
export type DiscountType = 'Percentage' | 'FixedAmount';
export type DayOfWeek = 'Sunday' | 'Monday' | 'Tuesday' | 'Wednesday' | 'Thursday' | 'Friday' | 'Saturday';

export const DAYS: DayOfWeek[] = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
export const DAY_LABEL: Record<DayOfWeek, string> = {
  Monday: 'Segunda', Tuesday: 'Terça', Wednesday: 'Quarta', Thursday: 'Quinta',
  Friday: 'Sexta', Saturday: 'Sábado', Sunday: 'Domingo'
};
export const STATUS_LABEL: Record<OrderStatus, string> = {
  AwaitingPayment: 'Aguardando pagamento', Received: 'Recebido', Confirmed: 'Confirmado',
  Preparing: 'Em preparo', ReadyForPickup: 'Pronto', OutForDelivery: 'Saiu para entrega',
  Completed: 'Concluído', Cancelled: 'Cancelado'
};
export const PAYMENT_STATUS_LABEL: Record<PaymentStatus, string> = {
  Pending: 'Pendente', Approved: 'Aprovado', Rejected: 'Recusado', Cancelled: 'Cancelado',
  Refunded: 'Estornado', NotRequired: 'Não exigido'
};
export const PAYMENT_METHOD_LABEL: Record<PaymentMethod, string> = {
  Online: 'Pagamento online', CashOnSite: 'Dinheiro na entrega/retirada', CardOnSite: 'Cartão na entrega/retirada'
};
export const ROLE_LABEL: Record<UserRole, string> = {
  Customer: 'Cliente', OwnerAdmin: 'Administrador', UnitManager: 'Gerente de unidade',
  Attendant: 'Atendente', Kitchen: 'Cozinha', Courier: 'Entregador'
};
export const FULFILLMENT_LABEL: Record<FulfillmentType, string> = { Delivery: 'Entrega', Pickup: 'Retirada' };

export interface Address {
  street: string; number: string; complement?: string | null; neighborhood: string;
  city: string; state: string; zipCode: string; reference?: string | null;
}

export interface Paged<T> { items: T[]; page: number; pageSize: number; totalCount: number; totalPages: number; }

export interface UnitRef { id: string; name: string; code: string; }
export interface CurrentUser {
  id: string; name: string; email: string; phone?: string | null; role: UserRole; allUnits: boolean; units: UnitRef[];
}
export interface AuthResponse { accessToken: string; accessTokenExpiresAt: string; refreshToken: string; user: CurrentUser; }

export interface StoreHours { dayOfWeek: DayOfWeek; openTime: string; closeTime: string; isClosed: boolean; }
export interface UnitPublic {
  id: string; name: string; code: string; phone: string; address: Address;
  offersDelivery: boolean; offersPickup: boolean; isAcceptingOrders: boolean; isOpenNow: boolean;
  deliveryFee: number; minimumOrderValue: number; estimatedPrepMinutes: number; estimatedDeliveryMinutes: number;
  paymentMethods: PaymentMethod[]; hours: StoreHours[];
}
export interface EligibleUnit { unit: UnitPublic; areaName: string; deliveryFee: number; minimumOrderValue: number; estimatedMinutes: number; }
/** Consulta de CEP: endereço (campos vazios quando a base não informa) e unidades que entregam. */
export type ZipLookupStatus = 'Found' | 'NotFound' | 'Unavailable';
export interface ZipLookup {
  zipCode: string; status: ZipLookupStatus; units: EligibleUnit[];
  address: { street: string; neighborhood: string; city: string; state: string } | null;
}

export interface CatalogAddon { id: string; name: string; description?: string; price: number; }
export interface CatalogSize { id: string; name: string; description?: string; slices: number; diameterCm?: number; maxFlavors: number; }
export interface CatalogFlavor { id: string; name: string; description?: string; ingredients?: string; prices: { sizeId: string; price: number }[]; }
export interface CatalogProduct {
  id: string; categoryId: string; name: string; description?: string; imageUrl?: string; type: ProductType;
  price?: number | null; startingPrice?: number | null; addons: CatalogAddon[]; sizes: CatalogSize[]; flavors: CatalogFlavor[];
  /** Bordas da unidade (uma por pizza). Vazio quando a pizza não oferece borda. */
  crusts: CatalogAddon[];
}
export interface CatalogCategory { id: string; name: string; description?: string; products: CatalogProduct[]; }
export interface CatalogComboItem {
  id: string; type: ComboItemType; productId?: string; name: string; quantity: number;
  pizzaSizeId?: string; sizeName?: string; maxFlavors?: number;
}
export interface CatalogCombo { id: string; name: string; description?: string; imageUrl?: string; price: number; items: CatalogComboItem[]; }
export interface UnitCatalog { unit: UnitPublic; categories: CatalogCategory[]; combos: CatalogCombo[]; pizzaPricingRule: string; }

export interface CartItemRequest {
  kind: OrderItemKind; productId?: string; comboId?: string; pizzaSizeId?: string;
  flavorIds: string[]; addonIds: string[]; quantity: number; notes?: string;
  /** Borda escolhida (uma só). Nula = tradicional. */
  crustId?: string | null;
  comboPizzas: { comboItemId: string; flavorIds: string[]; crustId?: string | null }[];
}
export interface CartRequest {
  storeUnitId: string; fulfillmentType: FulfillmentType; deliveryAddress?: Address | null;
  customerAddressId?: string | null; couponCode?: string | null; items: CartItemRequest[];
}
export interface CheckoutRequest extends CartRequest {
  paymentMethod: PaymentMethod; notes?: string; contactPhone?: string; clientRequestId?: string; paymentSimulation?: string;
}
export interface QuoteLine {
  index: number; kind: OrderItemKind; name: string; sizeName?: string; flavors: string[];
  addons: { id: string; name: string; price: number }[];
  components: { name: string; quantity: number; sizeName?: string; flavors: string[]; crust?: { id: string; name: string; price: number } | null }[];
  quantity: number; unitPrice: number; addonsUnitPrice: number; lineTotal: number; notes?: string;
  crust?: { id: string; name: string; price: number } | null; crustUnitPrice: number;
}
export interface Quote {
  storeUnitId: string; storeUnitName: string; fulfillmentType: FulfillmentType; lines: QuoteLine[];
  subtotal: number; discountTotal: number; deliveryFee: number; total: number;
  promotion?: { id: string; name: string; couponCode?: string; discount: number } | null;
  deliveryAreaName?: string; minimumOrderValue: number; estimatedMinutes: number;
  paymentMethods: PaymentMethod[]; blockers: string[]; canCheckout: boolean; pizzaPricingRule: string;
}

export interface OrderSummary {
  id: string; code: string; storeUnitId: string; storeUnitName: string; customerId: string; customerName: string;
  fulfillmentType: FulfillmentType; status: OrderStatus; paymentMethod: PaymentMethod; paymentStatus: PaymentStatus;
  total: number; itemCount: number; createdAt: string; updatedAt: string;
}
export interface OrderItem {
  id: string; kind: OrderItemKind; name: string; description?: string; sizeName?: string; quantity: number;
  unitPrice: number; addonsUnitPrice: number; lineTotal: number; notes?: string;
  flavors: { name: string; price: number }[]; addons: { name: string; unitPrice: number }[]; components: OrderItem[];
  crustName?: string | null; crustUnitPrice: number;
}
export interface OrderDetail extends OrderSummary {
  customerPhone?: string; deliveryAddress?: Address | null; deliveryAreaName?: string; notes?: string;
  subtotal: number; discountTotal: number; deliveryFee: number; promotionName?: string; couponCode?: string;
  estimatedMinutes: number; items: OrderItem[];
  history: { fromStatus?: OrderStatus; toStatus: OrderStatus; changedAt: string; changedByName: string; note?: string }[];
  payments: { id: string; provider: string; method: PaymentMethod; amount: number; status: PaymentStatus; statusDetail?: string; createdAt: string }[];
  allowedTransitions: OrderStatus[]; canRetryPayment: boolean; canConfirmOnSitePayment: boolean;
}
export interface CustomerAddress { id: string; label: string; address: Address; }

export function emptyAddress(): Address {
  return { street: '', number: '', complement: '', neighborhood: '', city: '', state: '', zipCode: '', reference: '' };
}
