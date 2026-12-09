import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Paged, OrderDetail, OrderStatus, OrderSummary } from '../core/models';
import {
  AddonAdmin, AuditLog, Category, ComboAdmin, Dashboard, DeliveryArea, Flavor, FlavorPrice, HoursRow, ProductDetail,
  ProductListItem, PromotionAdmin, SaveCombo, SaveProduct, SavePromotion, SaveUnit, Size, UnitAdmin, UnitSettings, UserListItem
} from './admin.models';

type Query = Record<string, string | number | boolean | null | undefined | string[]>;

function params(q: Query): HttpParams {
  let p = new HttpParams();
  for (const [k, v] of Object.entries(q)) {
    if (v === null || v === undefined || v === '') continue;
    if (Array.isArray(v)) v.forEach(x => (p = p.append(k, x)));
    else p = p.set(k, String(v));
  }
  return p;
}

/** Cliente das APIs de administração e operação. A autorização real é sempre do backend. */
@Injectable({ providedIn: 'root' })
export class AdminApi {
  private readonly http = inject(HttpClient);
  private readonly b = '/api/v1';

  // Unidades
  units() { return this.http.get<UnitAdmin[]>(`${this.b}/admin/units`); }
  unit(id: string) { return this.http.get<UnitAdmin>(`${this.b}/admin/units/${id}`); }
  createUnit(r: SaveUnit) { return this.http.post<UnitAdmin>(`${this.b}/admin/units`, r); }
  updateUnit(id: string, r: SaveUnit) { return this.http.put<UnitAdmin>(`${this.b}/admin/units/${id}`, r); }
  setUnitActive(id: string, isActive: boolean) { return this.http.patch(`${this.b}/admin/units/${id}/active`, { isActive }); }
  unitSettings(id: string, r: UnitSettings) { return this.http.put<UnitAdmin>(`${this.b}/admin/units/${id}/settings`, r); }
  unitHours(id: string, r: HoursRow[]) { return this.http.put<UnitAdmin>(`${this.b}/admin/units/${id}/hours`, r); }
  createArea(id: string, r: DeliveryArea) { return this.http.post<DeliveryArea>(`${this.b}/admin/units/${id}/delivery-areas`, r); }
  updateArea(id: string, areaId: string, r: DeliveryArea) { return this.http.put<DeliveryArea>(`${this.b}/admin/units/${id}/delivery-areas/${areaId}`, r); }
  deleteArea(id: string, areaId: string) { return this.http.delete(`${this.b}/admin/units/${id}/delivery-areas/${areaId}`); }

  // Catálogo
  categories() { return this.http.get<Category[]>(`${this.b}/categories`); }
  saveCategory(id: string | null, r: { name: string; description?: string | null; displayOrder: number }) {
    return id ? this.http.put(`${this.b}/categories/${id}`, r) : this.http.post<Category>(`${this.b}/categories`, r);
  }
  setCategoryActive(id: string, isActive: boolean) { return this.http.patch(`${this.b}/categories/${id}/active`, { isActive }); }

  products(q: Query = {}) { return this.http.get<Paged<ProductListItem>>(`${this.b}/products`, { params: params({ pageSize: 100, ...q }) }); }
  product(id: string) { return this.http.get<ProductDetail>(`${this.b}/products/${id}`); }
  saveProduct(id: string | null, r: SaveProduct) {
    return id ? this.http.put<ProductDetail>(`${this.b}/products/${id}`, r) : this.http.post<ProductDetail>(`${this.b}/products`, r);
  }
  setProductActive(id: string, isActive: boolean) { return this.http.patch(`${this.b}/products/${id}/active`, { isActive }); }
  setProductUnit(id: string, unitId: string, r: { price?: number | null; isAvailable: boolean; isVisible: boolean }) {
    return this.http.put<ProductDetail>(`${this.b}/products/${id}/units/${unitId}`, r);
  }
  removeProductUnit(id: string, unitId: string) { return this.http.delete(`${this.b}/products/${id}/units/${unitId}`); }
  setProductAddons(id: string, addonIds: string[]) { return this.http.put(`${this.b}/products/${id}/addons`, { addonIds }); }

  sizes() { return this.http.get<Size[]>(`${this.b}/pizza-sizes`); }
  saveSize(id: string | null, r: Omit<Size, 'id' | 'isActive'>) {
    return id ? this.http.put<Size>(`${this.b}/pizza-sizes/${id}`, r) : this.http.post<Size>(`${this.b}/pizza-sizes`, r);
  }
  setSizeActive(id: string, isActive: boolean) { return this.http.patch(`${this.b}/pizza-sizes/${id}/active`, { isActive }); }

