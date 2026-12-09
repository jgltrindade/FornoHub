/* eslint-disable @typescript-eslint/no-explicit-any */
import { HttpErrorResponse, HttpInterceptorFn, HttpParams, HttpRequest, HttpResponse } from '@angular/common/http';
import { catchError, from, map, mergeMap, of, Subject, throwError, timer } from 'rxjs';
import type { OrderEvent, OrderEventType } from '../core/realtime.service';
import {
  Address, AuthResponse, CartItemRequest, CartRequest, CatalogCombo, CatalogProduct, CurrentUser, DayOfWeek, EligibleUnit,
  FulfillmentType, OrderDetail, OrderItem, OrderItemKind, OrderStatus, OrderSummary, Paged, PaymentMethod, PaymentStatus, Quote,
  UnitCatalog, UnitPublic, UserRole
} from '../core/models';
import { Dashboard } from '../admin/admin.models';
import { clearDb, DEMO_PASSWORD, DemoDb, loadDb, OrderRec, PIZZA_DOCE_IMAGE, saveDb, seedDb, UnitRec, UserRec } from './demo-db';

/**
 * Backend simulado para a versão de demonstração publicada no GitHub Pages (sem servidor).
 * Reproduz as regras da API .NET: catálogo por unidade, regra de preço da pizza (maior sabor), promoções,
 * taxa/área de entrega, máquina de estados do pedido, pagamento simulado e permissões por perfil/unidade.
 */

// ---------------------------------------------------------------- infraestrutura

class DemoError {
  constructor(readonly status: number, readonly title: string, readonly errors?: string[]) {}
}
function fail(status: number, title: string, errors?: string[]): never { throw new DemoError(status, title, errors); }

const PRICING_RULE = 'Maior preço entre os sabores';
const MANAGERS: UserRole[] = ['OwnerAdmin', 'UnitManager'];
const STAFF: UserRole[] = ['OwnerAdmin', 'UnitManager', 'Attendant', 'Kitchen', 'Courier'];
const DAYS: DayOfWeek[] = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

let db: DemoDb = null as unknown as DemoDb; // inicializado no fim do módulo (após as funções auxiliares)
let lastUser: UserRec | null = null;

/** Eventos "em tempo real" da demonstração (substituem o SignalR). */
export const demoEvents = new Subject<OrderEvent>();

/** Restaura os dados iniciais da demonstração. */
export function resetDemo() {
  clearDb();
  db = seedWithOrders();
  saveDb(db);
}

const newId = () => crypto.randomUUID();
const round = (n: number) => Math.round(n * 100) / 100;
const money = (n: number) => n.toFixed(2).replace('.', ',');
const normalize = (s?: string | null) => (s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase().replace(/\s+/g, ' ');
const zipDigits = (s?: string | null) => (s ?? '').replace(/\D/g, '');
const byOrder = <T extends { displayOrder: number; name: string }>(a: T, b: T) => a.displayOrder - b.displayOrder || a.name.localeCompare(b.name);

function paged<T>(items: T[], q: HttpParams, defaultSize = 20): Paged<T> {
  const page = Math.max(1, Number(q.get('page') ?? 1));
  const pageSize = Math.max(1, Number(q.get('pageSize') ?? defaultSize));
  return {
    items: items.slice((page - 1) * pageSize, page * pageSize), page, pageSize,
    totalCount: items.length, totalPages: Math.max(1, Math.ceil(items.length / pageSize))
  };
}

// ---------------------------------------------------------------- interceptor

interface Ctx { method: string; segs: string[]; q: HttpParams; body: any; user: UserRec | null; }
type Handler = (ctx: Ctx, p: Record<string, string>) => unknown;
const routes: { method: string; parts: string[]; handler: Handler }[] = [];
const route = (method: string, pattern: string, handler: Handler) => routes.push({ method, parts: pattern.split('/'), handler });

function userFrom(req: HttpRequest<unknown>): UserRec | null {
  const token = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '') ?? '';
  if (!token.startsWith('demo.')) return null;
  const user = db.users.find(u => u.id === token.slice(5));
  return user?.isActive ? user : null;
}

