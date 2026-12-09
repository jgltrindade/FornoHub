import { CurrencyPipe } from '@angular/common';
import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { errorMessage } from '../../core/http-errors';
import { CatalogCombo, CatalogProduct, UnitCatalog } from '../../core/models';
import { UiService } from '../../core/ui.service';
import { CartLine, CartStore } from '../cart.store';
import { MenuSectionsService } from '../menu-sections.service';
import { StoreApi } from '../store.api';
import { StoreContextService } from '../store-context.service';
import { ComboBuilder } from './combo-builder';
import { PizzaBuilder } from './pizza-builder';
import { DeliveryAddress } from '../../shared/delivery-address';

/** Cardápio da unidade selecionada: somente itens disponíveis e preços da unidade (RN-004/RN-006). */
@Component({
  selector: 'app-menu-page',
  imports: [DeliveryAddress, CurrencyPipe, RouterLink, PizzaBuilder, ComboBuilder],
  template: `
    <div class="menu-page">
      <img src="img/tijolos.jpg" alt="" aria-hidden="true" class="bg-bricks">
      <img src="img/forno-tijolo.jpg" alt="" aria-hidden="true" class="bg-oven">
      <div class="container stack page">
        @if (loading()) {
          <div class="empty"><span class="spinner"></span></div>
        } @else if (catalog(); as c) {
          <div class="head">
            <div class="stack head-copy">
              <p class="eyebrow">{{ c.unit.isOpenNow ? 'Aberta agora' : 'Fechada no momento' }} · preparo ~{{ c.unit.estimatedPrepMinutes }} min</p>
              <h1 class="title">Cardápio <em class="serif">{{ shortName(c.unit.name) }}</em></h1>
            </div>
          </div>
          @if (!c.unit.isOpenNow || !c.unit.isAcceptingOrders) {
            <div class="alert warn">A unidade não está recebendo pedidos agora. Você pode montar o carrinho, mas a finalização só será liberada quando ela abrir.</div>
          }

          <nav class="tabs" aria-label="Categorias">
            @for (sec of sections.sections(); track sec.id) {
              <button [class.active]="tab() === sec.id" (click)="tab.set(sec.id)">{{ sec.name }}</button>
            }
          </nav>

          <div class="layout">
            <section class="items" aria-live="polite">
              @if (tab() === 'combos') {
                <h2 class="cat-title">Combos</h2>
                <div class="combo-grid">
                  @for (combo of c.combos; track combo.id; let i = $index) {
                    <article class="combo">
                      <img [src]="combo.imageUrl || comboPhoto(i)" [alt]="combo.name" class="combo-img">
                      <div class="stack combo-body">
                        <h3>{{ combo.name }}</h3>
                        <p class="small muted">{{ combo.description }}</p>
                        <div class="row between foot"><span class="price">{{ combo.price | currency: 'BRL' }}</span>
                          <button class="btn primary sm" (click)="openCombo(combo)">Escolher</button></div>
                      </div>
                    </article>
                  }
                </div>
              } @else {
                @for (cat of c.categories; track cat.id) {
                  @if (tab() === cat.id) {
                    <h2 class="cat-title">{{ cat.name }}</h2>
                    @if (cat.description) { <p class="muted">{{ cat.description }}</p> }
                    <div class="products">
                      @for (p of cat.products; track p.id) {
                        @if (p.type === 'Pizza') {
                          <article class="pizza-card">
                            <img [src]="p.imageUrl || 'img/pizza-tabua.jpg'" [alt]="p.name" class="pizza-img">
                            <div class="stack pizza-body">
                              <div class="row between"><h3>{{ p.name }}</h3>
                                <span class="price from">a partir de <span>{{ p.startingPrice | currency: 'BRL' }}</span></span></div>
                              @if (p.description) { <p class="muted">{{ p.description }}</p> }
                              <p class="small muted sum">{{ sizesSummary(p) }}</p>
                              <p class="small muted sizes">{{ sizesLine(p) }}@if (c.pizzaPricingRule) { <br>Regra de preço: {{ c.pizzaPricingRule }}. }</p>
                              @if (p.flavors.length) {
                                <ul class="flavors">
                                  @for (f of p.flavors; track f.id) { <li>{{ f.name }}</li> }
                                </ul>
                              }
                              <button class="btn primary build" (click)="pizza.set(p)">Montar pizza
                                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"></path></svg></button>
                            </div>
                          </article>
                        } @else {
                          <div class="simple">
                            <span class="stack simple-text"><strong>{{ p.name }}</strong>@if (p.description) { <span class="small muted">{{ p.description }}</span> }</span>
                            <span class="row simple-end"><span class="price">{{ p.price | currency: 'BRL' }}</span>
                              <button class="plus" (click)="addSimple(p)" [attr.aria-label]="'Adicionar ' + p.name">+</button></span>
                          </div>
                        }
                      } @empty { <div class="empty">Nenhum item disponível nesta categoria.</div> }
                    </div>
                  }
                }
              }
            </section>

            <aside class="ticket-paper order" aria-label="Seu pedido">
              <div class="sec">
                <div class="line eyebrow-paper"><span>Comanda · Seu pedido</span><span>{{ cart.count() }} {{ cart.count() === 1 ? 'item' : 'itens' }}</span></div>
                @for (line of cart.lines(); track line.key) {
                  <div class="line">
                    <span class="stack tight"><strong>{{ line.quantity }}× {{ line.label.toUpperCase() }}</strong>
                      @if (line.detail) { <span class="small muted">{{ line.detail }}</span> }</span>
                  </div>
                } @empty {
                  <p class="small muted">Nenhum item ainda. Escolha um combo ou monte sua pizza.</p>
                }
              </div>
              <div class="perf" aria-hidden="true"><span></span></div>
              <div class="sec">
                <div class="line"><span>{{ context.fulfillment() === 'Delivery' ? 'Entrega' : 'Retirada' }} · {{ shortName(c.unit.name) }}</span>
                  <span class="pill-ok">{{ c.unit.isOpenNow && c.unit.isAcceptingOrders ? 'ABERTA' : 'FECHADA' }}</span></div>
                @if (context.fulfillment() === 'Delivery') { <app-delivery-address [address]="context.deliveryAddress()" /> }
                <a class="btn dark block" routerLink="/carrinho" [class.disabled]="cart.isEmpty()" [attr.aria-disabled]="cart.isEmpty()">Ver carrinho e finalizar</a>
                <span class="small muted ui">Subtotal, cupom e taxa são calculados pela unidade no carrinho.</span>
              </div>
            </aside>
          </div>

          @if (pizza(); as p) {
            <app-pizza-builder [product]="p" [unitId]="c.unit.id" [fulfillment]="context.fulfillment()!" [pricingRule]="c.pizzaPricingRule"
              (added)="addLine($event); pizza.set(null)" (closed)="pizza.set(null)" />
          }
          @if (combo(); as cb) {
            <app-combo-builder [combo]="cb" [products]="allProducts()" (added)="addLine($event); combo.set(null)" (closed)="combo.set(null)" />
          }
        } @else if (error()) {
          <div class="alert error">{{ error() }}</div>
          <a class="btn" routerLink="/">Escolher outra unidade</a>
        }
      </div>
    </div>
  `,
  styles: `
    .menu-page { position: relative; overflow: hidden; }
    .bg-bricks, .bg-oven { position: absolute; top: 0; height: 560px; object-fit: cover; pointer-events: none; }
    .bg-bricks { left: 0; width: 100%; opacity: .38; -webkit-mask-image: linear-gradient(#000, rgba(0,0,0,.5) 50%, transparent 100%); mask-image: linear-gradient(#000, rgba(0,0,0,.5) 50%, transparent 100%); }
    .bg-oven { right: 0; width: 56%; object-position: 50% 45%; opacity: .85;
      -webkit-mask-image: radial-gradient(55% 56% at 66% 40%, #000 25%, rgba(0,0,0,.45) 60%, transparent 100%); mask-image: radial-gradient(55% 56% at 66% 40%, #000 25%, rgba(0,0,0,.45) 60%, transparent 100%); }
    .page { position: relative; gap: 1.25rem; padding-top: 2.5rem; }
    .title { margin: 0; font-size: clamp(2.8rem, 7vw, 5rem); line-height: .92; letter-spacing: -0.045em; font-stretch: 80%; }
    .head-copy { gap: .6rem; }
    .layout { display: flex; flex-wrap: wrap; gap: 2rem; align-items: flex-start; margin-top: .75rem; }
    .items { flex: 999 1 560px; min-width: 0; display: flex; flex-direction: column; gap: 1.25rem; }
    .cat-title { margin: 0; font-size: 2.2rem; }
    .combo-grid { display: flex; flex-wrap: wrap; gap: 1.25rem; }
    .combo { flex: 1 1 320px; min-width: 0; display: flex; gap: 1.25rem; padding: 1.25rem; border-radius: 24px; background: var(--surface); border: 1px solid var(--line); }
    .combo-img { width: 140px; height: 140px; flex: none; border-radius: 18px; object-fit: cover; background: var(--surface-2); }
    .combo-body { flex: 1; min-width: 0; gap: .5rem; }
    .combo-body h3, .combo-body p { margin: 0; }
    .combo .foot { margin-top: auto; }
    .products { display: flex; flex-direction: column; gap: .9rem; }
    .pizza-card { display: flex; flex-wrap: wrap; gap: 1.75rem; padding: 1.75rem; border-radius: 28px; background: var(--surface); border: 1px solid var(--line); }
    .pizza-img { flex: 1 1 220px; max-width: 280px; aspect-ratio: 1 / 1; border-radius: 50%; object-fit: cover; background: var(--surface-2); box-shadow: 0 24px 60px rgba(0,0,0,.45); }
    .pizza-body { flex: 2 1 320px; min-width: 0; gap: .9rem; }
    .pizza-body h3 { margin: 0; font-size: 2rem; }
    .pizza-body p { margin: 0; }
    .from { color: var(--muted); font-size: .9rem; }
    .from span { color: var(--ink); font-size: 1.2rem; }
    .flavors { margin: 0; padding: 0; list-style: none; display: flex; flex-wrap: wrap; gap: .5rem; }
    .flavors li { padding: .45rem .8rem; border-radius: 999px; background: var(--surface-2); font-size: .88rem; }
    .build { align-self: flex-start; min-height: 52px; padding: 0 1.5rem; }
    .simple { display: flex; align-items: center; justify-content: space-between; gap: .75rem; padding: .85rem .85rem .85rem 1.25rem; border-radius: 18px; background: var(--surface); border: 1px solid var(--line); }
    .simple-text { gap: .15rem; min-width: 0; }
    .simple-end { gap: .75rem; flex-wrap: nowrap; }
    .plus { width: 44px; height: 44px; flex: none; border-radius: 50%; border: 1px solid var(--line); background: var(--surface-2); color: var(--ink); font-size: 1.4rem; cursor: pointer; }
    .plus:hover { border-color: var(--brand); }
    .sum { display: none; }
    .order { flex: 1 1 340px; max-width: 420px; position: sticky; top: 6.5rem; }
    .order .eyebrow-paper { font-size: .75rem; letter-spacing: .08em; text-transform: uppercase; color: #5f5750; }
    .order .tight { gap: .15rem; }
    .order .ui { font-family: var(--font-ui); }
    .order a.disabled { pointer-events: none; opacity: .45; }
    @media (max-width: 960px) { .order { position: static; max-width: none; } }
    /* No celular as seções ficam na faixa "Cardápio" do header. */
    @media (max-width: 720px) {
      .tabs { display: none; }
      .items { scroll-margin-top: 15rem; gap: .75rem; }
      .cat-title { font-size: 1.75rem; }
      /* Cartões compactos: foto pequena ao lado do texto. */
      .pizza-card, .combo { flex-wrap: nowrap; align-items: center; gap: .9rem; padding: .9rem; border-radius: 22px; }
      .pizza-img { flex: none; width: 96px; height: 96px; max-width: none; box-shadow: none; border: 1px solid var(--line); }
      .pizza-body { flex: 1 1 auto; gap: .3rem; }
      .pizza-body h3 { font-size: 1.1rem; }
      .pizza-body .between { flex-direction: column; align-items: flex-start; gap: .1rem; }
      .pizza-body > p:not(.sum), .flavors { display: none; }
      .pizza-body .sum { display: block; font-size: .82rem; }
      .from, .from span { font-size: .85rem; }
      .build { min-height: 44px; padding: 0 1rem; font-size: .9rem; margin-top: .2rem; }
      .build svg { display: none; }
      .combo-img { width: 96px; height: 96px; border-radius: 16px; }
      .combo-body { gap: .25rem; }
      .combo-body h3 { font-size: 1.05rem; }
      .combo .foot { margin-top: .25rem; }
    }
  `
})
export class MenuPage implements OnInit {
  private readonly api = inject(StoreApi);
  protected readonly context = inject(StoreContextService);
  protected readonly cart = inject(CartStore);
  private readonly ui = inject(UiService);
  private readonly router = inject(Router);