  flavors(productId?: string) { return this.http.get<Flavor[]>(`${this.b}/pizza-flavors`, { params: params({ productId }) }); }
  saveFlavor(id: string | null, r: { productId: string; name: string; description?: string | null; ingredients?: string | null; displayOrder: number }) {
    return id ? this.http.put<Flavor>(`${this.b}/pizza-flavors/${id}`, r) : this.http.post<Flavor>(`${this.b}/pizza-flavors`, r);
  }
  setFlavorActive(id: string, isActive: boolean) { return this.http.patch(`${this.b}/pizza-flavors/${id}/active`, { isActive }); }
  flavorPrices(id: string) { return this.http.get<FlavorPrice[]>(`${this.b}/pizza-flavors/${id}/prices`); }
  setFlavorPrices(id: string, prices: { storeUnitId: string; pizzaSizeId: string; price: number | null; isAvailable: boolean }[]) {
    return this.http.put<FlavorPrice[]>(`${this.b}/pizza-flavors/${id}/prices`, { prices });
  }

  addons() { return this.http.get<AddonAdmin[]>(`${this.b}/addons`); }
  saveAddon(id: string | null, r: { name: string; description?: string | null; isCrust?: boolean }) {
    return id ? this.http.put<{ id: string }>(`${this.b}/addons/${id}`, r) : this.http.post<{ id: string }>(`${this.b}/addons`, r);
  }
  setAddonActive(id: string, isActive: boolean) { return this.http.patch(`${this.b}/addons/${id}/active`, { isActive }); }
  setAddonUnit(id: string, unitId: string, r: { price: number; isAvailable: boolean }) { return this.http.put(`${this.b}/addons/${id}/units/${unitId}`, r); }
  removeAddonUnit(id: string, unitId: string) { return this.http.delete(`${this.b}/addons/${id}/units/${unitId}`); }

  combos() { return this.http.get<ComboAdmin[]>(`${this.b}/combos`); }
  saveCombo(id: string | null, r: SaveCombo) {
    return id ? this.http.put<ComboAdmin>(`${this.b}/combos/${id}`, r) : this.http.post<ComboAdmin>(`${this.b}/combos`, r);
  }
  setComboActive(id: string, isActive: boolean) { return this.http.patch(`${this.b}/combos/${id}/active`, { isActive }); }
  setComboUnit(id: string, unitId: string, r: { price?: number | null; isAvailable: boolean }) { return this.http.put(`${this.b}/combos/${id}/units/${unitId}`, r); }
  removeComboUnit(id: string, unitId: string) { return this.http.delete(`${this.b}/combos/${id}/units/${unitId}`); }

  promotions(q: Query = {}) { return this.http.get<Paged<PromotionAdmin>>(`${this.b}/promotions`, { params: params({ pageSize: 100, ...q }) }); }
  savePromotion(id: string | null, r: SavePromotion) {
    return id ? this.http.put<PromotionAdmin>(`${this.b}/promotions/${id}`, r) : this.http.post<PromotionAdmin>(`${this.b}/promotions`, r);
  }
  setPromotionActive(id: string, isActive: boolean) { return this.http.patch(`${this.b}/promotions/${id}/active`, { isActive }); }

  users(q: Query = {}) { return this.http.get<Paged<UserListItem>>(`${this.b}/users`, { params: params({ pageSize: 100, ...q }) }); }
  createUser(r: { name: string; email: string; phone?: string | null; password: string; role: string; unitIds: string[] }) {
    return this.http.post<{ id: string }>(`${this.b}/users`, r);
  }
  updateUser(id: string, r: { name: string; phone?: string | null; role: string; isActive: boolean; unitIds: string[]; newPassword?: string | null }) {
    return this.http.put(`${this.b}/users/${id}`, r);
  }

  dashboard(q: Query) { return this.http.get<Dashboard>(`${this.b}/dashboard`, { params: params(q) }); }
  audit(q: Query) { return this.http.get<Paged<AuditLog>>(`${this.b}/audit-logs`, { params: params({ pageSize: 50, ...q }) }); }

  // Operação
  orders(q: { unitId?: string | null; statuses?: OrderStatus[]; from?: string; to?: string; code?: string; page?: number; pageSize?: number }) {
    return this.http.get<Paged<OrderSummary>>(`${this.b}/orders`, { params: params({ pageSize: 100, ...q } as Query) });
  }
  order(id: string) { return this.http.get<OrderDetail>(`${this.b}/orders/${id}`); }
  changeStatus(id: string, status: OrderStatus, note?: string) { return this.http.post<OrderDetail>(`${this.b}/orders/${id}/status`, { status, note }); }
  confirmOnSitePayment(id: string) { return this.http.post<OrderDetail>(`${this.b}/orders/${id}/payments/confirm-on-site`, {}); }
  syncPayment(id: string) { return this.http.post<OrderDetail>(`${this.b}/orders/${id}/payments/sync`, {}); }
}