function dispatch(req: HttpRequest<unknown>): unknown {
  const path = req.url.split('?')[0].replace(/^\/api\/v1\//, '');
  const segs = path.split('/').filter(Boolean);
  const ctx: Ctx = { method: req.method, segs, q: req.params, body: req.body ?? {}, user: userFrom(req) };
  if (ctx.user) lastUser = ctx.user;
  for (const r of routes) {
    if (r.method !== req.method || r.parts.length !== segs.length) continue;
    const params: Record<string, string> = {};
    if (r.parts.every((part, i) => part.startsWith(':') ? ((params[part.slice(1)] = decodeURIComponent(segs[i])), true) : part === segs[i])) {
      return r.handler(ctx, params);
    }
  }
  return fail(404, 'Recurso não disponível na demonstração.');
}

export const demoBackendInterceptor: HttpInterceptorFn = (req, next) => {
  if (!req.url.startsWith('/api/')) return next(req);
  const toError = (e: unknown) => {
    const err = e instanceof DemoError ? e : new DemoError(500, 'Erro inesperado na demonstração.');
    if (!(e instanceof DemoError)) console.error(e);
    return throwError(() => new HttpErrorResponse({
      status: err.status, url: req.url, statusText: err.title,
      error: { title: err.title, status: err.status, ...(err.errors?.length ? { errors: err.errors } : {}) }
    }));
  };
  return timer(120 + Math.random() * 180).pipe(mergeMap(() => {
    try {
      // Rotas podem ser assíncronas (ex.: consulta de CEP no ViaCEP).
      const out = dispatch(req);
      return (out instanceof Promise ? from(out) : of(out)).pipe(
        map(body => {
          if (req.method !== 'GET') saveDb(db);
          return new HttpResponse({ status: body === undefined ? 204 : 200, body: body ?? null, url: req.url });
        }),
        catchError(toError));
    } catch (e) {
      return toError(e);
    }
  }));
};

// ---------------------------------------------------------------- autorização

function requireUser(ctx: Ctx): UserRec { return ctx.user ?? fail(401, 'Sessão expirada. Entre novamente.'); }
function requireRole(ctx: Ctx, ...roles: UserRole[]): UserRec {
  const user = requireUser(ctx);
  if (!roles.includes(user.role)) fail(403, 'Você não tem permissão para esta ação.');
  return user;
}
const unitIdsOf = (user: UserRec) => user.role === 'OwnerAdmin' ? db.units.map(u => u.id) : user.unitIds;
const canAccessUnit = (user: UserRec, unitId: string) => user.role === 'OwnerAdmin' || user.unitIds.includes(unitId);
function requireUnitAccess(user: UserRec, unitId: string) {
  if (!canAccessUnit(user, unitId)) fail(403, 'Você não tem acesso a esta unidade.');
}

function audit(user: UserRec | null, entityType: string, entityKey: string, action: string, changes?: unknown) {
  db.audit.unshift({
    id: newId(), createdAt: new Date().toISOString(), userId: user?.id, userName: user?.name ?? 'Sistema',
    entityType, entityKey, action, changes: changes === undefined ? undefined : JSON.stringify(changes)
  });
  if (db.audit.length > 500) db.audit.length = 500;
}

// ---------------------------------------------------------------- unidades

function localNow(timeZone: string) {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone, weekday: 'long', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(new Date());
  const get = (t: string) => parts.find(p => p.type === t)?.value ?? '0';
  return { day: get('weekday') as DayOfWeek, minutes: Number(get('hour')) * 60 + Number(get('minute')) };
}
const toMinutes = (t: string) => { const [h, m] = t.split(':').map(Number); return h * 60 + (m || 0); };

function isOpenNow(u: UnitRec): boolean {
  const { day, minutes } = localNow(u.timeZoneId || 'America/Sao_Paulo');
  const yesterday = DAYS[(DAYS.indexOf(day) + 6) % 7];
  return u.hours.filter(h => !h.isClosed).some(h => {
    const open = toMinutes(h.openTime), close = toMinutes(h.closeTime);
    const crosses = close <= open;
    if (h.dayOfWeek === day && (crosses ? minutes >= open : minutes >= open && minutes < close)) return true;
    return h.dayOfWeek === yesterday && crosses && minutes < close;
  });
}

function paymentMethodsOf(u: UnitRec): PaymentMethod[] {
  return [
    ...(u.acceptsOnlinePayment ? ['Online' as const] : []),
    ...(u.acceptsCashOnSite ? ['CashOnSite' as const] : []),
    ...(u.acceptsCardOnSite ? ['CardOnSite' as const] : [])
  ];
}

function unitPublic(u: UnitRec): UnitPublic {
  return {
    id: u.id, name: u.name, code: u.code, phone: u.phone, address: u.address, offersDelivery: u.offersDelivery, offersPickup: u.offersPickup,
    isAcceptingOrders: u.isAcceptingOrders, isOpenNow: isOpenNow(u), deliveryFee: u.deliveryFee, minimumOrderValue: u.minimumOrderValue,
    estimatedPrepMinutes: u.estimatedPrepMinutes, estimatedDeliveryMinutes: u.estimatedDeliveryMinutes, paymentMethods: paymentMethodsOf(u),
    hours: u.hours
  };
}

function findUnit(id: string): UnitRec { return db.units.find(u => u.id === id) ?? fail(404, 'Unidade não encontrada.'); }

function matchArea(u: UnitRec, address: Address) {
  return u.deliveryAreas.find(a => {
    if (!a.isActive) return false;
    if (a.neighborhood && address.neighborhood && normalize(a.neighborhood) === normalize(address.neighborhood)) return true;
    const zip = zipDigits(address.zipCode);
    if (zip.length === 8 && a.zipCodeStart) {
      const start = zipDigits(a.zipCodeStart), end = a.zipCodeEnd ? zipDigits(a.zipCodeEnd) : start;
      return zip >= start && zip <= end;
    }
    return false;
  });
}

route('GET', 'units', ctx => {
  const f = ctx.q.get('fulfillment') as FulfillmentType | null;
  return db.units.filter(u => u.isActive && (!f || (f === 'Delivery' ? u.offersDelivery : u.offersPickup)))
    .sort((a, b) => a.name.localeCompare(b.name)).map(unitPublic);
});

route('POST', 'units/delivery-eligibility', ctx => {
  const address = ctx.body.address as Address;
  if (!address?.neighborhood && !address?.zipCode) fail(400, 'Informe o endereço.', ['Informe o bairro ou o CEP.']);
  return db.units.filter(u => u.isActive && u.offersDelivery).flatMap((u): EligibleUnit[] => {
    const area = matchArea(u, address);
    return area ? [{
      unit: unitPublic(u), areaName: area.name, deliveryFee: area.fee ?? u.deliveryFee,
      minimumOrderValue: area.minimumOrderValue ?? u.minimumOrderValue, estimatedMinutes: u.estimatedPrepMinutes + u.estimatedDeliveryMinutes
    }] : [];
  });
});

/**
 * CEP real: a demonstração (sem servidor) consulta o ViaCEP direto do navegador, como o backend faz.
 * Fora do ar ou lento: Unavailable, e a elegibilidade usa só a faixa de CEP.
 */
route('POST', 'units/zip-lookup', async ctx => {
  const raw = String(ctx.body?.zipCode ?? '');
  if (!/^\d{5}-?\d{3}$/.test(raw)) fail(400, 'Dados inválidos.', ['CEP inválido.']);
  const zipCode = zipDigits(raw);
  let status: 'Found' | 'NotFound' | 'Unavailable' = 'Unavailable';
  let address: { street: string; neighborhood: string; city: string; state: string } | null = null;
  try {
    const res = await fetch(`https://viacep.com.br/ws/${zipCode}/json/`, { signal: AbortSignal.timeout(4000) });
    if (res.status === 400) status = 'NotFound';
    else if (res.ok) {
      const j = await res.json();
      if (j?.erro) status = 'NotFound';
      else {
        status = 'Found';
        address = { street: (j.logradouro ?? '').trim(), neighborhood: (j.bairro ?? '').trim(), city: (j.localidade ?? '').trim(), state: (j.uf ?? '').trim().toUpperCase() };
      }
    }
  } catch { status = 'Unavailable'; }
  if (status === 'NotFound') return { zipCode, status, address: null, units: [] };
  const target = { street: '', number: '', neighborhood: address?.neighborhood ?? '', city: '', state: '', zipCode };
  const units = db.units.filter(u => u.isActive && u.offersDelivery).flatMap((u): EligibleUnit[] => {
    const area = matchArea(u, target);
    return area ? [{
      unit: unitPublic(u), areaName: area.name, deliveryFee: area.fee ?? u.deliveryFee,
      minimumOrderValue: area.minimumOrderValue ?? u.minimumOrderValue, estimatedMinutes: u.estimatedPrepMinutes + u.estimatedDeliveryMinutes
    }] : [];
  });
  return { zipCode, status, address, units };
});

// ---------------------------------------------------------------- catálogo por unidade

function buildCatalog(unitId: string): UnitCatalog {
  const unit = db.units.find(u => u.id === unitId && u.isActive) ?? fail(404, 'Unidade não encontrada.');
  const now = Date.now();
  const sizes = db.sizes.filter(s => s.isActive).sort(byOrder);
  const unitProduct = (productId: string) =>
    db.unitProducts.find(x => x.productId === productId && x.storeUnitId === unitId && x.isAvailable && x.isVisible);

  const productFor = (id: string): CatalogProduct | null => {
    const p = db.products.find(x => x.id === id && x.isActive);
    const up = p && unitProduct(p.id);
    if (!p || !up) return null;
    const addons = p.addonIds.flatMap(aid => {
      const a = db.addons.find(x => x.id === aid && x.isActive && !x.isCrust);
      const ua = db.unitAddons.find(x => x.addonId === aid && x.storeUnitId === unitId && x.isAvailable);
      return a && ua ? [{ id: a.id, name: a.name, description: a.description ?? undefined, price: ua.price }] : [];
    });
    const base = { id: p.id, categoryId: p.categoryId, name: p.name, description: p.description ?? undefined, imageUrl: p.imageUrl ?? undefined, type: p.type, addons };
    if (p.type === 'Simple') {
      return up.price == null ? null : { ...base, price: up.price, startingPrice: up.price, sizes: [], flavors: [], crusts: [] };
    }
    // Bordas: todas as bordas ativas na unidade, salvo se a pizza deixou de oferecer borda.
    const crusts = p.offersCrust === false ? [] : db.addons.filter(a => a.isCrust && a.isActive).flatMap(a => {
      const ua = db.unitAddons.find(x => x.addonId === a.id && x.storeUnitId === unitId && x.isAvailable);
      return ua ? [{ id: a.id, name: a.name, description: a.description ?? undefined, price: ua.price }] : [];
    }).sort((a, b) => a.price - b.price || a.name.localeCompare(b.name));
    const flavors = db.flavors.filter(f => f.productId === p.id && f.isActive).sort(byOrder).map(f => ({
      id: f.id, name: f.name, description: f.description ?? undefined, ingredients: f.ingredients ?? undefined,
      prices: db.flavorPrices.filter(fp => fp.flavorId === f.id && fp.storeUnitId === unitId && fp.isAvailable && sizes.some(s => s.id === fp.pizzaSizeId))
        .map(fp => ({ sizeId: fp.pizzaSizeId, price: fp.price }))
    })).filter(f => f.prices.length > 0);
    if (!flavors.length) return null;
    const pizzaSizes = sizes.filter(s => flavors.some(f => f.prices.some(x => x.sizeId === s.id))).map(s => ({
      id: s.id, name: s.name, description: s.description ?? undefined, slices: s.slices, diameterCm: s.diameterCm ?? undefined, maxFlavors: s.maxFlavors
    }));
    return { ...base, price: null, startingPrice: Math.min(...flavors.flatMap(f => f.prices.map(x => x.price))), sizes: pizzaSizes, flavors, crusts };
  };

  const products = db.products.slice().sort(byOrder).map(p => productFor(p.id)).filter((p): p is CatalogProduct => !!p);
  const categories = db.categories.filter(c => c.isActive).sort(byOrder)
    .map(c => ({ id: c.id, name: c.name, description: c.description ?? undefined, products: products.filter(p => p.categoryId === c.id) }))
    .filter(c => c.products.length > 0);

  const combos = db.combos.filter(c => c.isActive && (!c.validFrom || Date.parse(c.validFrom) <= now) && (!c.validUntil || Date.parse(c.validUntil) >= now))
    .flatMap((c): CatalogCombo[] => {
      const uc = db.unitCombos.find(x => x.comboId === c.id && x.storeUnitId === unitId && x.isAvailable);
      if (!uc) return [];
      const items = c.items.map(ci => {
        const product = products.find(p => p.id === ci.productId);
        const size = ci.pizzaSizeId ? sizes.find(s => s.id === ci.pizzaSizeId) : undefined;
        if (!product || (ci.type === 'PizzaSlot' && (!size || !product.sizes.some(s => s.id === size.id)))) return null;
        return {
          id: ci.id, type: ci.type, productId: ci.productId, quantity: ci.quantity,
          name: ci.type === 'PizzaSlot' ? `${product.name} ${size!.name}` : product.name,
          pizzaSizeId: size?.id, sizeName: size?.name, maxFlavors: size?.maxFlavors
        };
      });
      if (items.some(i => !i)) return [];
      return [{ id: c.id, name: c.name, description: c.description ?? undefined, imageUrl: c.imageUrl ?? undefined, price: uc.price ?? c.price, items: items as CatalogCombo['items'] }];
    });

  return { unit: unitPublic(unit), categories, combos, pizzaPricingRule: PRICING_RULE };
}

route('GET', 'units/:id/catalog', (_ctx, p) => buildCatalog(p['id']));

// ---------------------------------------------------------------- carrinho / preço

interface PricedFlavor { name: string; price: number; }
type PricedAddon = { id: string; name: string; price: number };
interface PricedComponent { kind: OrderItemKind; name: string; description?: string; quantity: number; sizeName?: string; flavors: PricedFlavor[]; crust?: PricedAddon | null; }
interface PricedLine {
  index: number; kind: OrderItemKind; productId?: string; categoryId?: string; comboId?: string; name: string; description?: string;
  sizeName?: string; flavors: PricedFlavor[]; addons: { id: string; name: string; price: number }[]; components: PricedComponent[];
  quantity: number; unitPrice: number; addonsUnitPrice: number; lineTotal: number; notes?: string;
  crust?: PricedAddon | null; crustUnitPrice: number;
}
interface PricedCart {
  unit: UnitRec; fulfillmentType: FulfillmentType; address: Address | null; areaName?: string; lines: PricedLine[];
  subtotal: number; discount: number; deliveryFee: number; total: number; promotion: (typeof db.promotions)[number] | null;
  minimum: number; estimatedMinutes: number; blockers: string[];
}

class ItemError extends Error {}
const itemFail = (msg: string): never => { throw new ItemError(msg); };

function priceFlavors(product: CatalogProduct, sizeId: string, flavorIds: string[]): PricedFlavor[] {
  const size = product.sizes.find(s => s.id === sizeId) ?? itemFail('Tamanho de pizza inválido.');
  if (!flavorIds?.length) itemFail('Selecione ao menos um sabor.');
  if (new Set(flavorIds).size !== flavorIds.length) itemFail('Um sabor não pode ser repetido na mesma pizza.');
  if (flavorIds.length > size.maxFlavors) itemFail(`O tamanho ${size.name} permite no máximo ${size.maxFlavors} sabor(es).`);
  return flavorIds.map(id => {
    const flavor = product.flavors.find(f => f.id === id) ?? itemFail('Sabor indisponível nesta unidade.');
    const price = flavor.prices.find(x => x.sizeId === sizeId) ?? itemFail(`O sabor ${flavor.name} não está disponível no tamanho ${size.name}.`);
    return { name: flavor.name, price: price.price };
  });
}

function priceAddons(product: CatalogProduct, addonIds: string[] = []) {
  if (new Set(addonIds).size !== addonIds.length) itemFail('Adicional repetido.');
  return addonIds.map(id => {
    if (db.addons.find(x => x.id === id)?.isCrust) itemFail('A borda é escolhida à parte: só uma borda por pizza.');
    const a = product.addons.find(x => x.id === id) ?? itemFail('Adicional indisponível para este item nesta unidade.');
    return { id: a.id, name: a.name, price: a.price };
  });
}

/** Borda da pizza: no máximo uma, ativa na unidade e oferecida pelo produto. Nula = tradicional. */
function priceCrust(product: CatalogProduct, crustId?: string | null): PricedAddon | null {
  if (!crustId) return null;
  const crust = product.crusts.find(c => c.id === crustId);
  if (!crust) itemFail(db.products.find(p => p.id === product.id)?.offersCrust === false ? 'Esta pizza não oferece escolha de borda.' : 'Borda indisponível nesta unidade.');
  return { id: crust!.id, name: crust!.name, price: crust!.price };
}

function priceItem(catalog: UnitCatalog, item: CartItemRequest, index: number): PricedLine {
  if (!(item.quantity >= 1 && item.quantity <= 50)) itemFail('Quantidade inválida.');
  const products = catalog.categories.flatMap(c => c.products);
  const notes = item.notes?.trim() || undefined;
  if (item.kind === 'Combo') {
    const combo = catalog.combos.find(c => c.id === item.comboId) ?? itemFail('Combo indisponível nesta unidade.');
    if (item.addonIds?.length) itemFail('Combos não aceitam adicionais.');
    if (item.crustId) itemFail('Escolha a borda de cada pizza do combo.');
    const components: PricedComponent[] = [];
    for (const ci of combo.items) {
      const product = products.find(p => p.id === ci.productId)!;
      if (ci.type === 'Product') {
        components.push({ kind: 'Product', name: product.name, description: product.description, quantity: ci.quantity, flavors: [] });
        continue;
      }
      const selections = (item.comboPizzas ?? []).filter(s => s.comboItemId === ci.id);
      if (selections.length !== ci.quantity) itemFail(`Escolha os sabores de ${ci.quantity} pizza(s) ${ci.sizeName} do combo.`);
      for (const s of selections) {
        const flavors = priceFlavors(product, ci.pizzaSizeId!, s.flavorIds);
        const crust = priceCrust(product, s.crustId);
        components.push({ kind: 'Pizza', name: `${product.name} ${ci.sizeName}`, description: flavors.map(f => f.name).join(' / '), quantity: 1, sizeName: ci.sizeName, flavors, crust });
      }
    }
    if ((item.comboPizzas ?? []).some(s => !combo.items.some(ci => ci.id === s.comboItemId))) itemFail('Seleção de pizza não pertence ao combo.');
    const crustsUnit = round(components.reduce((sum, c) => sum + (c.crust?.price ?? 0), 0));
    return {
      index, kind: 'Combo', comboId: combo.id, name: combo.name, description: combo.description, flavors: [], addons: [], components,
      quantity: item.quantity, unitPrice: combo.price, addonsUnitPrice: 0, crustUnitPrice: crustsUnit,
      lineTotal: round((combo.price + crustsUnit) * item.quantity), notes
    };
  }

  const product = products.find(p => p.id === item.productId);
  if (item.kind === 'Product') {
    if (!product || product.type !== 'Simple' || product.price == null) return itemFail('Produto indisponível nesta unidade.');
    if (item.crustId) itemFail('Somente pizzas têm borda.');
    const addons = priceAddons(product, item.addonIds);
    const addonsUnit = round(addons.reduce((s, a) => s + a.price, 0));
    return {
      index, kind: 'Product', productId: product.id, categoryId: product.categoryId, name: product.name, description: product.description,
      flavors: [], addons, components: [], quantity: item.quantity, unitPrice: product.price, addonsUnitPrice: addonsUnit, crustUnitPrice: 0,
      lineTotal: round((product.price + addonsUnit) * item.quantity), notes
    };
  }
  if (item.kind !== 'Pizza') return itemFail('Tipo de item inválido.');
  if (!product || product.type !== 'Pizza') return itemFail('Pizza indisponível nesta unidade.');
  const size = product.sizes.find(s => s.id === item.pizzaSizeId) ?? itemFail('Tamanho de pizza inválido.');
  const flavors = priceFlavors(product, size.id, item.flavorIds);
  const basePrice = round(Math.max(...flavors.map(f => f.price)));
  const addons = priceAddons(product, item.addonIds);
  const addonsUnit = round(addons.reduce((s, a) => s + a.price, 0));
  const crust = priceCrust(product, item.crustId);
  const crustUnit = crust?.price ?? 0;
  return {
    index, kind: 'Pizza', productId: product.id, categoryId: product.categoryId, name: `${product.name} ${size.name}`,
    description: flavors.map(f => f.name).join(' / '), sizeName: size.name, flavors, addons, components: [],
    quantity: item.quantity, unitPrice: basePrice, addonsUnitPrice: addonsUnit, crust, crustUnitPrice: crustUnit,
    lineTotal: round((basePrice + addonsUnit + crustUnit) * item.quantity), notes
  };
}

type Promo = (typeof db.promotions)[number];
function evaluatePromotion(p: Promo, unitId: string, lines: PricedLine[], now: number): { ok: boolean; discount: number; reason?: string } {
  if (!p.isActive || Date.parse(p.validFrom) > now || Date.parse(p.validUntil) < now) return { ok: false, discount: 0, reason: 'promoção expirada ou inativa' };
  if (p.unitIds.length && !p.unitIds.includes(unitId)) return { ok: false, discount: 0, reason: 'promoção não válida para esta unidade' };
  const subtotal = lines.reduce((s, l) => s + l.lineTotal, 0);
  if (p.minimumOrderValue != null && subtotal < p.minimumOrderValue) return { ok: false, discount: 0, reason: `pedido mínimo de R$ ${money(p.minimumOrderValue)} não atingido` };
  const unrestricted = !p.productIds.length && !p.categoryIds.length;
  const eligible = lines.filter(l => unrestricted || (l.productId && p.productIds.includes(l.productId)) || (l.categoryId && p.categoryIds.includes(l.categoryId)))
    .reduce((s, l) => s + l.lineTotal, 0);
  if (eligible <= 0) return { ok: false, discount: 0, reason: 'não há itens elegíveis no carrinho' };
  const discount = p.discountType === 'Percentage' ? round(eligible * p.discountValue / 100) : Math.min(p.discountValue, eligible);
  return { ok: true, discount: round(discount) };
}

function priceCart(req: CartRequest, user: UserRec | null): PricedCart {
  const catalog = buildCatalog(req.storeUnitId);
  const unit = findUnit(req.storeUnitId);
  const errors: string[] = [];
  const lines: PricedLine[] = [];
  (req.items ?? []).forEach((item, i) => {
    try { lines.push(priceItem(catalog, item, i)); }
    catch (e) { if (e instanceof ItemError) errors.push(`Item ${i + 1}: ${e.message}`); else throw e; }
  });
  if (errors.length) fail(422, 'Alguns itens do carrinho não são válidos para esta unidade.', errors);

  const subtotal = round(lines.reduce((s, l) => s + l.lineTotal, 0));
  const blockers: string[] = [];
  if (!unit.isAcceptingOrders) blockers.push('A unidade não está aceitando pedidos no momento.');
  if (!isOpenNow(unit)) blockers.push('A unidade está fechada neste horário.');
  if (req.fulfillmentType === 'Delivery' ? !unit.offersDelivery : !unit.offersPickup)
    blockers.push(req.fulfillmentType === 'Delivery' ? 'Esta unidade não oferece entrega.' : 'Esta unidade não oferece retirada.');

  let address: Address | null = null, areaName: string | undefined, deliveryFee = 0, minimum = 0;
  if (req.fulfillmentType === 'Delivery') {
    if (req.customerAddressId) {
      const saved = db.addresses.find(a => a.id === req.customerAddressId && a.userId === user?.id) ?? fail(404, 'Endereço não encontrado.');
      address = saved.address;
    } else {
      address = req.deliveryAddress ?? null;
    }
    if (!address) blockers.push('Informe o endereço de entrega.');
    else {
      const area = matchArea(unit, address);
      if (!area) blockers.push('Não há entrega disponível para este endereço nesta unidade.');
      else { areaName = area.name; deliveryFee = area.fee ?? unit.deliveryFee; minimum = area.minimumOrderValue ?? unit.minimumOrderValue; }
    }
    if (minimum > 0 && subtotal < minimum) blockers.push(`O pedido mínimo para entrega é R$ ${money(minimum)}.`);
  }

  const now = Date.now();
  let promotion: Promo | null = null, discount = 0;
  const code = req.couponCode?.trim().toUpperCase() || null;
  if (code) {
    const promo = db.promotions.find(p => p.couponCode === code) ?? fail(422, 'Cupom inválido.');
    const ev = evaluatePromotion(promo, unit.id, lines, now);
    if (!ev.ok) fail(422, `Cupom não aplicável: ${ev.reason}.`);
    promotion = promo; discount = ev.discount;
  } else {
    const best = db.promotions.filter(p => !p.couponCode)
      .map(p => ({ p, ev: evaluatePromotion(p, unit.id, lines, now) })).filter(x => x.ev.ok)
      .sort((a, b) => b.ev.discount - a.ev.discount)[0];
    if (best) { promotion = best.p; discount = best.ev.discount; }
  }

  return {
    unit, fulfillmentType: req.fulfillmentType, address, areaName, lines, subtotal, discount, deliveryFee: round(deliveryFee),
    total: round(subtotal - discount + deliveryFee), promotion, minimum,
    estimatedMinutes: unit.estimatedPrepMinutes + (req.fulfillmentType === 'Delivery' ? unit.estimatedDeliveryMinutes : 0), blockers
  };
}

function toQuote(c: PricedCart): Quote {
  return {
    storeUnitId: c.unit.id, storeUnitName: c.unit.name, fulfillmentType: c.fulfillmentType,
    lines: c.lines.map(l => ({
      index: l.index, kind: l.kind, name: l.name, sizeName: l.sizeName, flavors: l.flavors.map(f => f.name), addons: l.addons,
      components: l.components.map(x => ({ name: x.name, quantity: x.quantity, sizeName: x.sizeName, flavors: x.flavors.map(f => f.name), crust: x.crust ?? null })),
      quantity: l.quantity, unitPrice: l.unitPrice, addonsUnitPrice: l.addonsUnitPrice, lineTotal: l.lineTotal, notes: l.notes,
      crust: l.crust ?? null, crustUnitPrice: l.crustUnitPrice
    })),
    subtotal: c.subtotal, discountTotal: c.discount, deliveryFee: c.deliveryFee, total: c.total,
    promotion: c.promotion ? { id: c.promotion.id, name: c.promotion.name, couponCode: c.promotion.couponCode ?? undefined, discount: c.discount } : null,
    deliveryAreaName: c.areaName, minimumOrderValue: c.minimum, estimatedMinutes: c.estimatedMinutes,
    paymentMethods: paymentMethodsOf(c.unit), blockers: c.blockers, canCheckout: c.blockers.length === 0, pizzaPricingRule: PRICING_RULE
  };
}

route('POST', 'cart/quote', ctx => toQuote(priceCart(ctx.body as CartRequest, ctx.user)));

// ---------------------------------------------------------------- pedidos

interface Rule { from: OrderStatus; to: OrderStatus; system: boolean; roles: UserRole[]; only?: FulfillmentType; }
const RULES: Rule[] = [
  { from: 'AwaitingPayment', to: 'Received', system: true, roles: [] },
  { from: 'AwaitingPayment', to: 'Cancelled', system: true, roles: ['Customer', 'Attendant', 'UnitManager', 'OwnerAdmin'] },
  { from: 'Received', to: 'Confirmed', system: false, roles: ['Attendant', 'UnitManager', 'OwnerAdmin'] },
  { from: 'Received', to: 'Cancelled', system: false, roles: ['Customer', 'Attendant', 'UnitManager', 'OwnerAdmin'] },
  { from: 'Confirmed', to: 'Preparing', system: false, roles: ['Kitchen', 'Attendant', 'UnitManager', 'OwnerAdmin'] },
  { from: 'Confirmed', to: 'Cancelled', system: false, roles: ['Attendant', 'UnitManager', 'OwnerAdmin'] },
  { from: 'Preparing', to: 'ReadyForPickup', system: false, roles: ['Kitchen', 'Attendant', 'UnitManager', 'OwnerAdmin'] },
  { from: 'Preparing', to: 'Cancelled', system: false, roles: ['UnitManager', 'OwnerAdmin'] },
  { from: 'ReadyForPickup', to: 'OutForDelivery', system: false, roles: ['Attendant', 'Courier', 'UnitManager', 'OwnerAdmin'], only: 'Delivery' },
  { from: 'ReadyForPickup', to: 'Completed', system: false, roles: ['Attendant', 'UnitManager', 'OwnerAdmin'], only: 'Pickup' },
  { from: 'ReadyForPickup', to: 'Cancelled', system: false, roles: ['UnitManager', 'OwnerAdmin'] },
  { from: 'OutForDelivery', to: 'Completed', system: false, roles: ['Courier', 'Attendant', 'UnitManager', 'OwnerAdmin'] }
];
const PRODUCTION: OrderStatus[] = ['Received', 'Confirmed', 'Preparing', 'ReadyForPickup', 'OutForDelivery', 'Completed'];
const isFinal = (o: OrderRec) => o.status === 'Completed' || o.status === 'Cancelled';

function canTransition(o: OrderRec, to: OrderStatus, role: UserRole | null): boolean {
  const rule = RULES.find(r => r.from === o.status && r.to === to);
  if (!rule || (rule.only && rule.only !== o.fulfillmentType)) return false;
  if (!(role === null ? rule.system : rule.roles.includes(role))) return false;
  return !(o.paymentMethod === 'Online' && PRODUCTION.includes(to) && o.paymentStatus !== 'Approved');
}

function summary(o: OrderRec): OrderSummary {
  return {
    id: o.id, code: o.code, storeUnitId: o.storeUnitId, storeUnitName: o.storeUnitName, customerId: o.customerId, customerName: o.customerName,
    fulfillmentType: o.fulfillmentType, status: o.status, paymentMethod: o.paymentMethod, paymentStatus: o.paymentStatus, total: o.total,
    itemCount: o.items.reduce((s, i) => s + i.quantity, 0), createdAt: o.createdAt, updatedAt: o.updatedAt
  };
}

function canView(o: OrderRec, user: UserRec) {
  return user.role === 'Customer' ? o.customerId === user.id : STAFF.includes(user.role) && canAccessUnit(user, o.storeUnitId);
}

function detail(o: OrderRec, user: UserRec): OrderDetail {
  const { clientRequestId: _c, autoAdvance: _a, ...rest } = o;
  const isOwner = user.role === 'Customer' && o.customerId === user.id;
  const allowed = (isOwner || (user.role !== 'Customer' && canView(o, user)))
    ? [...new Set(RULES.filter(r => r.from === o.status).map(r => r.to))].filter(to => canTransition(o, to, user.role))
    : [];
  return {
    ...rest, itemCount: summary(o).itemCount, allowedTransitions: allowed,
    canRetryPayment: isOwner && o.status === 'AwaitingPayment' && o.paymentMethod === 'Online' && (o.paymentStatus === 'Rejected' || o.paymentStatus === 'Cancelled'),
    canConfirmOnSitePayment: ['OwnerAdmin', 'UnitManager', 'Attendant', 'Courier'].includes(user.role) && canConfirmOnSite(o)
  };
}
const canConfirmOnSite = (o: OrderRec) => o.paymentMethod !== 'Online' && o.paymentStatus === 'Pending' && o.status !== 'Cancelled' && o.payments.length > 0;

function emit(type: OrderEventType, o: OrderRec) { setTimeout(() => demoEvents.next({ type, order: summary(o) })); }

function touch(o: OrderRec, at: Date) { o.updatedAt = at.toISOString(); }

function setStatus(o: OrderRec, to: OrderStatus, byName: string, at: Date, note?: string) {
  const from = o.status;
  o.status = to;
  if (to === 'Cancelled' && o.paymentStatus === 'Pending') {
    o.paymentStatus = 'Cancelled';
    o.payments.filter(p => p.status === 'Pending').forEach(p => (p.status = 'Cancelled'));
  }
  touch(o, at);
  o.history.push({ fromStatus: from, toStatus: to, changedAt: at.toISOString(), changedByName: byName, note });
}

function applyPayment(o: OrderRec, status: PaymentStatus, at: Date) {
  o.paymentStatus = status;
  touch(o, at);
  if (status === 'Approved' && o.status === 'AwaitingPayment') setStatus(o, 'Received', 'Sistema', at, 'Pagamento aprovado');
}

function gatewayPayment(o: OrderRec, scenario: string | undefined, at: Date) {
  const s = (scenario ?? 'approved').trim().toLowerCase();
  const status: PaymentStatus = s === 'rejected' ? 'Rejected' : s === 'pending' ? 'Pending' : 'Approved';
  o.payments.push({
    id: newId(), provider: 'fake', method: 'Online', amount: o.total, status, createdAt: at.toISOString(),
    statusDetail: status === 'Approved' ? 'Pagamento aprovado (simulado)' : status === 'Rejected' ? 'Pagamento recusado (simulado)' : 'Aguardando confirmação (simulado)'
  });
  applyPayment(o, status, at);
}

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const newCode = () => Array.from({ length: 7 }, () => CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)]).join('');

