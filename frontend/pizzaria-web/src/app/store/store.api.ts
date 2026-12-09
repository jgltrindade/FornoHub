import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import {
  ZipLookup,
  Address, CartRequest, CheckoutRequest, CustomerAddress, EligibleUnit, FulfillmentType, OrderDetail,
  OrderSummary, Paged, Quote, UnitCatalog, UnitPublic
} from '../core/models';

@Injectable({ providedIn: 'root' })
export class StoreApi {
  private readonly http = inject(HttpClient);
  private readonly base = '/api/v1';

  units(fulfillment?: FulfillmentType): Observable<UnitPublic[]> {
    const params = fulfillment ? new HttpParams().set('fulfillment', fulfillment) : undefined;
    return this.http.get<UnitPublic[]>(`${this.base}/units`, { params });
  }
  /** CEP no corpo (não na URL): devolve o endereço e as unidades que entregam nele. */
  zipLookup(zipCode: string) { return this.http.post<ZipLookup>(`${this.base}/units/zip-lookup`, { zipCode }); }
  deliveryUnits(address: Address) { return this.http.post<EligibleUnit[]>(`${this.base}/units/delivery-eligibility`, { address }); }
  catalog(unitId: string) { return this.http.get<UnitCatalog>(`${this.base}/units/${unitId}/catalog`); }
  quote(request: CartRequest) { return this.http.post<Quote>(`${this.base}/cart/quote`, request); }
  checkout(request: CheckoutRequest) { return this.http.post<OrderDetail>(`${this.base}/orders`, request); }

  myOrders(page = 1) { return this.http.get<Paged<OrderSummary>>(`${this.base}/me/orders`, { params: { page, pageSize: 20 } }); }
  order(id: string) { return this.http.get<OrderDetail>(`${this.base}/orders/${id}`); }
  cancel(id: string) { return this.http.post<OrderDetail>(`${this.base}/orders/${id}/status`, { status: 'Cancelled', note: 'Cancelado pelo cliente' }); }
  retryPayment(id: string, paymentSimulation?: string) { return this.http.post<OrderDetail>(`${this.base}/orders/${id}/payments`, { paymentSimulation }); }
  syncPayment(id: string) { return this.http.post<OrderDetail>(`${this.base}/orders/${id}/payments/sync`, {}); }

  addresses() { return this.http.get<CustomerAddress[]>(`${this.base}/me/addresses`); }
  createAddress(label: string, address: Address) { return this.http.post<CustomerAddress>(`${this.base}/me/addresses`, { label, address }); }
  updateAddress(id: string, label: string, address: Address) { return this.http.put<CustomerAddress>(`${this.base}/me/addresses/${id}`, { label, address }); }
  deleteAddress(id: string) { return this.http.delete(`${this.base}/me/addresses/${id}`); }
  updateProfile(name: string, phone: string | null) { return this.http.put(`${this.base}/me/profile`, { name, phone }); }
}