  protected readonly catalog = signal<UnitCatalog | null>(null);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly sections = inject(MenuSectionsService);
  /** Seção aberta, compartilhada com a faixa "Cardápio" do header mobile. */
  protected readonly tab = this.sections.active;
  protected readonly pizza = signal<CatalogProduct | null>(null);
  protected readonly combo = signal<CatalogCombo | null>(null);
  protected readonly allProducts = computed(() => this.catalog()?.categories.flatMap(c => c.products) ?? []);

  async ngOnInit() {
    const unit = this.context.unit();
    if (!unit) { await this.router.navigateByUrl('/'); return; }
    try {
      const catalog = await firstValueFrom(this.api.catalog(unit.id));
      this.catalog.set(catalog);
      this.context.refreshUnit(catalog.unit);
      this.sections.useCatalog(catalog);
    } catch (e) {
      this.error.set(errorMessage(e));
    } finally {
      this.loading.set(false);
    }
  }

  /** "Unidade Centro" → "Centro": o destaque em itálico do título fica curto. */
  shortName(name: string) { return name.replace(/^unidade\s+/i, ''); }

  comboPhoto(index: number) { return index % 2 === 0 ? 'img/pizza-caixa-refri.jpg' : 'img/duas-pizzas.jpg'; }

  sizesLine(p: CatalogProduct) {
    return p.sizes.map(s => `${s.name} (${s.maxFlavors > 1 ? 'até ' + s.maxFlavors + ' sabores' : '1 sabor'})`).join(' · ');
  }