function createOrder(cart: PricedCart, customer: UserRec, method: PaymentMethod, at: Date, extra: { notes?: string; phone?: string; clientRequestId?: string } = {}): OrderRec {
  const status: OrderStatus = method === 'Online' ? 'AwaitingPayment' : 'Received';
  const items: OrderItem[] = cart.lines.map(l => ({
    id: newId(), kind: l.kind, name: l.name, description: l.description, sizeName: l.sizeName, quantity: l.quantity,
    unitPrice: l.unitPrice, addonsUnitPrice: l.addonsUnitPrice, lineTotal: l.lineTotal, notes: l.notes,
    crustName: l.crust?.name ?? null, crustUnitPrice: l.crustUnitPrice,
    flavors: l.flavors.map(f => ({ name: f.name, price: f.price })), addons: l.addons.map(a => ({ name: a.name, unitPrice: a.price })),
    components: l.components.map(c => ({
      id: newId(), kind: c.kind, name: c.name, description: c.description, sizeName: c.sizeName, quantity: c.quantity * l.quantity,
      unitPrice: 0, addonsUnitPrice: 0, lineTotal: 0, flavors: c.flavors, addons: [], components: [],
      crustName: c.crust?.name ?? null, crustUnitPrice: c.crust?.price ?? 0
    }))
  }));
  const order: OrderRec = {
    id: newId(), code: newCode(), storeUnitId: cart.unit.id, storeUnitName: cart.unit.name, customerId: customer.id, customerName: customer.name,
    customerPhone: extra.phone?.trim() || customer.phone || undefined, fulfillmentType: cart.fulfillmentType, status, paymentMethod: method,
    paymentStatus: 'Pending', total: cart.total, subtotal: cart.subtotal, discountTotal: cart.discount, deliveryFee: cart.deliveryFee,
    promotionName: cart.promotion?.name, couponCode: cart.promotion?.couponCode ?? undefined, deliveryAddress: cart.address,
    deliveryAreaName: cart.areaName, notes: extra.notes?.trim() || undefined, estimatedMinutes: cart.estimatedMinutes, items,
    history: [{ toStatus: status, changedAt: at.toISOString(), changedByName: customer.name }], payments: [],
    createdAt: at.toISOString(), updatedAt: at.toISOString(), clientRequestId: extra.clientRequestId
  };
  if (method === 'Online') {
    // o pagamento é criado logo após o pedido
  } else {
    order.payments.push({ id: newId(), provider: 'on-site', method, amount: order.total, status: 'Pending', statusDetail: 'Pagamento na entrega/retirada', createdAt: at.toISOString() });
  }
  db.orders.unshift(order);
  return order;
}

