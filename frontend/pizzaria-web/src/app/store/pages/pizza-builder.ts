import { CurrencyPipe } from '@angular/common';
import { Component, computed, inject, input, OnInit, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { errorMessage } from '../../core/http-errors';
import { CartItemRequest, CatalogProduct, FulfillmentType } from '../../core/models';
import { StoreApi } from '../store.api';
import { CartLine } from '../cart.store';

/** Personalização de pizza: tamanho, sabores (limite pelo tamanho) e adicionais. Preço vem do backend. */
@Component({
  selector: 'app-pizza-builder',
  imports: [FormsModule, CurrencyPipe],
  template: `
    @let p = product();
    <div class="modal-backdrop" (click)="closed.emit()">
      <div class="modal builder" (click)="$event.stopPropagation()" role="dialog" aria-modal="true" [attr.aria-label]="'Montar ' + p.name">
        <div class="top">
          <div class="stack tight">
            <p class="eyebrow">Montar pizza</p>
            <h2>{{ p.name }}</h2>
          </div>
          <button class="close" (click)="closed.emit()" aria-label="Fechar">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"></path></svg>
          </button>
        </div>

        <div class="preview" aria-hidden="true">
          <div class="pizza" [style.background]="pizzaFill()"></div>
          <div class="preview-text">
            <span class="eyebrow">{{ size()?.name ?? 'Tamanho' }}{{ size()?.diameterCm ? ' · ' + size()!.diameterCm + ' cm' : '' }}</span>
            <strong>{{ flavorSummary() }}</strong>
          </div>
        </div>

        <section class="block">
          <h3 class="label">Tamanho</h3>
          <div class="sizes" role="radiogroup" aria-label="Tamanho">
            @for (s of p.sizes; track s.id) {
              <button type="button" role="radio" class="size" [class.on]="sizeId() === s.id" [attr.aria-checked]="sizeId() === s.id" (click)="setSize(s.id)">
                <strong>{{ s.name }}</strong>
                <span>{{ s.slices }} fatias</span>
                <span>{{ s.maxFlavors > 1 ? 'até ' + s.maxFlavors + ' sabores' : '1 sabor' }}</span>
              </button>
            }
          </div>
        </section>

        @if (size(); as s) {
          <section class="block">
            <div class="row between"><h3 class="label">Sabores</h3><span class="count">{{ flavorIds().length }}/{{ s.maxFlavors }}</span></div>
            <div class="flavors">
              @for (f of availableFlavors(); track f.id) {
                @let on = flavorIds().includes(f.id);
                <button type="button" class="flavor" [class.on]="on" [attr.aria-pressed]="on"
                        [disabled]="!on && flavorIds().length >= s.maxFlavors" (click)="toggleFlavor(f.id)">
                  <span class="swatch" [style.background]="on ? colorFor(f.id) : 'transparent'"></span>
                  <span class="flavor-text"><strong>{{ f.name }}</strong>@if (f.ingredients) { <span class="small">{{ f.ingredients }}</span> }</span>
                  <span class="price small">{{ priceFor(f.id) | currency: 'BRL' }}</span>
                </button>
              }
            </div>
            @if (s.maxFlavors > 1) { <p class="small muted">Regra de preço: {{ pricingRule() }}.</p> }
          </section>
        }

        @if (p.addons.length) {
          <section class="block">
            <h3 class="label">Adicionais</h3>
            <div class="chips">
              @for (a of p.addons; track a.id) {
                @let on = addonIds().includes(a.id);
                <button type="button" class="chip" [class.on]="on" [attr.aria-pressed]="on" (click)="toggleAddon(a.id)">
                  {{ a.name }} <span class="price">+{{ a.price | currency: 'BRL' }}</span>
                </button>
              }
            </div>
          </section>
        }

        <label class="field">Observações<textarea [(ngModel)]="notes" maxlength="300" placeholder="Ex.: sem cebola"></textarea></label>

        @if (error()) { <div class="alert error">{{ error() }}</div> }
        <div class="bar">
          <div class="qty">
            <button type="button" (click)="quantity.set(Math.max(1, quantity() - 1)); refresh()" aria-label="Diminuir quantidade">−</button>
            <strong aria-live="polite">{{ quantity() }}</strong>
            <button type="button" (click)="quantity.set(quantity() + 1); refresh()" aria-label="Aumentar quantidade">+</button>
          </div>
          <button class="btn primary add" [disabled]="!canAdd()" (click)="add()">
            @if (canAdd()) { Adicionar · {{ linePrice() | currency: 'BRL' }} } @else if (flavorIds().length === 0) { Escolha um sabor } @else { Calculando… }
          </button>
        </div>
      </div>
    </div>
  `,
  styles: `
    .builder { display: flex; flex-direction: column; gap: 1.1rem; max-width: 600px; padding: 1.25rem 1.25rem 0; }
    .top { display: flex; justify-content: space-between; align-items: flex-start; gap: 1rem; }
    .top h2 { margin: 0; font-size: 2rem; }
    .tight { gap: .3rem; }
    .close { width: 44px; height: 44px; flex: none; border-radius: 50%; border: 1px solid var(--line); background: transparent; color: var(--ink); cursor: pointer; display: inline-flex; align-items: center; justify-content: center; }
    .preview { display: flex; align-items: center; gap: 1.1rem; padding: 1rem; border-radius: 20px; background: radial-gradient(120% 140% at 0% 100%, rgba(255,91,35,.28), transparent 60%), var(--coal); border: 1px solid var(--line); }
    .pizza { width: 96px; height: 96px; flex: none; border-radius: 50%; border: 8px solid #c98a4b; box-shadow: inset 0 0 0 2px rgba(0,0,0,.25), 0 12px 30px rgba(0,0,0,.45); transition: background .25s; }
    .preview-text { display: flex; flex-direction: column; gap: .3rem; min-width: 0; }
    .preview-text strong { font: 800 1.25rem var(--font-display); letter-spacing: -0.02em; }
    .block { display: flex; flex-direction: column; gap: .65rem; }
    .label { margin: 0; font: 600 .78rem var(--font-mono); letter-spacing: .08em; text-transform: uppercase; color: var(--muted); }
    .count { font: 600 .85rem var(--font-mono); color: var(--brand-dark); }
    .sizes { display: grid; grid-template-columns: repeat(auto-fit, minmax(120px, 1fr)); gap: .5rem; }
    .size { display: flex; flex-direction: column; gap: .15rem; align-items: flex-start; padding: .8rem .9rem; border-radius: 16px; border: 1px solid var(--line); background: var(--surface-2); color: var(--muted); font: 500 .82rem var(--font-ui); cursor: pointer; text-align: left; }
    .size strong { color: var(--ink); font-size: 1rem; }
    .size.on { border-color: var(--brand); background: var(--brand-soft); }
    .flavors { display: flex; flex-direction: column; gap: .45rem; }
    .flavor { display: flex; align-items: center; gap: .8rem; width: 100%; padding: .75rem .9rem; border-radius: 16px; border: 1px solid var(--line); background: var(--surface-2); color: var(--ink); font: inherit; text-align: left; cursor: pointer; }
    .flavor.on { border-color: var(--brand); background: var(--brand-soft); }
    .flavor:disabled { opacity: .45; cursor: not-allowed; }
    .swatch { width: 18px; height: 18px; flex: none; border-radius: 50%; border: 2px solid var(--line); }
    .flavor.on .swatch { border-color: transparent; }
    .flavor-text { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: .1rem; }
    .flavor-text .small { color: var(--muted); }
    .chips { display: flex; flex-wrap: wrap; gap: .5rem; }
    .chip { display: inline-flex; align-items: center; gap: .5rem; min-height: 44px; padding: 0 1rem; border-radius: 999px; border: 1px solid var(--line); background: transparent; color: var(--ink); font: 600 .9rem var(--font-ui); cursor: pointer; }
    .chip .price { color: var(--muted); font-size: .82rem; }
    .chip.on { background: var(--flour); border-color: var(--flour); color: var(--coal); }
    .chip.on .price { color: #5f5750; }
    .bar { position: sticky; bottom: 0; display: flex; gap: .75rem; align-items: center; margin: 0 -1.25rem; padding: .9rem 1.25rem; background: var(--surface); border-top: 1px solid var(--line); }
    .qty { display: flex; align-items: center; gap: .25rem; padding: 4px; border-radius: 999px; border: 1px solid var(--line); }
    .qty button { width: 38px; height: 38px; border-radius: 50%; border: 0; background: var(--surface-2); color: var(--ink); font-size: 1.2rem; cursor: pointer; }
    .qty strong { min-width: 1.6rem; text-align: center; font-family: var(--font-mono); }
    .add { flex: 1; min-height: 52px; }
  `
})
export class PizzaBuilder implements OnInit {
  private readonly api = inject(StoreApi);
  readonly product = input.required<CatalogProduct>();
  readonly unitId = input.required<string>();
  readonly fulfillment = input.required<FulfillmentType>();
  readonly pricingRule = input('');
  readonly added = output<Omit<CartLine, 'key'>>();
  readonly closed = output<void>();

  protected readonly Math = Math;
  protected readonly sizeId = signal<string | null>(null);
  protected readonly flavorIds = signal<string[]>([]);
  protected readonly addonIds = signal<string[]>([]);
  protected readonly quantity = signal(1);
  protected readonly linePrice = signal<number | null>(null);
  protected readonly error = signal<string | null>(null);
  protected notes = '';
  private requestSeq = 0;

  protected readonly size = computed(() => this.product().sizes.find(s => s.id === this.sizeId()) ?? null);
  protected readonly availableFlavors = computed(() =>
    this.product().flavors.filter(f => f.prices.some(p => p.sizeId === this.sizeId())));
  protected readonly canAdd = computed(() => !!this.size() && this.flavorIds().length > 0 && this.linePrice() !== null);

  /** Pré-visualização: a pizza é dividida em fatias coloridas, uma cor por sabor escolhido. */
  private static readonly COLORS = ['#d9381e', '#e8b04a', '#7cc38a', '#c98a4b'];
  protected colorFor(flavorId: string) {
    const i = this.flavorIds().indexOf(flavorId);
    return PizzaBuilder.COLORS[Math.max(0, i) % PizzaBuilder.COLORS.length];
  }
  protected readonly pizzaFill = computed(() => {
    const n = this.flavorIds().length;
    if (n === 0) return 'repeating-conic-gradient(#3a2a20 0 10deg, #2c2019 10deg 20deg)';
    const step = 360 / n;
    return 'conic-gradient(' + this.flavorIds().map((_, i) =>
      `${PizzaBuilder.COLORS[i % PizzaBuilder.COLORS.length]} ${i * step}deg ${(i + 1) * step}deg`).join(', ') + ')';
  });
  protected readonly flavorSummary = computed(() => {
    const names = this.flavorIds().map(id => this.product().flavors.find(f => f.id === id)?.name).filter(Boolean);
    return names.length ? names.join(' / ') : 'Escolha os sabores';
  });

  ngOnInit() {
    const sizes = this.product().sizes;
    if (sizes.length) this.setSize(sizes[Math.min(1, sizes.length - 1)].id);
  }

  setSize(id: string) {
    this.sizeId.set(id);
    const max = this.size()?.maxFlavors ?? 1;
    const valid = new Set(this.availableFlavors().map(f => f.id));
    this.flavorIds.update(list => list.filter(f => valid.has(f)).slice(0, max));
    void this.refresh();
  }

  toggleFlavor(id: string) {
    this.flavorIds.update(list => list.includes(id) ? list.filter(x => x !== id) : [...list, id]);
    void this.refresh();
  }

  toggleAddon(id: string) {
    this.addonIds.update(list => list.includes(id) ? list.filter(x => x !== id) : [...list, id]);
    void this.refresh();
  }

  priceFor(flavorId: string): number | null {
    return this.product().flavors.find(f => f.id === flavorId)?.prices.find(p => p.sizeId === this.sizeId())?.price ?? null;
  }

  private item(): CartItemRequest {
    return {
      kind: 'Pizza', productId: this.product().id, pizzaSizeId: this.sizeId()!, flavorIds: this.flavorIds(),
      addonIds: this.addonIds(), quantity: this.quantity(), notes: this.notes || undefined, comboPizzas: []
    };
  }

  /** Cotação do item no backend: o Angular não calcula preço definitivo. */
  async refresh() {
    this.linePrice.set(null);
    this.error.set(null);
    if (!this.sizeId() || this.flavorIds().length === 0) return;
    const seq = ++this.requestSeq;
    try {
      const quote = await firstValueFrom(this.api.quote({ storeUnitId: this.unitId(), fulfillmentType: 'Pickup', items: [this.item()] }));
      if (seq === this.requestSeq) this.linePrice.set(quote.lines[0]?.lineTotal ?? null);
    } catch (e) {
      if (seq === this.requestSeq) this.error.set(errorMessage(e));
    }
  }

  add() {
    const p = this.product();
    const flavorNames = this.flavorIds().map(id => p.flavors.find(f => f.id === id)?.name).join(' / ');
    const addonNames = this.addonIds().map(id => p.addons.find(a => a.id === id)?.name);
    this.added.emit({
      ...this.item(),
      label: `${p.name} ${this.size()!.name}`,
      detail: [flavorNames, ...addonNames.map(a => `+ ${a}`)].join(' • ')
    });
  }
}