  /** Resumo curto para o cartão compacto do celular: "Até 3 sabores · P, M e G". */
  sizesSummary(p: CatalogProduct) {
    const max = Math.max(1, ...p.sizes.map(s => s.maxFlavors));
    const initials = p.sizes.map(s => s.name.charAt(0).toUpperCase());
    const list = initials.length > 1 ? initials.slice(0, -1).join(', ') + ' e ' + initials.at(-1) : initials.join('');
    return (max > 1 ? `Até ${max} sabores` : '1 sabor') + (list ? ` · ${list}` : '');
  }

  openCombo(combo: CatalogCombo) {
    if (combo.items.some(i => i.type === 'PizzaSlot')) this.combo.set(combo);
    else this.addLine({ kind: 'Combo', comboId: combo.id, flavorIds: [], addonIds: [], quantity: 1, comboPizzas: [], label: combo.name, detail: '' });
  }

  addSimple(p: CatalogProduct) {
    this.addLine({ kind: 'Product', productId: p.id, flavorIds: [], addonIds: [], quantity: 1, comboPizzas: [], label: p.name, detail: '' });
  }

  addLine(line: Omit<CartLine, 'key'>) {
    const unitId = this.catalog()!.unit.id;
    if (!this.cart.add(unitId, line)) {
      this.ui.error('O carrinho contém itens de outra unidade. Troque de unidade para continuar.');
      return;
    }
    this.ui.success(`${line.label} adicionado ao carrinho.`);
  }
}
