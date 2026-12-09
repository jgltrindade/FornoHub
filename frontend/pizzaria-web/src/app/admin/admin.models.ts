import { Address, DayOfWeek, DiscountType, OrderStatus, ProductType, ComboItemType, UserRole, StoreHours } from '../core/models';

export interface DeliveryArea {
  id?: string; name: string; neighborhood?: string | null; zipCodeStart?: string | null; zipCodeEnd?: string | null;
  fee?: number | null; minimumOrderValue?: number | null; isActive: boolean;
}
export interface UnitSettings {
  isAcceptingOrders: boolean; offersDelivery: boolean; offersPickup: boolean; deliveryFee: number; minimumOrderValue: number;
  estimatedPrepMinutes: number; estimatedDeliveryMinutes: number;
  acceptsOnlinePayment: boolean; acceptsCashOnSite: boolean; acceptsCardOnSite: boolean;
}
export interface UnitAdmin extends UnitSettings {
  id: string; name: string; code: string; phone: string; address: Address; timeZoneId: string; isActive: boolean;
  isOpenNow: boolean; hours: StoreHours[]; deliveryAreas: DeliveryArea[];
}
export interface SaveUnit { name: string; code: string; phone: string; address: Address; timeZoneId: string; }
export interface HoursRow { dayOfWeek: DayOfWeek; openTime: string; closeTime: string; isClosed: boolean; }

export interface Category { id: string; name: string; description?: string | null; displayOrder: number; isActive: boolean; productCount: number; }
export interface ProductListItem { id: string; name: string; categoryId: string; categoryName: string; type: ProductType; isActive: boolean; displayOrder: number; imageUrl?: string; unitCount: number; }
export interface UnitProduct { storeUnitId: string; storeUnitName: string; price?: number | null; isAvailable: boolean; isVisible: boolean; }
export interface ProductDetail {
  id: string; name: string; description?: string | null; imageUrl?: string | null; categoryId: string; type: ProductType; isActive: boolean;
  displayOrder: number; units: UnitProduct[]; addonIds: string[]; offersCrust: boolean;
}
export interface SaveProduct { categoryId: string; name: string; description?: string | null; imageUrl?: string | null; type: ProductType; displayOrder: number; offersCrust?: boolean; }
export interface Size { id: string; name: string; description?: string | null; slices: number; diameterCm?: number | null; maxFlavors: number; displayOrder: number; isActive: boolean; }
export interface Flavor { id: string; productId: string; productName: string; name: string; description?: string | null; ingredients?: string | null; displayOrder: number; isActive: boolean; }
export interface FlavorPrice { storeUnitId: string; pizzaSizeId: string; price: number; isAvailable: boolean; }
export interface UnitAddon { storeUnitId: string; storeUnitName: string; price: number; isAvailable: boolean; }
export interface AddonAdmin { id: string; name: string; description?: string | null; isActive: boolean; units: UnitAddon[]; productIds: string[]; isCrust: boolean; }

export interface ComboItemAdmin { id?: string; type: ComboItemType; productId: string; productName?: string; pizzaSizeId?: string | null; pizzaSizeName?: string; quantity: number; }
export interface UnitComboAdmin { storeUnitId: string; storeUnitName: string; price?: number | null; isAvailable: boolean; }
export interface ComboAdmin {
  id: string; name: string; description?: string | null; imageUrl?: string | null; price: number; validFrom?: string | null; validUntil?: string | null;
  isActive: boolean; items: ComboItemAdmin[]; units: UnitComboAdmin[];
}
export interface SaveCombo {
  name: string; description?: string | null; imageUrl?: string | null; price: number; validFrom?: string | null; validUntil?: string | null;
  items: { type: ComboItemType; productId: string; pizzaSizeId?: string | null; quantity: number }[];
}

export interface PromotionAdmin {
  id: string; name: string; description?: string | null; couponCode?: string | null; discountType: DiscountType; discountValue: number;
  minimumOrderValue?: number | null; validFrom: string; validUntil: string; isActive: boolean;
  unitIds: string[]; productIds: string[]; categoryIds: string[];
}
export type SavePromotion = Omit<PromotionAdmin, 'id' | 'isActive'>;

export interface UserListItem { id: string; name: string; email: string; phone?: string | null; role: UserRole; isActive: boolean; unitIds: string[]; createdAt: string; }

export interface Dashboard {
  from: string; to: string; totalOrders: number; cancelledOrders: number; openOrders: number; revenue: number; averageTicket: number;
  byStatus: { status: OrderStatus; count: number }[];
  byUnit: { unitId: string; unitName: string; orders: number; revenue: number; averageTicket: number; openOrders: number }[];
  topItems: { name: string; quantity: number; revenue: number }[];
}
export interface AuditLog { id: string; createdAt: string; userId?: string; userName?: string; entityType: string; entityKey: string; action: string; changes?: string; }
