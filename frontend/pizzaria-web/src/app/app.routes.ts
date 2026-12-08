import { Routes } from '@angular/router';
import { roleGuard } from './core/guards';

const STAFF = ['OwnerAdmin', 'UnitManager', 'Attendant', 'Kitchen', 'Courier'] as const;
const MANAGERS = ['OwnerAdmin', 'UnitManager'] as const;

/** Áreas separadas: loja (cliente), operação (cozinha/atendimento/entrega) e administração. */
export const routes: Routes = [
  // Loja
  { path: '', title: 'FornoHub', loadComponent: () => import('./store/pages/home.page').then(m => m.HomePage) },
  { path: 'cardapio', title: 'Cardápio — FornoHub', loadComponent: () => import('./store/pages/menu.page').then(m => m.MenuPage) },
  { path: 'carrinho', title: 'Carrinho — FornoHub', loadComponent: () => import('./store/pages/cart.page').then(m => m.CartPage) },
  { path: 'checkout', title: 'Finalizar — FornoHub', canActivate: [roleGuard('Customer')], loadComponent: () => import('./store/pages/checkout.page').then(m => m.CheckoutPage) },
  { path: 'meus-pedidos', title: 'Meus pedidos — FornoHub', canActivate: [roleGuard('Customer')], loadComponent: () => import('./store/pages/my-orders.page').then(m => m.MyOrdersPage) },
  { path: 'pedido/:id', title: 'Pedido — FornoHub', canActivate: [roleGuard()], loadComponent: () => import('./store/pages/order-tracking.page').then(m => m.OrderTrackingPage) },
  { path: 'minha-conta', title: 'Minha conta — FornoHub', canActivate: [roleGuard('Customer')], loadComponent: () => import('./store/pages/account.page').then(m => m.AccountPage) },

  // Autenticação
  { path: 'entrar', title: 'Entrar — FornoHub', loadComponent: () => import('./auth/auth.pages').then(m => m.LoginPage) },
  { path: 'cadastro', title: 'Criar conta — FornoHub', loadComponent: () => import('./auth/auth.pages').then(m => m.RegisterPage) },
  { path: 'recuperar-senha', title: 'Recuperar senha — FornoHub', loadComponent: () => import('./auth/auth.pages').then(m => m.PasswordPage) },

  // Operação
  { path: 'operacao', title: 'Operação — FornoHub', canActivate: [roleGuard(...STAFF)], loadComponent: () => import('./ops/queue.page').then(m => m.QueuePage) },
  { path: 'operacao/pedido/:id', title: 'Pedido — Operação', canActivate: [roleGuard(...STAFF)], loadComponent: () => import('./ops/order-detail.page').then(m => m.OpsOrderDetailPage) },

  // Administração
  {
    path: 'admin', canActivate: [roleGuard(...MANAGERS)],
    loadComponent: () => import('./admin/admin-layout').then(m => m.AdminLayout),
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
      { path: 'dashboard', title: 'Dashboard — Admin', loadComponent: () => import('./admin/dashboard.page').then(m => m.DashboardPage) },
      { path: 'unidades', title: 'Unidades — Admin', loadComponent: () => import('./admin/units.page').then(m => m.UnitsPage) },
      { path: 'cardapio', title: 'Cardápio — Admin', loadComponent: () => import('./admin/catalog-basics.page').then(m => m.CatalogBasicsPage) },
      { path: 'produtos', title: 'Produtos — Admin', loadComponent: () => import('./admin/products.page').then(m => m.ProductsPage) },
      { path: 'combos', title: 'Combos — Admin', loadComponent: () => import('./admin/combos.page').then(m => m.CombosPage) },
      { path: 'promocoes', title: 'Promoções — Admin', canActivate: [roleGuard('OwnerAdmin')], loadComponent: () => import('./admin/promotions.page').then(m => m.PromotionsPage) },
      { path: 'usuarios', title: 'Usuários — Admin', canActivate: [roleGuard('OwnerAdmin')], loadComponent: () => import('./admin/users.page').then(m => m.UsersPage) },
      { path: 'auditoria', title: 'Auditoria — Admin', canActivate: [roleGuard('OwnerAdmin')], loadComponent: () => import('./admin/audit.page').then(m => m.AuditPage) }
    ]
  },
  { path: '**', redirectTo: '' }
];