function findOrder(id: string): OrderRec { return db.orders.find(o => o.id === id) ?? fail(404, 'Pedido não encontrado.'); }
function viewableOrder(ctx: Ctx, id: string): [OrderRec, UserRec] {
  const user = requireUser(ctx);
  const order = findOrder(id);
  if (!canView(order, user)) fail(403, 'Você não tem acesso a este pedido.');
  return [order, user];
}

route('POST', 'orders', ctx => {
  const user = requireRole(ctx, 'Customer');
  const body = ctx.body;
  if (body.clientRequestId) {
    const existing = db.orders.find(o => o.customerId === user.id && o.clientRequestId === body.clientRequestId);
    if (existing) return detail(existing, user);
  }
  const cart = priceCart(body, user);
  if (cart.blockers.length) fail(422, 'Não é possível finalizar o pedido.', cart.blockers);
  if (!paymentMethodsOf(cart.unit).includes(body.paymentMethod)) fail(422, 'Forma de pagamento não aceita por esta unidade.');
  const now = new Date();
  const order = createOrder(cart, user, body.paymentMethod, now, { notes: body.notes, phone: body.contactPhone, clientRequestId: body.clientRequestId });
  if (order.paymentMethod === 'Online') gatewayPayment(order, body.paymentSimulation, now);
  order.autoAdvance = true;
  emit('OrderCreated', order);
  return detail(order, user);
});

