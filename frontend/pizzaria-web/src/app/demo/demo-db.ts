import {
  Address, ComboItemType, CustomerAddress, DayOfWeek, OrderDetail, ProductType, StoreHours, UserRole
} from '../core/models';
import { AuditLog, DeliveryArea, PromotionAdmin, Size } from '../admin/admin.models';

/**
 * Banco de dados da demonstração (GitHub Pages). Espelha os dados do DbSeeder do backend e fica salvo no
 * localStorage do navegador. Tudo é fictício: unidades, endereços, contatos e contas.
 */
export const DEMO_PASSWORD = 'Demo@12345';
const STORAGE_KEY = 'fornohub.demo.db';
// 2: unidades e áreas de entrega reais no centro de Florianópolis (CEPs reais via ViaCEP).
const VERSION = 2;

export interface UnitRec {
  id: string; name: string; code: string; phone: string; address: Address; timeZoneId: string; isActive: boolean;
  isAcceptingOrders: boolean; offersDelivery: boolean; offersPickup: boolean; deliveryFee: number; minimumOrderValue: number;
  estimatedPrepMinutes: number; estimatedDeliveryMinutes: number;
  acceptsOnlinePayment: boolean; acceptsCashOnSite: boolean; acceptsCardOnSite: boolean;
  hours: StoreHours[]; deliveryAreas: DeliveryArea[];
}
export interface CategoryRec { id: string; name: string; description?: string | null; displayOrder: number; isActive: boolean; }
export interface ProductRec {
  id: string; name: string; description?: string | null; imageUrl?: string | null; categoryId: string; type: ProductType;
  isActive: boolean; displayOrder: number; addonIds: string[];
  /** Pizza oferece escolha de borda (ausente = sim). Desligar é decisão explícita do estabelecimento. */
  offersCrust?: boolean;
}
export interface UnitProductRec { productId: string; storeUnitId: string; price: number | null; isAvailable: boolean; isVisible: boolean; }
export interface FlavorRec { id: string; productId: string; name: string; description?: string | null; ingredients?: string | null; displayOrder: number; isActive: boolean; }
export interface FlavorPriceRec { flavorId: string; storeUnitId: string; pizzaSizeId: string; price: number; isAvailable: boolean; }
export interface AddonRec { id: string; name: string; description?: string | null; isActive: boolean; isCrust?: boolean; }
export interface UnitAddonRec { addonId: string; storeUnitId: string; price: number; isAvailable: boolean; }
export interface ComboItemRec { id: string; type: ComboItemType; productId: string; pizzaSizeId?: string | null; quantity: number; }
export interface ComboRec {
  id: string; name: string; description?: string | null; imageUrl?: string | null; price: number;
  validFrom?: string | null; validUntil?: string | null; isActive: boolean; items: ComboItemRec[];
}
export interface UnitComboRec { comboId: string; storeUnitId: string; price: number | null; isAvailable: boolean; }
export interface UserRec {
  id: string; name: string; email: string; phone?: string | null; role: UserRole; isActive: boolean; unitIds: string[];
  createdAt: string; password: string;
}
export interface AddressRec extends CustomerAddress { userId: string; }
export type OrderRec = Omit<OrderDetail, 'allowedTransitions' | 'canRetryPayment' | 'canConfirmOnSitePayment' | 'itemCount'> & {
  clientRequestId?: string; autoAdvance?: boolean;
};

export interface DemoDb {
  version: number;
  units: UnitRec[];
  categories: CategoryRec[];
  sizes: Size[];
  products: ProductRec[];
  unitProducts: UnitProductRec[];
  flavors: FlavorRec[];
  flavorPrices: FlavorPriceRec[];
  addons: AddonRec[];
  unitAddons: UnitAddonRec[];
  combos: ComboRec[];
  unitCombos: UnitComboRec[];
  promotions: PromotionAdmin[];
  users: UserRec[];
  addresses: AddressRec[];
  orders: OrderRec[];
  audit: AuditLog[];
}