route('GET', 'me/orders', ctx => {
  const user = requireRole(ctx, 'Customer');
  return paged(db.orders.filter(o => o.customerId === user.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map(summary), ctx.q);
});

route('GET', 'orders', ctx => {
  const user = requireRole(ctx, ...STAFF);
  const units = unitIdsOf(user);
  const unitId = ctx.q.get('unitId');
  const statuses = ctx.q.getAll('statuses') ?? [];
  const from = ctx.q.get('from'), to = ctx.q.get('to');
  const code = ctx.q.get('code')?.trim().replace(/^#/, '').toUpperCase();
  const list = db.orders.filter(o => units.includes(o.storeUnitId) && (!unitId || o.storeUnitId === unitId)
    && (!statuses.length || statuses.includes(o.status)) && (!from || o.createdAt >= from) && (!to || o.createdAt <= to)
    && (!code || o.code === code))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map(summary);
  return paged(list, ctx.q, 100);
});

route('GET', 'orders/:id', (ctx, p) => { const [o, u] = viewableOrder(ctx, p['id']); return detail(o, u); });

route('POST', 'orders/:id/status', (ctx, p) => {
  const [o, user] = viewableOrder(ctx, p['id']);
  const target = ctx.body.status as OrderStatus;
  if (!canTransition(o, target, user.role)) fail(422, `Transição de ${o.status} para ${target} não é permitida para este pedido/perfil.`);
  setStatus(o, target, user.name, new Date(), ctx.body.note || undefined);
  if (target === 'Cancelled' || user.role !== 'Customer') o.autoAdvance = o.autoAdvance && target !== 'Cancelled';
  emit('OrderStatusChanged', o);
  return detail(o, user);
});

route('POST', 'orders/:id/payments', (ctx, p) => {
  const [o, user] = viewableOrder(ctx, p['id']);
  if (user.role !== 'Customer' || o.customerId !== user.id) fail(403, 'Você não tem acesso a este pedido.');
  if (!detail(o, user).canRetryPayment) fail(422, 'Este pedido não permite nova tentativa de pagamento.');
  gatewayPayment(o, ctx.body.paymentSimulation, new Date());
  emit('PaymentStatusChanged', o);
  return detail(o, user);
});

route('POST', 'orders/:id/payments/sync', (ctx, p) => {
  const [o, user] = viewableOrder(ctx, p['id']);
  // Na demonstração, a consulta ao "gateway" confirma pagamentos pendentes.
  const pending = o.payments.filter(x => x.provider === 'fake' && x.status === 'Pending').pop();
  if (pending) {
    pending.status = 'Approved';
    pending.statusDetail = 'Pagamento aprovado (simulado)';
    applyPayment(o, 'Approved', new Date());
    emit('PaymentStatusChanged', o);
  }
  return detail(o, user);
});

route('POST', 'orders/:id/payments/confirm-on-site', (ctx, p) => {
  const [o, user] = viewableOrder(ctx, p['id']);
  if (!['OwnerAdmin', 'UnitManager', 'Attendant', 'Courier'].includes(user.role)) fail(403, 'Você não tem permissão para esta ação.');
  if (!canConfirmOnSite(o)) fail(422, 'Este pedido não tem pagamento presencial pendente.');
  o.payments.filter(x => x.status === 'Pending').forEach(x => { x.status = 'Approved'; x.statusDetail = `Recebido por ${user.name}`; });
  applyPayment(o, 'Approved', new Date());
  emit('PaymentStatusChanged', o);
  return detail(o, user);
});

/**
 * Simula a equipe trabalhando: pedidos feitos pelo cliente na demonstração avançam sozinhos a cada ~20 s
 * enquanto a sessão ativa é de cliente (assim o acompanhamento ao vivo pode ser visto sem trocar de conta).
 */
function staffName(unitId: string, roles: UserRole[]) {
  return db.users.find(u => roles.includes(u.role) && u.unitIds.includes(unitId))?.name ?? 'Equipe';
}
function nextAuto(o: OrderRec): [OrderStatus, string] | null {
  switch (o.status) {
    case 'Received': return ['Confirmed', staffName(o.storeUnitId, ['Attendant'])];
    case 'Confirmed': return ['Preparing', staffName(o.storeUnitId, ['Kitchen'])];
    case 'Preparing': return ['ReadyForPickup', staffName(o.storeUnitId, ['Kitchen'])];
    case 'ReadyForPickup': return o.fulfillmentType === 'Delivery'
      ? ['OutForDelivery', staffName(o.storeUnitId, ['Courier', 'Attendant'])]
      : ['Completed', staffName(o.storeUnitId, ['Attendant'])];
    case 'OutForDelivery': return ['Completed', staffName(o.storeUnitId, ['Courier', 'Attendant'])];
    default: return null;
  }
}
setInterval(() => {
  if (lastUser?.role !== 'Customer') return;
  const now = new Date();
  let changed = false;
  for (const o of db.orders) {
    if (!o.autoAdvance || isFinal(o) || now.getTime() - Date.parse(o.updatedAt) < 20_000) continue;
    const next = nextAuto(o);
    if (!next) continue;
    setStatus(o, next[0], next[1], now);
    if (next[0] === 'Completed' && canConfirmOnSite(o)) {
      o.payments.filter(x => x.status === 'Pending').forEach(x => { x.status = 'Approved'; x.statusDetail = `Recebido por ${next[1]}`; });
      o.paymentStatus = 'Approved';
    }
    emit('OrderStatusChanged', o);
    changed = true;
  }
  if (changed) saveDb(db);
}, 4000);

// ---------------------------------------------------------------- autenticação e conta

function currentUser(u: UserRec): CurrentUser {
  return {
    id: u.id, name: u.name, email: u.email, phone: u.phone, role: u.role, allUnits: u.role === 'OwnerAdmin',
    units: (u.role === 'OwnerAdmin' ? db.units : db.units.filter(x => u.unitIds.includes(x.id))).map(x => ({ id: x.id, name: x.name, code: x.code }))
  };
}
function session(u: UserRec): AuthResponse {
  return { accessToken: `demo.${u.id}`, accessTokenExpiresAt: new Date(Date.now() + 86_400_000).toISOString(), refreshToken: `demo-refresh.${u.id}`, user: currentUser(u) };
}
function validatePassword(pw: string | undefined, errors: string[]) {
  if (!pw || pw.length < 8 || !/[A-Za-z]/.test(pw) || !/\d/.test(pw)) errors.push('A senha deve ter ao menos 8 caracteres, com letras e números.');
}

route('POST', 'auth/login', ctx => {
  const email = String(ctx.body.email ?? '').trim().toLowerCase();
  const user = db.users.find(u => u.email.toLowerCase() === email);
  if (!user || user.password !== ctx.body.password) fail(401, 'E-mail ou senha inválidos.');
  if (!user.isActive) fail(401, 'Conta desativada.');
  lastUser = user;
  return session(user);
});

route('POST', 'auth/register', ctx => {
  const b = ctx.body;
  const errors: string[] = [];
  if (!b.name?.trim()) errors.push('Informe o nome.');
  if (!/^\S+@\S+\.\S+$/.test(b.email ?? '')) errors.push('Informe um e-mail válido.');
  validatePassword(b.password, errors);
  if (errors.length) fail(400, 'Dados inválidos.', errors);
  if (db.users.some(u => u.email.toLowerCase() === b.email.trim().toLowerCase())) fail(409, 'Este e-mail já está cadastrado.');
  const user: UserRec = {
    id: newId(), name: b.name.trim(), email: b.email.trim(), phone: b.phone || null, role: 'Customer', isActive: true, unitIds: [],
    createdAt: new Date().toISOString(), password: b.password
  };
  db.users.push(user);
  lastUser = user;
  return session(user);
});

route('POST', 'auth/refresh', ctx => {
  const token = String(ctx.body.refreshToken ?? '');
  const user = db.users.find(u => token === `demo-refresh.${u.id}` && u.isActive) ?? fail(401, 'Sessão expirada. Entre novamente.');
  return session(user);
});
route('GET', 'auth/me', ctx => currentUser(requireUser(ctx)));
route('POST', 'auth/logout', () => { lastUser = null; return undefined; });
route('POST', 'auth/forgot-password', () => undefined);
route('POST', 'auth/reset-password', () => fail(422, 'A redefinição de senha não está disponível na demonstração. Use a senha das contas de teste.'));

route('GET', 'me/addresses', ctx => {
  const user = requireRole(ctx, 'Customer');
  return db.addresses.filter(a => a.userId === user.id).map(({ userId: _u, ...a }) => a);
});
route('POST', 'me/addresses', ctx => {
  const user = requireRole(ctx, 'Customer');
  const rec = { id: newId(), userId: user.id, label: ctx.body.label?.trim() || 'Endereço', address: ctx.body.address as Address };
  db.addresses.push(rec);
  const { userId: _u, ...a } = rec;
  return a;
});
route('PUT', 'me/addresses/:id', (ctx, p) => {
  const user = requireRole(ctx, 'Customer');
  const rec = db.addresses.find(a => a.id === p['id'] && a.userId === user.id) ?? fail(404, 'Endereço não encontrado.');
  rec.label = ctx.body.label?.trim() || rec.label;
  rec.address = ctx.body.address;
  const { userId: _u, ...a } = rec;
  return a;
});
route('DELETE', 'me/addresses/:id', (ctx, p) => {
  const user = requireRole(ctx, 'Customer');
  db.addresses = db.addresses.filter(a => !(a.id === p['id'] && a.userId === user.id));
  return undefined;
});
route('PUT', 'me/profile', ctx => {
  const user = requireUser(ctx);
  if (!ctx.body.name?.trim()) fail(400, 'Dados inválidos.', ['Informe o nome.']);
  user.name = ctx.body.name.trim();
  user.phone = ctx.body.phone || null;
  return undefined;
});

// ---------------------------------------------------------------- administração: unidades

const unitAdmin = (u: UnitRec) => ({ ...u, isOpenNow: isOpenNow(u) });

route('GET', 'admin/units', ctx => {
  const user = requireRole(ctx, ...STAFF);
  return db.units.filter(u => canAccessUnit(user, u.id)).sort((a, b) => a.name.localeCompare(b.name)).map(unitAdmin);
});
route('GET', 'admin/units/:id', (ctx, p) => {
  const user = requireRole(ctx, ...STAFF);
  requireUnitAccess(user, p['id']);
  return unitAdmin(findUnit(p['id']));
});
function validateUnit(b: any, exceptId?: string) {
  const errors: string[] = [];
  if (!b.name?.trim()) errors.push('Informe o nome.');
  if (!b.code?.trim()) errors.push('Informe o código.');
  if (errors.length) fail(400, 'Dados inválidos.', errors);
  if (db.units.some(u => u.code === b.code.trim().toUpperCase() && u.id !== exceptId)) fail(409, 'Já existe uma unidade com este código.');
}
route('POST', 'admin/units', ctx => {
  const user = requireRole(ctx, 'OwnerAdmin');
  validateUnit(ctx.body);
  const b = ctx.body;
  const unit: UnitRec = {
    id: newId(), name: b.name.trim(), code: b.code.trim().toUpperCase(), phone: b.phone ?? '', address: b.address, timeZoneId: b.timeZoneId || 'America/Sao_Paulo',
    isActive: true, isAcceptingOrders: true, offersDelivery: true, offersPickup: true, deliveryFee: 0, minimumOrderValue: 0,
    estimatedPrepMinutes: 30, estimatedDeliveryMinutes: 20, acceptsOnlinePayment: true, acceptsCashOnSite: true, acceptsCardOnSite: true,
    hours: DAYS.map(d => ({ dayOfWeek: d, openTime: '18:00', closeTime: '23:00', isClosed: false })), deliveryAreas: []
  };
  db.units.push(unit);
  audit(user, 'StoreUnit', unit.id, 'Added', { name: unit.name, code: unit.code });
  return unitAdmin(unit);
});
route('PUT', 'admin/units/:id', (ctx, p) => {
  const user = requireRole(ctx, 'OwnerAdmin');
  requireUnitAccess(user, p['id']);
  const unit = findUnit(p['id']);
  validateUnit(ctx.body, unit.id);
  Object.assign(unit, { name: ctx.body.name.trim(), code: ctx.body.code.trim().toUpperCase(), phone: ctx.body.phone ?? '', address: ctx.body.address, timeZoneId: ctx.body.timeZoneId || unit.timeZoneId });
  audit(user, 'StoreUnit', unit.id, 'Modified', ctx.body);
  return unitAdmin(unit);
});
route('PATCH', 'admin/units/:id/active', (ctx, p) => {
  const user = requireRole(ctx, 'OwnerAdmin');
  const unit = findUnit(p['id']);
  unit.isActive = !!ctx.body.isActive;
  audit(user, 'StoreUnit', unit.id, 'Modified', { isActive: unit.isActive });
  return undefined;
});
route('PUT', 'admin/units/:id/settings', (ctx, p) => {
  const user = requireRole(ctx, ...MANAGERS);
  requireUnitAccess(user, p['id']);
  const unit = findUnit(p['id']);
  const b = ctx.body;
  Object.assign(unit, {
    isAcceptingOrders: !!b.isAcceptingOrders, offersDelivery: !!b.offersDelivery, offersPickup: !!b.offersPickup,
    deliveryFee: Number(b.deliveryFee) || 0, minimumOrderValue: Number(b.minimumOrderValue) || 0,
    estimatedPrepMinutes: Number(b.estimatedPrepMinutes) || 0, estimatedDeliveryMinutes: Number(b.estimatedDeliveryMinutes) || 0,
    acceptsOnlinePayment: !!b.acceptsOnlinePayment, acceptsCashOnSite: !!b.acceptsCashOnSite, acceptsCardOnSite: !!b.acceptsCardOnSite
  });
  audit(user, 'StoreUnit', unit.id, 'Modified', b);
  return unitAdmin(unit);
});
route('PUT', 'admin/units/:id/hours', (ctx, p) => {
  const user = requireRole(ctx, ...MANAGERS);
  requireUnitAccess(user, p['id']);
  const unit = findUnit(p['id']);
  unit.hours = (ctx.body as UnitRec['hours']).map(h => ({ dayOfWeek: h.dayOfWeek, openTime: h.openTime.slice(0, 5), closeTime: h.closeTime.slice(0, 5), isClosed: !!h.isClosed }));
  audit(user, 'StoreHours', unit.id, 'Modified', unit.hours);
  return unitAdmin(unit);
});
route('POST', 'admin/units/:id/delivery-areas', (ctx, p) => {
  const user = requireRole(ctx, ...MANAGERS);
  requireUnitAccess(user, p['id']);
  const unit = findUnit(p['id']);
  if (!ctx.body.name?.trim()) fail(400, 'Dados inválidos.', ['Informe o nome da área.']);
  const area = { ...ctx.body, id: newId() };
  unit.deliveryAreas.push(area);
  audit(user, 'DeliveryArea', area.id, 'Added', ctx.body);
  return area;
});
route('PUT', 'admin/units/:id/delivery-areas/:areaId', (ctx, p) => {
  const user = requireRole(ctx, ...MANAGERS);
  requireUnitAccess(user, p['id']);
  const unit = findUnit(p['id']);
  const i = unit.deliveryAreas.findIndex(a => a.id === p['areaId']);
  if (i < 0) fail(404, 'Área não encontrada.');
  unit.deliveryAreas[i] = { ...ctx.body, id: p['areaId'] };
  audit(user, 'DeliveryArea', p['areaId'], 'Modified', ctx.body);
  return unit.deliveryAreas[i];
});
route('DELETE', 'admin/units/:id/delivery-areas/:areaId', (ctx, p) => {
  const user = requireRole(ctx, ...MANAGERS);
  requireUnitAccess(user, p['id']);
  const unit = findUnit(p['id']);
  unit.deliveryAreas = unit.deliveryAreas.filter(a => a.id !== p['areaId']);
  audit(user, 'DeliveryArea', p['areaId'], 'Deleted');
  return undefined;
});

// ---------------------------------------------------------------- administração: catálogo

function setActive<T extends { id: string; isActive: boolean }>(ctx: Ctx, list: T[], id: string, entity: string) {
  const user = requireRole(ctx, 'OwnerAdmin');
  const item = list.find(x => x.id === id) ?? fail(404, 'Registro não encontrado.');
  item.isActive = !!ctx.body.isActive;
  audit(user, entity, id, 'Modified', { isActive: item.isActive });
  return undefined;
}
const requireName = (b: any) => { if (!b.name?.trim()) fail(400, 'Dados inválidos.', ['Informe o nome.']); };

route('GET', 'categories', ctx => {
  requireRole(ctx, ...MANAGERS);
  return db.categories.slice().sort(byOrder).map(c => ({ ...c, productCount: db.products.filter(p => p.categoryId === c.id).length }));
});
route('POST', 'categories', ctx => {
  const user = requireRole(ctx, 'OwnerAdmin');
  requireName(ctx.body);
  const c = { id: newId(), name: ctx.body.name.trim(), description: ctx.body.description ?? null, displayOrder: Number(ctx.body.displayOrder) || 0, isActive: true };
  db.categories.push(c);
  audit(user, 'Category', c.id, 'Added', ctx.body);
  return { ...c, productCount: 0 };
});
route('PUT', 'categories/:id', (ctx, p) => {
  const user = requireRole(ctx, 'OwnerAdmin');
  requireName(ctx.body);
  const c = db.categories.find(x => x.id === p['id']) ?? fail(404, 'Categoria não encontrada.');
  Object.assign(c, { name: ctx.body.name.trim(), description: ctx.body.description ?? null, displayOrder: Number(ctx.body.displayOrder) || 0 });
  audit(user, 'Category', c.id, 'Modified', ctx.body);
  return undefined;
});
route('PATCH', 'categories/:id/active', (ctx, p) => setActive(ctx, db.categories, p['id'], 'Category'));

function productDetail(id: string) {
  const p = db.products.find(x => x.id === id) ?? fail(404, 'Produto não encontrado.');
  return {
    id: p.id, name: p.name, description: p.description, imageUrl: p.imageUrl, categoryId: p.categoryId, type: p.type, isActive: p.isActive,
    displayOrder: p.displayOrder, addonIds: p.addonIds, offersCrust: p.offersCrust !== false,
    units: db.unitProducts.filter(x => x.productId === id).map(x => ({
      storeUnitId: x.storeUnitId, storeUnitName: db.units.find(u => u.id === x.storeUnitId)?.name ?? '', price: x.price, isAvailable: x.isAvailable, isVisible: x.isVisible
    }))
  };
}
route('GET', 'products', ctx => {
  requireRole(ctx, ...MANAGERS);
  const categoryId = ctx.q.get('categoryId'), search = normalize(ctx.q.get('search')), active = ctx.q.get('isActive');
  const list = db.products.filter(p => (!categoryId || p.categoryId === categoryId) && (!search || normalize(p.name).includes(search))
    && (active === null || String(p.isActive) === active))
    .map(p => ({
      id: p.id, name: p.name, categoryId: p.categoryId, categoryName: db.categories.find(c => c.id === p.categoryId)?.name ?? '',
      type: p.type, isActive: p.isActive, displayOrder: p.displayOrder, imageUrl: p.imageUrl ?? undefined,
      unitCount: db.unitProducts.filter(x => x.productId === p.id).length
    }))
    .sort((a, b) => a.categoryName.localeCompare(b.categoryName) || a.displayOrder - b.displayOrder);
  return paged(list, ctx.q, 100);
});
route('GET', 'products/:id', (ctx, p) => { requireRole(ctx, ...MANAGERS); return productDetail(p['id']); });
function saveProduct(ctx: Ctx, id: string | null) {
  const user = requireRole(ctx, 'OwnerAdmin');
  const b = ctx.body;
  requireName(b);
  if (!db.categories.some(c => c.id === b.categoryId)) fail(400, 'Dados inválidos.', ['Escolha a categoria.']);
  const data = { name: b.name.trim(), description: b.description ?? null, imageUrl: b.imageUrl || null, categoryId: b.categoryId, type: b.type, displayOrder: Number(b.displayOrder) || 0 };
  if (id) {
    const p = db.products.find(x => x.id === id) ?? fail(404, 'Produto não encontrado.');
    Object.assign(p, data);
    if (typeof b.offersCrust === 'boolean') p.offersCrust = b.offersCrust;
    audit(user, 'Product', id, 'Modified', data);
    return productDetail(id);
  }
  const p = { ...data, id: newId(), isActive: true, addonIds: [] as string[], offersCrust: b.offersCrust !== false };
  db.products.push(p);
  audit(user, 'Product', p.id, 'Added', data);
  return productDetail(p.id);
}
route('POST', 'products', ctx => saveProduct(ctx, null));
route('PUT', 'products/:id', (ctx, p) => saveProduct(ctx, p['id']));
route('PATCH', 'products/:id/active', (ctx, p) => setActive(ctx, db.products, p['id'], 'Product'));
route('PUT', 'products/:id/units/:unitId', (ctx, p) => {
  const user = requireRole(ctx, ...MANAGERS);
  requireUnitAccess(user, p['unitId']);
  const product = db.products.find(x => x.id === p['id']) ?? fail(404, 'Produto não encontrado.');
  const price = ctx.body.price == null || ctx.body.price === '' ? null : Number(ctx.body.price);
  if (product.type === 'Simple' && (price == null || price <= 0)) fail(400, 'Dados inválidos.', ['Informe o preço do produto nesta unidade.']);
  const data = { price: product.type === 'Pizza' ? null : price, isAvailable: !!ctx.body.isAvailable, isVisible: !!ctx.body.isVisible };
  const existing = db.unitProducts.find(x => x.productId === product.id && x.storeUnitId === p['unitId']);
  if (existing) Object.assign(existing, data); else db.unitProducts.push({ productId: product.id, storeUnitId: p['unitId'], ...data });
  audit(user, 'UnitProduct', `${product.id}/${p['unitId']}`, existing ? 'Modified' : 'Added', data);
  return productDetail(product.id);
});
route('DELETE', 'products/:id/units/:unitId', (ctx, p) => {
  const user = requireRole(ctx, ...MANAGERS);
  requireUnitAccess(user, p['unitId']);
  db.unitProducts = db.unitProducts.filter(x => !(x.productId === p['id'] && x.storeUnitId === p['unitId']));
  audit(user, 'UnitProduct', `${p['id']}/${p['unitId']}`, 'Deleted');
  return undefined;
});
route('PUT', 'products/:id/addons', (ctx, p) => {
  const user = requireRole(ctx, 'OwnerAdmin');
  const product = db.products.find(x => x.id === p['id']) ?? fail(404, 'Produto não encontrado.');
  product.addonIds = (ctx.body.addonIds ?? []).filter((id: string) => db.addons.some(a => a.id === id));
  audit(user, 'ProductAddon', product.id, 'Modified', product.addonIds);
  return undefined;
});

route('GET', 'pizza-sizes', ctx => { requireRole(ctx, ...MANAGERS); return db.sizes.slice().sort(byOrder); });
function saveSize(ctx: Ctx, id: string | null) {
  const user = requireRole(ctx, 'OwnerAdmin');
  const b = ctx.body;
  requireName(b);
  if (!(Number(b.maxFlavors) >= 1)) fail(400, 'Dados inválidos.', ['O tamanho deve permitir ao menos 1 sabor.']);
  const data = { name: b.name.trim(), description: b.description ?? null, slices: Number(b.slices) || 0, diameterCm: b.diameterCm == null ? null : Number(b.diameterCm), maxFlavors: Number(b.maxFlavors), displayOrder: Number(b.displayOrder) || 0 };
  if (id) {
    const s = db.sizes.find(x => x.id === id) ?? fail(404, 'Tamanho não encontrado.');
    Object.assign(s, data);
    audit(user, 'PizzaSize', id, 'Modified', data);
    return s;
  }
  const s = { ...data, id: newId(), isActive: true };
  db.sizes.push(s);
  audit(user, 'PizzaSize', s.id, 'Added', data);
  return s;
}
route('POST', 'pizza-sizes', ctx => saveSize(ctx, null));
route('PUT', 'pizza-sizes/:id', (ctx, p) => saveSize(ctx, p['id']));
route('PATCH', 'pizza-sizes/:id/active', (ctx, p) => setActive(ctx, db.sizes, p['id'], 'PizzaSize'));

const flavorAdmin = (f: DemoDb['flavors'][number]) => ({ ...f, productName: db.products.find(p => p.id === f.productId)?.name ?? '' });
route('GET', 'pizza-flavors', ctx => {
  requireRole(ctx, ...MANAGERS);
  const productId = ctx.q.get('productId');
  return db.flavors.filter(f => !productId || f.productId === productId).sort(byOrder).map(flavorAdmin);
});
function saveFlavor(ctx: Ctx, id: string | null) {
  const user = requireRole(ctx, 'OwnerAdmin');
  const b = ctx.body;
  requireName(b);
  const data = { productId: b.productId, name: b.name.trim(), description: b.description ?? null, ingredients: b.ingredients ?? null, displayOrder: Number(b.displayOrder) || 0 };
  if (id) {
    const f = db.flavors.find(x => x.id === id) ?? fail(404, 'Sabor não encontrado.');
    Object.assign(f, data);
    audit(user, 'PizzaFlavor', id, 'Modified', data);
    return flavorAdmin(f);
  }
  const f = { ...data, id: newId(), isActive: true };
  db.flavors.push(f);
  audit(user, 'PizzaFlavor', f.id, 'Added', data);
  return flavorAdmin(f);
}
route('POST', 'pizza-flavors', ctx => saveFlavor(ctx, null));
route('PUT', 'pizza-flavors/:id', (ctx, p) => saveFlavor(ctx, p['id']));
route('PATCH', 'pizza-flavors/:id/active', (ctx, p) => setActive(ctx, db.flavors, p['id'], 'PizzaFlavor'));
const flavorPrices = (id: string) => db.flavorPrices.filter(x => x.flavorId === id)
  .map(x => ({ storeUnitId: x.storeUnitId, pizzaSizeId: x.pizzaSizeId, price: x.price, isAvailable: x.isAvailable }));
route('GET', 'pizza-flavors/:id/prices', (ctx, p) => { requireRole(ctx, ...MANAGERS); return flavorPrices(p['id']); });
route('PUT', 'pizza-flavors/:id/prices', (ctx, p) => {
  const user = requireRole(ctx, ...MANAGERS);
  const id = p['id'];
  for (const row of (ctx.body.prices ?? []) as { storeUnitId: string; pizzaSizeId: string; price: number | null; isAvailable: boolean }[]) {
    if (!canAccessUnit(user, row.storeUnitId)) continue;
    db.flavorPrices = db.flavorPrices.filter(x => !(x.flavorId === id && x.storeUnitId === row.storeUnitId && x.pizzaSizeId === row.pizzaSizeId));
    if (row.price != null && Number(row.price) > 0) db.flavorPrices.push({ flavorId: id, storeUnitId: row.storeUnitId, pizzaSizeId: row.pizzaSizeId, price: Number(row.price), isAvailable: !!row.isAvailable });
  }
  audit(user, 'UnitFlavorPrice', id, 'Modified', ctx.body.prices);
  return flavorPrices(id);
});

const addonAdmin = (a: DemoDb['addons'][number]) => ({
  ...a,
  isCrust: !!a.isCrust,
  units: db.unitAddons.filter(x => x.addonId === a.id).map(x => ({ storeUnitId: x.storeUnitId, storeUnitName: db.units.find(u => u.id === x.storeUnitId)?.name ?? '', price: x.price, isAvailable: x.isAvailable })),
  productIds: db.products.filter(p => p.addonIds.includes(a.id)).map(p => p.id)
});
route('GET', 'addons', ctx => { requireRole(ctx, ...MANAGERS); return db.addons.slice().sort((a, b) => a.name.localeCompare(b.name)).map(addonAdmin); });
function saveAddon(ctx: Ctx, id: string | null) {
  const user = requireRole(ctx, 'OwnerAdmin');
  requireName(ctx.body);
  const data = { name: ctx.body.name.trim(), description: ctx.body.description ?? null, isCrust: !!ctx.body.isCrust };
  if (id) {
    const a = db.addons.find(x => x.id === id) ?? fail(404, 'Adicional não encontrado.');
    Object.assign(a, data);
    audit(user, 'Addon', id, 'Modified', data);
    return { id };
  }
  const a = { ...data, id: newId(), isActive: true };
  db.addons.push(a);
  audit(user, 'Addon', a.id, 'Added', data);
  return { id: a.id };
}
route('POST', 'addons', ctx => saveAddon(ctx, null));
route('PUT', 'addons/:id', (ctx, p) => saveAddon(ctx, p['id']));
route('PATCH', 'addons/:id/active', (ctx, p) => setActive(ctx, db.addons, p['id'], 'Addon'));
route('PUT', 'addons/:id/units/:unitId', (ctx, p) => {
  const user = requireRole(ctx, ...MANAGERS);
  requireUnitAccess(user, p['unitId']);
  const data = { price: Number(ctx.body.price) || 0, isAvailable: !!ctx.body.isAvailable };
  const existing = db.unitAddons.find(x => x.addonId === p['id'] && x.storeUnitId === p['unitId']);
  if (existing) Object.assign(existing, data); else db.unitAddons.push({ addonId: p['id'], storeUnitId: p['unitId'], ...data });
  audit(user, 'UnitAddon', `${p['id']}/${p['unitId']}`, existing ? 'Modified' : 'Added', data);
  return undefined;
});
route('DELETE', 'addons/:id/units/:unitId', (ctx, p) => {
  const user = requireRole(ctx, ...MANAGERS);
  requireUnitAccess(user, p['unitId']);
  db.unitAddons = db.unitAddons.filter(x => !(x.addonId === p['id'] && x.storeUnitId === p['unitId']));
  audit(user, 'UnitAddon', `${p['id']}/${p['unitId']}`, 'Deleted');
  return undefined;
});

const comboAdmin = (c: DemoDb['combos'][number]) => ({
  ...c,
  items: c.items.map(i => ({
    ...i, productName: db.products.find(p => p.id === i.productId)?.name ?? '',
    pizzaSizeName: i.pizzaSizeId ? db.sizes.find(s => s.id === i.pizzaSizeId)?.name : undefined
  })),
  units: db.unitCombos.filter(x => x.comboId === c.id).map(x => ({ storeUnitId: x.storeUnitId, storeUnitName: db.units.find(u => u.id === x.storeUnitId)?.name ?? '', price: x.price, isAvailable: x.isAvailable }))
});
route('GET', 'combos', ctx => { requireRole(ctx, ...MANAGERS); return db.combos.slice().sort((a, b) => a.name.localeCompare(b.name)).map(comboAdmin); });
function saveCombo(ctx: Ctx, id: string | null) {
  const user = requireRole(ctx, 'OwnerAdmin');
  const b = ctx.body;
  requireName(b);
  if (!(Number(b.price) > 0)) fail(400, 'Dados inválidos.', ['Informe o preço do combo.']);
  if (!b.items?.length) fail(400, 'Dados inválidos.', ['Inclua ao menos um item no combo.']);
  const data = {
    name: b.name.trim(), description: b.description ?? null, imageUrl: b.imageUrl || null, price: Number(b.price),
    validFrom: b.validFrom || null, validUntil: b.validUntil || null,
    items: (b.items as any[]).map(i => ({ id: newId(), type: i.type, productId: i.productId, pizzaSizeId: i.type === 'PizzaSlot' ? i.pizzaSizeId : null, quantity: Number(i.quantity) || 1 }))
  };
  if (id) {
    const c = db.combos.find(x => x.id === id) ?? fail(404, 'Combo não encontrado.');
    Object.assign(c, data);
    audit(user, 'Combo', id, 'Modified', b);
    return comboAdmin(c);
  }
  const c = { ...data, id: newId(), isActive: true };
  db.combos.push(c);
  audit(user, 'Combo', c.id, 'Added', b);
  return comboAdmin(c);
}
route('POST', 'combos', ctx => saveCombo(ctx, null));
route('PUT', 'combos/:id', (ctx, p) => saveCombo(ctx, p['id']));
route('PATCH', 'combos/:id/active', (ctx, p) => setActive(ctx, db.combos, p['id'], 'Combo'));
route('PUT', 'combos/:id/units/:unitId', (ctx, p) => {
  const user = requireRole(ctx, ...MANAGERS);
  requireUnitAccess(user, p['unitId']);
  const data = { price: ctx.body.price == null || ctx.body.price === '' ? null : Number(ctx.body.price), isAvailable: !!ctx.body.isAvailable };
  const existing = db.unitCombos.find(x => x.comboId === p['id'] && x.storeUnitId === p['unitId']);
  if (existing) Object.assign(existing, data); else db.unitCombos.push({ comboId: p['id'], storeUnitId: p['unitId'], ...data });
  audit(user, 'UnitCombo', `${p['id']}/${p['unitId']}`, existing ? 'Modified' : 'Added', data);
  return undefined;
});
route('DELETE', 'combos/:id/units/:unitId', (ctx, p) => {
  const user = requireRole(ctx, ...MANAGERS);
  requireUnitAccess(user, p['unitId']);
  db.unitCombos = db.unitCombos.filter(x => !(x.comboId === p['id'] && x.storeUnitId === p['unitId']));
  audit(user, 'UnitCombo', `${p['id']}/${p['unitId']}`, 'Deleted');
  return undefined;
});

// ---------------------------------------------------------------- promoções e usuários

route('GET', 'promotions', ctx => {
  requireRole(ctx, 'OwnerAdmin');
  return paged(db.promotions.slice().sort((a, b) => b.validUntil.localeCompare(a.validUntil)), ctx.q, 100);
});
function savePromotion(ctx: Ctx, id: string | null) {
  const user = requireRole(ctx, 'OwnerAdmin');
  const b = ctx.body;
  const errors: string[] = [];
  if (!b.name?.trim()) errors.push('Informe o nome.');
  if (!(Number(b.discountValue) > 0)) errors.push('Informe o valor do desconto.');
  if (b.discountType === 'Percentage' && Number(b.discountValue) > 100) errors.push('O percentual não pode passar de 100%.');
  if (!b.validFrom || !b.validUntil || b.validUntil < b.validFrom) errors.push('Informe um período de validade válido.');
  if (errors.length) fail(400, 'Dados inválidos.', errors);
  const code = b.couponCode?.trim().toUpperCase() || null;
  if (code && db.promotions.some(p => p.couponCode === code && p.id !== id)) fail(409, 'Já existe uma promoção com este cupom.');
  const data = {
    name: b.name.trim(), description: b.description ?? null, couponCode: code, discountType: b.discountType, discountValue: Number(b.discountValue),
    minimumOrderValue: b.minimumOrderValue == null || b.minimumOrderValue === '' ? null : Number(b.minimumOrderValue),
    validFrom: b.validFrom, validUntil: b.validUntil, unitIds: b.unitIds ?? [], productIds: b.productIds ?? [], categoryIds: b.categoryIds ?? []
  };
  if (id) {
    const p = db.promotions.find(x => x.id === id) ?? fail(404, 'Promoção não encontrada.');
    Object.assign(p, data);
    audit(user, 'Promotion', id, 'Modified', data);
    return p;
  }
  const p = { ...data, id: newId(), isActive: true };
  db.promotions.push(p);
  audit(user, 'Promotion', p.id, 'Added', data);
  return p;
}
route('POST', 'promotions', ctx => savePromotion(ctx, null));
route('PUT', 'promotions/:id', (ctx, p) => savePromotion(ctx, p['id']));
route('PATCH', 'promotions/:id/active', (ctx, p) => setActive(ctx, db.promotions, p['id'], 'Promotion'));

route('GET', 'users', ctx => {
  requireRole(ctx, 'OwnerAdmin');
  const role = ctx.q.get('role'), unitId = ctx.q.get('unitId'), search = normalize(ctx.q.get('search'));
  const list = db.users.filter(u => (!role || u.role === role) && (!unitId || u.unitIds.includes(unitId))
    && (!search || normalize(u.name).includes(search) || normalize(u.email).includes(search)))
    .sort((a, b) => a.name.localeCompare(b.name))
    .map(u => ({ id: u.id, name: u.name, email: u.email, phone: u.phone, role: u.role, isActive: u.isActive, unitIds: u.unitIds, createdAt: u.createdAt }));
  return paged(list, ctx.q, 100);
});
route('POST', 'users', ctx => {
  const admin = requireRole(ctx, 'OwnerAdmin');
  const b = ctx.body;
  const errors: string[] = [];
  if (!b.name?.trim()) errors.push('Informe o nome.');
  if (!/^\S+@\S+\.\S+$/.test(b.email ?? '')) errors.push('Informe um e-mail válido.');
  validatePassword(b.password, errors);
  if (errors.length) fail(400, 'Dados inválidos.', errors);
  if (db.users.some(u => u.email.toLowerCase() === b.email.trim().toLowerCase())) fail(409, 'Este e-mail já está cadastrado.');
  const user: UserRec = {
    id: newId(), name: b.name.trim(), email: b.email.trim(), phone: b.phone || null, role: b.role, isActive: true,
    unitIds: b.role === 'OwnerAdmin' || b.role === 'Customer' ? [] : (b.unitIds ?? []), createdAt: new Date().toISOString(), password: b.password
  };
  db.users.push(user);
  audit(admin, 'User', user.id, 'Added', { name: user.name, email: user.email, role: user.role });
  return { id: user.id };
});
route('PUT', 'users/:id', (ctx, p) => {
  const admin = requireRole(ctx, 'OwnerAdmin');
  const user = db.users.find(u => u.id === p['id']) ?? fail(404, 'Usuário não encontrado.');
  const b = ctx.body;
  if (!b.name?.trim()) fail(400, 'Dados inválidos.', ['Informe o nome.']);
  if (user.id === admin.id && (!b.isActive || b.role !== 'OwnerAdmin')) fail(422, 'Você não pode desativar nem rebaixar a própria conta.');
  if (b.newPassword) { const errors: string[] = []; validatePassword(b.newPassword, errors); if (errors.length) fail(400, 'Dados inválidos.', errors); user.password = b.newPassword; }
  Object.assign(user, { name: b.name.trim(), phone: b.phone || null, role: b.role, isActive: !!b.isActive, unitIds: b.role === 'OwnerAdmin' || b.role === 'Customer' ? [] : (b.unitIds ?? []) });
  audit(admin, 'User', user.id, 'Modified', { name: user.name, role: user.role, isActive: user.isActive, unitIds: user.unitIds });
  return undefined;
});

// ---------------------------------------------------------------- dashboard e auditoria

route('GET', 'dashboard', ctx => {
  const user = requireRole(ctx, ...STAFF);
  const unitId = ctx.q.get('unitId');
  const from = ctx.q.get('from') ?? new Date(Date.now() - 7 * 86_400_000).toISOString();
  const to = ctx.q.get('to') ?? new Date().toISOString();
  const unitIds = unitIdsOf(user).filter(id => !unitId || id === unitId);
  const orders = db.orders.filter(o => unitIds.includes(o.storeUnitId) && o.createdAt >= from && o.createdAt <= to);
  const valid = orders.filter(o => o.status !== 'Cancelled');
  const revenue = round(valid.reduce((s, o) => s + o.total, 0));
  const statusCount = new Map<OrderStatus, number>();
  orders.forEach(o => statusCount.set(o.status, (statusCount.get(o.status) ?? 0) + 1));
  const items = new Map<string, { quantity: number; revenue: number }>();
  valid.forEach(o => o.items.forEach(i => {
    const cur = items.get(i.name) ?? { quantity: 0, revenue: 0 };
    items.set(i.name, { quantity: cur.quantity + i.quantity, revenue: round(cur.revenue + i.lineTotal) });
  }));
  const result: Dashboard = {
    from, to, totalOrders: orders.length, cancelledOrders: orders.length - valid.length, openOrders: orders.filter(o => !isFinal(o)).length,
    revenue, averageTicket: valid.length ? round(revenue / valid.length) : 0,
    byStatus: [...statusCount].map(([status, count]) => ({ status, count })),
    byUnit: unitIds.map(id => {
      const list = orders.filter(o => o.storeUnitId === id), ok = list.filter(o => o.status !== 'Cancelled');
      const rev = round(ok.reduce((s, o) => s + o.total, 0));
      return { unitId: id, unitName: db.units.find(u => u.id === id)?.name ?? '', orders: list.length, revenue: rev, averageTicket: ok.length ? round(rev / ok.length) : 0, openOrders: list.filter(o => !isFinal(o)).length };
    }),
    topItems: [...items].map(([name, v]) => ({ name, ...v })).sort((a, b) => b.quantity - a.quantity || b.revenue - a.revenue).slice(0, 8)
  };
  return result;
});

route('GET', 'audit-logs', ctx => {
  requireRole(ctx, 'OwnerAdmin');
  const entityType = ctx.q.get('entityType');
  return paged(db.audit.filter(a => !entityType || a.entityType === entityType), ctx.q, 50);
});

// ---------------------------------------------------------------- dados iniciais com pedidos de exemplo

function seedWithOrders(): DemoDb {
  db = seedDb();
  const extraCustomers: [string, string][] = [['user-marina', 'Marina Alves'], ['user-rafael', 'Rafael Costa'], ['user-beatriz', 'Beatriz Souza'], ['user-tiago', 'Tiago Ramos']];
  for (const [id, name] of extraCustomers) {
    db.users.push({ id, name, email: `${id.slice(5)}@fornohub.local`, phone: '(00) 90000-0000', role: 'Customer', isActive: true, unitIds: [], createdAt: new Date().toISOString(), password: DEMO_PASSWORD });
  }
  const user = (id: string) => db.users.find(u => u.id === id)!;
  // Extras: bordas viram crustId (uma por pizza); o resto são adicionais.
  const isCrust = (id: string) => !!db.addons.find(a => a.id === id)?.isCrust;
  const pizza = (flavorIds: string[], size = 'size-g', extras: string[] = [], quantity = 1, productId = 'prod-pizza-salgada'): CartItemRequest =>
    ({ kind: 'Pizza', productId, pizzaSizeId: size, flavorIds, addonIds: extras.filter(id => !isCrust(id)), crustId: extras.find(isCrust) ?? null, quantity, comboPizzas: [] });
  const product = (productId: string, quantity = 1): CartItemRequest => ({ kind: 'Product', productId, flavorIds: [], addonIds: [], quantity, comboPizzas: [] });
  const familia = (flavorIds: string[], crustId: string | null = null): CartItemRequest =>
    ({ kind: 'Combo', comboId: 'combo-familia', flavorIds: [], addonIds: [], quantity: 1, comboPizzas: [{ comboItemId: 'ci-familia-pizza', flavorIds, crustId }] });
  const dupla = (a: string[], b: string[]): CartItemRequest =>
    ({ kind: 'Combo', comboId: 'combo-dupla', flavorIds: [], addonIds: [], quantity: 1, comboPizzas: [{ comboItemId: 'ci-dupla-pizza', flavorIds: a }, { comboItemId: 'ci-dupla-pizza', flavorIds: b }] });
  // Ruas e CEPs reais do centro de Florianópolis; números e moradores fictícios.
  const centroAddr: Address = { street: 'Rua Felipe Schmidt', number: '515', complement: '', neighborhood: 'Centro', city: 'Florianópolis', state: 'SC', zipCode: '88010001', reference: '' };
  const vilaAddr: Address = { street: 'Rua Silva Jardim', number: '1240', complement: 'Casa 2', neighborhood: 'José Mendes', city: 'Florianópolis', state: 'SC', zipCode: '88020281', reference: '' };
  const jardimAddr: Address = { street: 'Rua Lauro Linhares', number: '780', complement: '', neighborhood: 'Trindade', city: 'Florianópolis', state: 'SC', zipCode: '88036001', reference: '' };

  interface Sample { unit: string; f: FulfillmentType; who: string; items: CartItemRequest[]; method: PaymentMethod; ago: number; status: OrderStatus; addr?: Address; coupon?: string; }
  const H = 60, D = 24 * H;
  const samples: Sample[] = [
    // Fila de hoje — Unidade Centro
    { unit: 'unit-centro', f: 'Delivery', who: 'user-marina', items: [pizza(['flv-calabresa', 'flv-mussarela']), product('prod-refri-2l')], method: 'Online', ago: 3, status: 'Received', addr: centroAddr },
    { unit: 'unit-centro', f: 'Pickup', who: 'user-rafael', items: [pizza(['flv-margherita'], 'size-m'), product('prod-suco', 2)], method: 'CashOnSite', ago: 9, status: 'Confirmed' },
    { unit: 'unit-centro', f: 'Delivery', who: 'user-beatriz', items: [familia(['flv-frango', 'flv-portuguesa', 'flv-4queijos'], 'addon-catupiry')], method: 'CardOnSite', ago: 17, status: 'Preparing', addr: vilaAddr },
    { unit: 'unit-centro', f: 'Delivery', who: 'user-tiago', items: [pizza(['flv-4queijos', 'flv-calabresa'], 'size-g', ['addon-catupiry']), product('prod-refri-lata', 2)], method: 'Online', ago: 41, status: 'Preparing', addr: centroAddr },
    { unit: 'unit-centro', f: 'Pickup', who: 'user-cliente2', items: [dupla(['flv-mussarela'], ['flv-margherita', 'flv-frango'])], method: 'Online', ago: 26, status: 'ReadyForPickup' },
    { unit: 'unit-centro', f: 'Delivery', who: 'user-cliente', items: [pizza(['flv-portuguesa', 'flv-calabresa'], 'size-g', ['addon-cheddar']), product('prod-petit')], method: 'Online', ago: 34, status: 'OutForDelivery', addr: centroAddr, coupon: 'BEMVINDO10' },
    { unit: 'unit-centro', f: 'Pickup', who: 'user-rafael', items: [pizza(['flv-mussarela'], 'size-p')], method: 'CashOnSite', ago: 95, status: 'Cancelled' },
    // Fila de hoje — Unidade Filial
    { unit: 'unit-filial', f: 'Delivery', who: 'user-marina', items: [pizza(['flv-frango', 'flv-margherita']), product('prod-refri-2l')], method: 'CashOnSite', ago: 6, status: 'Received', addr: jardimAddr },
    { unit: 'unit-filial', f: 'Pickup', who: 'user-beatriz', items: [pizza(['flv-chocolate', 'flv-chocolate-branco'], 'size-m', ['addon-borda-chocolate'], 1, 'prod-pizza-doce')], method: 'Online', ago: 14, status: 'Preparing' },
    // Histórico (dashboard e "Meus pedidos")
    { unit: 'unit-centro', f: 'Delivery', who: 'user-cliente', items: [familia(['flv-calabresa', 'flv-mussarela', 'flv-margherita'])], method: 'Online', ago: D + 3 * H, status: 'Completed', addr: centroAddr },
    { unit: 'unit-centro', f: 'Pickup', who: 'user-cliente', items: [pizza(['flv-frango'], 'size-m'), product('prod-agua')], method: 'CardOnSite', ago: 3 * D + 2 * H, status: 'Completed' },
    { unit: 'unit-centro', f: 'Delivery', who: 'user-tiago', items: [dupla(['flv-calabresa'], ['flv-portuguesa'])], method: 'Online', ago: D + 5 * H, status: 'Completed', addr: vilaAddr },
    { unit: 'unit-centro', f: 'Delivery', who: 'user-marina', items: [pizza(['flv-4queijos'], 'size-g', ['addon-bacon']), product('prod-refri-2l')], method: 'CashOnSite', ago: 2 * D + 4 * H, status: 'Completed', addr: centroAddr },
    { unit: 'unit-centro', f: 'Pickup', who: 'user-rafael', items: [pizza(['flv-margherita', 'flv-mussarela'], 'size-m'), product('prod-petit', 2)], method: 'Online', ago: 4 * D + H, status: 'Completed' },
    { unit: 'unit-centro', f: 'Delivery', who: 'user-beatriz', items: [familia(['flv-frango', 'flv-calabresa'])], method: 'Online', ago: 5 * D + 3 * H, status: 'Completed', addr: vilaAddr },
    { unit: 'unit-centro', f: 'Delivery', who: 'user-cliente2', items: [pizza(['flv-calabresa'], 'size-g'), product('prod-refri-lata', 3)], method: 'CardOnSite', ago: 6 * D + 2 * H, status: 'Completed', addr: centroAddr },
    { unit: 'unit-filial', f: 'Delivery', who: 'user-tiago', items: [pizza(['flv-calabresa', 'flv-frango']), product('prod-refri-2l')], method: 'Online', ago: D + 4 * H, status: 'Completed', addr: jardimAddr },
    { unit: 'unit-filial', f: 'Pickup', who: 'user-marina', items: [pizza(['flv-mussarela'], 'size-m'), product('prod-agua', 2)], method: 'CashOnSite', ago: 2 * D + 3 * H, status: 'Completed' },
    { unit: 'unit-filial', f: 'Delivery', who: 'user-rafael', items: [familia(['flv-portuguesa', 'flv-margherita', 'flv-calabresa'])], method: 'Online', ago: 4 * D + 2 * H, status: 'Completed', addr: jardimAddr },
    { unit: 'unit-filial', f: 'Pickup', who: 'user-beatriz', items: [pizza(['flv-banana'], 'size-p', [], 2, 'prod-pizza-doce')], method: 'Online', ago: 5 * D + H, status: 'Cancelled' }
  ];

  const now = Date.now();
  for (const s of samples.slice().sort((a, b) => b.ago - a.ago)) {
    const customer = user(s.who);
    const cart = priceCart({ storeUnitId: s.unit, fulfillmentType: s.f, deliveryAddress: s.addr ?? null, couponCode: s.coupon ?? null, items: s.items }, customer);
    const created = new Date(now - s.ago * 60_000);
    const order = createOrder(cart, customer, s.method, created);
    if (s.method === 'Online') {
      order.payments.push({ id: newId(), provider: 'fake', method: 'Online', amount: order.total, status: 'Approved', statusDetail: 'Pagamento aprovado (simulado)', createdAt: created.toISOString() });
      applyPayment(order, 'Approved', new Date(created.getTime() + 20_000));
    }
    const path: OrderStatus[] = s.status === 'Cancelled'
      ? ['Cancelled']
      : (['Confirmed', 'Preparing', 'ReadyForPickup', ...(s.f === 'Delivery' ? ['OutForDelivery' as const] : []), 'Completed'] as OrderStatus[])
        .slice(0, Math.max(0, ['Received', 'Confirmed', 'Preparing', 'ReadyForPickup', 'OutForDelivery', 'Completed'].indexOf(s.status) - (s.f === 'Pickup' && s.status === 'Completed' ? 1 : 0)));
    const step = Math.min(8, Math.max(1, Math.floor(s.ago / (path.length + 1)))) * 60_000;
    path.forEach((target, i) => {
      const actor = nextAuto({ ...order, status: (RULES.find(r => r.to === target && r.from === order.status)?.from ?? order.status) })?.[1] ?? staffName(order.storeUnitId, ['Attendant']);
      const at = new Date(Math.min(now - 60_000, created.getTime() + (i + 1) * step));
      setStatus(order, target, target === 'Cancelled' ? staffName(order.storeUnitId, ['UnitManager']) : actor, at, target === 'Cancelled' ? 'Cliente desistiu do pedido' : undefined);
    });
    if (s.status === 'Completed' && order.paymentStatus === 'Pending') {
      order.payments.forEach(x => { x.status = 'Approved'; x.statusDetail = 'Recebido na entrega/retirada'; });
      order.paymentStatus = 'Approved';
    }
  }
  return db;
}

// Inicialização: dados salvos no navegador ou, na primeira visita, os dados de exemplo.
db = loadDb() ?? seedWithOrders();
// Dados salvos antes da foto da pizza doce existir passam a usá-la.
const pizzaDoce = db.products.find(p => p.id === 'prod-pizza-doce');
if (pizzaDoce && !pizzaDoce.imageUrl) pizzaDoce.imageUrl = PIZZA_DOCE_IMAGE;
migrateCrustsAndFlavors(db);

/** Dados salvos antes das bordas: bordas viram bordas (fora dos adicionais por produto) e entram a borda e o sabor novos. */
function migrateCrustsAndFlavors(d: DemoDb) {
  const fresh = seedDb();
  for (const a of d.addons) if (a.isCrust === undefined) a.isCrust = a.name.startsWith('Borda');
  for (const a of fresh.addons.filter(x => !d.addons.some(y => y.id === x.id))) {
    d.addons.push(a);
    d.unitAddons.push(...fresh.unitAddons.filter(x => x.addonId === a.id));
  }
  const crustIds = new Set(d.addons.filter(a => a.isCrust).map(a => a.id));
  for (const p of d.products) p.addonIds = p.addonIds.filter(id => !crustIds.has(id));
  for (const f of fresh.flavors.filter(x => !d.flavors.some(y => y.id === x.id) && d.products.some(p => p.id === x.productId))) {
    d.flavors.push(f);
    d.flavorPrices.push(...fresh.flavorPrices.filter(x => x.flavorId === f.id && d.units.some(u => u.id === x.storeUnitId)));
  }
}
saveDb(db);