const ALL_DAYS: DayOfWeek[] = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const round = (n: number) => Math.round(n * 100) / 100;

/** Foto da pizza doce (meio-a-meio chocolate branco e preto). */
export const PIZZA_DOCE_IMAGE = 'img/pizza-doce.jpg';

export function seedDb(now = new Date()): DemoDb {
  const iso = now.toISOString();
  const daysFrom = (d: number) => new Date(now.getTime() + d * 86_400_000).toISOString();

  const centro: UnitRec = {
    id: 'unit-centro', name: 'Unidade Centro', code: 'CENTRO', phone: '(00) 0000-0001', timeZoneId: 'America/Sao_Paulo', isActive: true,
    address: { street: 'Rua Esteves Júnior', number: '120', neighborhood: 'Centro', city: 'Florianópolis', state: 'SC', zipCode: '88015130' },
    isAcceptingOrders: true, offersDelivery: true, offersPickup: true, deliveryFee: 6, minimumOrderValue: 30,
    estimatedPrepMinutes: 25, estimatedDeliveryMinutes: 20, acceptsOnlinePayment: true, acceptsCashOnSite: true, acceptsCardOnSite: true,
    // Centro: 24h para facilitar a demonstração (abertura == fechamento).
    hours: ALL_DAYS.map(d => ({ dayOfWeek: d, openTime: '00:00', closeTime: '00:00', isClosed: false })),
    deliveryAreas: [
      // Áreas reais do centro de Florianópolis (lojas fictícias): bairro ou faixa de CEP.
      { id: 'area-centro-cep', name: 'Centro (faixa de CEP)', neighborhood: 'Centro', zipCodeStart: '88010000', zipCodeEnd: '88015999', fee: 5, minimumOrderValue: null, isActive: true },
      { id: 'area-centro-josemendes', name: 'José Mendes', neighborhood: 'José Mendes', zipCodeStart: null, zipCodeEnd: null, fee: 7, minimumOrderValue: null, isActive: true },
      { id: 'area-centro-agronomica', name: 'Agronômica', neighborhood: 'Agronômica', zipCodeStart: null, zipCodeEnd: null, fee: 9, minimumOrderValue: 40, isActive: true }
    ]
  };
  const filial: UnitRec = {
    id: 'unit-filial', name: 'Unidade Filial', code: 'FILIAL', phone: '(00) 0000-0002', timeZoneId: 'America/Sao_Paulo', isActive: true,
    address: { street: 'Rua Lauro Linhares', number: '1288', neighborhood: 'Trindade', city: 'Florianópolis', state: 'SC', zipCode: '88036002' },
    isAcceptingOrders: true, offersDelivery: true, offersPickup: true, deliveryFee: 8, minimumOrderValue: 40,
    estimatedPrepMinutes: 30, estimatedDeliveryMinutes: 25, acceptsOnlinePayment: true, acceptsCashOnSite: true, acceptsCardOnSite: false,
    hours: ALL_DAYS.map(d => ({ dayOfWeek: d, openTime: '11:00', closeTime: '23:00', isClosed: d === 'Monday' })),
    deliveryAreas: [
      { id: 'area-filial-cep', name: 'Trindade (faixa de CEP)', neighborhood: 'Trindade', zipCodeStart: '88036000', zipCodeEnd: '88036999', fee: 7, minimumOrderValue: null, isActive: true },
      { id: 'area-filial-agronomica', name: 'Agronômica', neighborhood: 'Agronômica', zipCodeStart: null, zipCodeEnd: null, fee: 6, minimumOrderValue: null, isActive: true }
    ]
  };

  const categories: CategoryRec[] = [
    { id: 'cat-pizzas', name: 'Pizzas', displayOrder: 1, isActive: true },
    { id: 'cat-bebidas', name: 'Bebidas', displayOrder: 2, isActive: true },
    { id: 'cat-sobremesas', name: 'Sobremesas', displayOrder: 3, isActive: true }
  ];
  const sizes: Size[] = [
    { id: 'size-p', name: 'Pequena', slices: 4, diameterCm: 25, maxFlavors: 1, displayOrder: 1, isActive: true },
    { id: 'size-m', name: 'Média', slices: 6, diameterCm: 30, maxFlavors: 2, displayOrder: 2, isActive: true },
    { id: 'size-g', name: 'Grande', slices: 8, diameterCm: 35, maxFlavors: 3, displayOrder: 3, isActive: true }
  ];
  const p = (id: string, name: string, categoryId: string, type: ProductType, displayOrder: number, description?: string, addonIds: string[] = []): ProductRec =>
    ({ id, name, description, categoryId, type, displayOrder, isActive: true, addonIds, imageUrl: null });
  const products: ProductRec[] = [
    p('prod-pizza-salgada', 'Pizza Salgada', 'cat-pizzas', 'Pizza', 1, 'Monte sua pizza com até 3 sabores salgados.', ['addon-bacon']),
    { ...p('prod-pizza-doce', 'Pizza Doce', 'cat-sobremesas', 'Pizza', 1, 'Pizzas doces para a sobremesa.'), imageUrl: PIZZA_DOCE_IMAGE },
    p('prod-refri-lata', 'Refrigerante Lata 350ml', 'cat-bebidas', 'Simple', 1),
    p('prod-refri-2l', 'Refrigerante 2L', 'cat-bebidas', 'Simple', 2),
    p('prod-suco', 'Suco Natural 500ml', 'cat-bebidas', 'Simple', 3, 'Laranja ou limão.'),
    p('prod-agua', 'Água Mineral 500ml', 'cat-bebidas', 'Simple', 4),
    p('prod-petit', 'Petit Gâteau', 'cat-sobremesas', 'Simple', 2, 'Com sorvete de creme.')
  ];
  const up = (productId: string, storeUnitId: string, price: number | null, isAvailable = true): UnitProductRec =>
    ({ productId, storeUnitId, price, isAvailable, isVisible: true });
  const unitProducts: UnitProductRec[] = [
    up('prod-pizza-salgada', centro.id, null), up('prod-pizza-salgada', filial.id, null),
    up('prod-pizza-doce', centro.id, null), up('prod-pizza-doce', filial.id, null),
    up('prod-refri-lata', centro.id, 6), up('prod-refri-lata', filial.id, 6.5),
    up('prod-refri-2l', centro.id, 12), up('prod-refri-2l', filial.id, 13),
    up('prod-suco', centro.id, 9),
    up('prod-agua', centro.id, 4), up('prod-agua', filial.id, 4),
    up('prod-petit', centro.id, 18), up('prod-petit', filial.id, 19, false)
  ];

  const flavorData: [string, string, string, string, number[], boolean][] = [
    ['flv-mussarela', 'prod-pizza-salgada', 'Mussarela', 'Molho de tomate, mussarela, orégano', [32, 42, 52], true],
    ['flv-calabresa', 'prod-pizza-salgada', 'Calabresa', 'Molho de tomate, mussarela, calabresa, cebola', [34, 45, 56], true],
    ['flv-margherita', 'prod-pizza-salgada', 'Margherita', 'Molho de tomate, mussarela, tomate, manjericão', [36, 47, 58], true],
    ['flv-frango', 'prod-pizza-salgada', 'Frango com Catupiry', 'Molho de tomate, frango desfiado, catupiry', [38, 50, 62], true],
    ['flv-portuguesa', 'prod-pizza-salgada', 'Portuguesa', 'Presunto, ovo, cebola, ervilha, mussarela', [38, 50, 62], true],
    ['flv-4queijos', 'prod-pizza-salgada', 'Quatro Queijos', 'Mussarela, provolone, parmesão, gorgonzola', [42, 55, 68], false],
    ['flv-chocolate', 'prod-pizza-doce', 'Chocolate', 'Chocolate ao leite e granulado', [36, 46, 56], true],
    ['flv-banana', 'prod-pizza-doce', 'Banana com Canela', 'Banana, açúcar, canela e leite condensado', [34, 44, 54], true],
    ['flv-chocolate-branco', 'prod-pizza-doce', 'Chocolate Branco', 'Chocolate branco derretido e raspas de chocolate branco', [38, 48, 58], true]
  ];
  const flavors: FlavorRec[] = [];
  const flavorPrices: FlavorPriceRec[] = [];
  flavorData.forEach(([id, productId, name, ingredients, prices, filialAvailable], i) => {
    flavors.push({ id, productId, name, ingredients, displayOrder: i + 1, isActive: true });
    sizes.forEach((s, si) => {
      flavorPrices.push({ flavorId: id, storeUnitId: centro.id, pizzaSizeId: s.id, price: prices[si], isAvailable: true });
      if (filialAvailable) flavorPrices.push({ flavorId: id, storeUnitId: filial.id, pizzaSizeId: s.id, price: round(prices[si] * 1.1), isAvailable: true });
    });
  });

  const addons: AddonRec[] = [
    // Bordas valem para todas as pizzas que oferecem borda (uma por pizza); adicionais são por produto.
    { id: 'addon-catupiry', name: 'Borda de Catupiry', isActive: true, isCrust: true },
    { id: 'addon-cheddar', name: 'Borda de Cheddar', isActive: true, isCrust: true },
    { id: 'addon-borda-chocolate', name: 'Borda de Chocolate', isActive: true, isCrust: true },
    { id: 'addon-bacon', name: 'Bacon extra', isActive: true }
  ];
  const unitAddons: UnitAddonRec[] = [
    { addonId: 'addon-catupiry', storeUnitId: centro.id, price: 8, isAvailable: true },
    { addonId: 'addon-catupiry', storeUnitId: filial.id, price: 9, isAvailable: true },
    { addonId: 'addon-cheddar', storeUnitId: centro.id, price: 8, isAvailable: true },
    { addonId: 'addon-cheddar', storeUnitId: filial.id, price: 9, isAvailable: false },
    { addonId: 'addon-borda-chocolate', storeUnitId: centro.id, price: 9, isAvailable: true },
    { addonId: 'addon-borda-chocolate', storeUnitId: filial.id, price: 10, isAvailable: true },
    { addonId: 'addon-bacon', storeUnitId: centro.id, price: 5, isAvailable: true },
    { addonId: 'addon-bacon', storeUnitId: filial.id, price: 5.5, isAvailable: true }
  ];

  const combos: ComboRec[] = [
    {
      id: 'combo-familia', name: 'Combo Família', description: '1 pizza grande (até 3 sabores) + 1 refrigerante 2L.', price: 79.9, isActive: true,
      items: [
        { id: 'ci-familia-pizza', type: 'PizzaSlot', productId: 'prod-pizza-salgada', pizzaSizeId: 'size-g', quantity: 1 },
        { id: 'ci-familia-refri', type: 'Product', productId: 'prod-refri-2l', quantity: 1 }
      ]
    },
    {
      id: 'combo-dupla', name: 'Combo Dupla', description: '2 pizzas médias + 2 refrigerantes lata.', price: 99.9, isActive: true,
      items: [
        { id: 'ci-dupla-pizza', type: 'PizzaSlot', productId: 'prod-pizza-salgada', pizzaSizeId: 'size-m', quantity: 2 },
        { id: 'ci-dupla-refri', type: 'Product', productId: 'prod-refri-lata', quantity: 2 }
      ]
    }
  ];
  const unitCombos: UnitComboRec[] = [
    { comboId: 'combo-familia', storeUnitId: centro.id, price: null, isAvailable: true },
    { comboId: 'combo-familia', storeUnitId: filial.id, price: 84.9, isAvailable: true },
    { comboId: 'combo-dupla', storeUnitId: centro.id, price: null, isAvailable: true }
  ];

  const promotions: PromotionAdmin[] = [
    {
      id: 'promo-bemvindo', name: 'Boas-vindas 10%', description: '10% de desconto em pedidos a partir de R$ 50.', couponCode: 'BEMVINDO10',
      discountType: 'Percentage', discountValue: 10, minimumOrderValue: 50, validFrom: daysFrom(-1), validUntil: daysFrom(365),
      isActive: true, unitIds: [], productIds: [], categoryIds: []
    },
    {
      id: 'promo-bebidas-filial', name: 'Bebidas 15% na Filial', description: 'Desconto automático em bebidas na Unidade Filial.', couponCode: null,
      discountType: 'Percentage', discountValue: 15, minimumOrderValue: null, validFrom: daysFrom(-1), validUntil: daysFrom(365),
      isActive: true, unitIds: [filial.id], productIds: [], categoryIds: ['cat-bebidas']
    },
    {
      id: 'promo-natal', name: 'Natal (encerrada)', description: null, couponCode: 'NATAL2025', discountType: 'FixedAmount', discountValue: 15,
      minimumOrderValue: null, validFrom: '2025-12-01T00:00:00.000Z', validUntil: '2025-12-31T23:59:00.000Z', isActive: true,
      unitIds: [], productIds: [], categoryIds: []
    }
  ];

  const u = (id: string, name: string, email: string, role: UserRole, unitIds: string[] = []): UserRec =>
    ({ id, name, email, role, unitIds, phone: '(00) 90000-0000', isActive: true, createdAt: iso, password: DEMO_PASSWORD });
  const users: UserRec[] = [
    u('user-admin', 'Administrador', 'admin@fornohub.local', 'OwnerAdmin'),
    u('user-gerente-centro', 'Gerente Centro', 'gerente.centro@fornohub.local', 'UnitManager', [centro.id]),
    u('user-atendente-centro', 'Atendente Centro', 'atendente.centro@fornohub.local', 'Attendant', [centro.id]),
    u('user-cozinha-centro', 'Cozinha Centro', 'cozinha.centro@fornohub.local', 'Kitchen', [centro.id]),
    u('user-entregador-centro', 'Entregador Centro', 'entregador.centro@fornohub.local', 'Courier', [centro.id]),
    u('user-gerente-filial', 'Gerente Filial', 'gerente.filial@fornohub.local', 'UnitManager', [filial.id]),
    u('user-atendente-filial', 'Atendente Filial', 'atendente.filial@fornohub.local', 'Attendant', [filial.id]),
    u('user-cozinha-filial', 'Cozinha Filial', 'cozinha.filial@fornohub.local', 'Kitchen', [filial.id]),
    u('user-cliente', 'Cliente Demo', 'cliente@fornohub.local', 'Customer'),
    u('user-cliente2', 'Cliente Demo 2', 'cliente2@fornohub.local', 'Customer')
  ];
  const addresses: AddressRec[] = [{
    id: 'addr-casa', userId: 'user-cliente', label: 'Casa',
    address: { street: 'Rua Felipe Schmidt', number: '515', complement: '', neighborhood: 'Centro', city: 'Florianópolis', state: 'SC', zipCode: '88010001', reference: '' }
  }];

  return {
    version: VERSION, units: [centro, filial], categories, sizes, products, unitProducts, flavors, flavorPrices, addons, unitAddons,
    combos, unitCombos, promotions, users, addresses, orders: [], audit: []
  };
}

export function loadDb(): DemoDb | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const db = JSON.parse(raw) as DemoDb;
    return db.version === VERSION ? db : null;
  } catch {
    return null;
  }
}

export function saveDb(db: DemoDb) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(db)); } catch { /* armazenamento cheio/indisponível: segue em memória */ }
}

export function clearDb() { localStorage.removeItem(STORAGE_KEY); }
