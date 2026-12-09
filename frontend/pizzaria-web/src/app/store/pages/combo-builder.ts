import { CurrencyPipe } from '@angular/common';
import { Component, computed, input, OnInit, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CatalogCombo, CatalogComboItem, CatalogProduct } from '../../core/models';
import { CartLine } from '../cart.store';
import { BUILDER_STYLES } from './builder.styles';
import { crustColor } from './crust';

interface Slot { comboItemId: string; index: number; sizeName: string; maxFlavors: number; product: CatalogProduct; sizeId: string; }

/** Mesmas cores de fatia do montar pizza: uma por sabor escolhido. */
const COLORS = ['#d9381e', '#e8b04a', '#7cc38a', '#c98a4b'];

/** Escolha dos sabores de cada pizza do combo (o preço do combo é fixo por unidade), no mesmo formato do montar pizza. */
@Component({
  selector: 'app-combo-builder',
  imports: [FormsModule, CurrencyPipe],
  template: `
    @let c = combo();
    <div class="modal-backdrop" (click)="closed.emit()">
      <div class="modal builder" (click)="$event.stopPropagation()" role="dialog" aria-modal="true" [attr.aria-label]="'Montar ' + c.name">
        <div class="top">
          <div class="stack tight">
            <p class="eyebrow">Montar combo</p>
            <h2>{{ c.name }}</h2>
          </div>
          <button class="close" (click)="closed.emit()" aria-label="Fechar">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"></path></svg>
          </button>
        </div>

        <div class="preview" aria-hidden="true">
          <div class="pizzas">
            @for (slot of slots(); track key(slot)) {
              <div class="pizza" [class.small]="slots().length > 1" [style.background]="fillFor(slot)" [style.border-color]="crustColorFor(slot)"></div>
            }
          </div>
          <div class="preview-text">
            <span class="eyebrow">{{ c.description }}</span>
            <strong>{{ summary() }}</strong>
          </div>
        </div>

        <section class="block">
          <h3 class="label">No combo</h3>
          <div class="chips">
            @for (i of c.items; track i.id) { <span class="chip static">{{ i.quantity }}× {{ itemName(i) }}</span> }
          </div>
        </section>

        @for (slot of slots(); track key(slot)) {
          <section class="block">
            <div class="row between">
              <h3 class="label">{{ slotTitle(slot) }} · sabores</h3>
              <span class="count">{{ selected(slot).length }}/{{ slot.maxFlavors }}</span>
            </div>
            <div class="flavors">
              @for (f of flavorsFor(slot); track f.id) {
                @let on = selected(slot).includes(f.id);
                <button type="button" class="flavor" [class.on]="on" [attr.aria-pressed]="on"
                        [disabled]="!on && selected(slot).length >= slot.maxFlavors" (click)="toggle(slot, f.id)">
                  <span class="swatch" [style.background]="on ? colorFor(slot, f.id) : 'transparent'"></span>
                  <span class="flavor-text"><strong>{{ f.name }}</strong>@if (f.ingredients) { <span class="small">{{ f.ingredients }}</span> }</span>
                </button>
              }
            </div>
            @if (slot.product.crusts.length) {
              <h3 class="label sub">{{ slotTitle(slot) }} · borda</h3>
              <div class="chips" role="radiogroup" [attr.aria-label]="'Borda da ' + slotTitle(slot)">
                <button type="button" role="radio" class="chip" [class.on]="!crustOf(slot)" [attr.aria-checked]="!crustOf(slot)" (click)="setCrust(slot, null)">
                  Tradicional <span class="price">sem recheio</span>
                </button>
                @for (b of slot.product.crusts; track b.id) {
                  @let on = crustOf(slot)?.id === b.id;
                  <button type="button" role="radio" class="chip" [class.on]="on" [attr.aria-checked]="on" (click)="setCrust(slot, b.id)">
                    {{ b.name }} <span class="price">+{{ b.price | currency: 'BRL' }}</span>
                  </button>
                }
              </div>
            }
          </section>
        }

        <label class="field">Observações<textarea [(ngModel)]="notes" maxlength="300" placeholder="Ex.: refrigerante sem gelo"></textarea></label>

        <div class="bar">
          <div class="qty">
            <button type="button" (click)="quantity.set(Math.max(1, quantity() - 1))" aria-label="Diminuir quantidade">−</button>
            <strong aria-live="polite">{{ quantity() }}</strong>
            <button type="button" (click)="quantity.set(quantity() + 1)" aria-label="Aumentar quantidade">+</button>
          </div>
          <button class="btn primary add" [disabled]="!complete()" (click)="add()">
            @if (complete()) { Adicionar · {{ (c.price + crustsTotal()) * quantity() | currency: 'BRL' }} } @else { Escolha os sabores }
          </button>
        </div>
      </div>
    </div>
  `,
  styles: [BUILDER_STYLES, `
    .pizzas { display: flex; flex: none; }
    .pizza.small { width: 72px; height: 72px; border-width: 6px; }
    .pizza.small + .pizza.small { margin-left: -14px; }
    .chip.static { cursor: default; }
    .label.sub { margin-top: .4rem; }
  `]
})
export class ComboBuilder implements OnInit {
  readonly combo = input.required<CatalogCombo>();
  readonly products = input.required<CatalogProduct[]>();
  readonly added = output<Omit<CartLine, 'key'>>();
  readonly closed = output<void>();

  protected readonly Math = Math;
  protected notes = '';
  protected readonly quantity = signal(1);
  protected readonly choices = signal<Record<string, string[]>>({});
  /** Borda de cada pizza do combo (uma só); ausente = tradicional. */
  protected readonly crusts = signal<Record<string, string | null>>({});
  protected readonly crustsTotal = computed(() => this.slots().reduce((sum, s) => sum + (this.crustOf(s)?.price ?? 0), 0));
  protected readonly slots = signal<Slot[]>([]);
  protected readonly complete = computed(() => this.slots().every(s => (this.choices()[this.key(s)] ?? []).length > 0));
  protected readonly summary = computed(() => {
    const parts = this.slots().map(s => this.names(s)).filter(Boolean);
    return parts.length ? parts.join(' + ') : 'Escolha os sabores';
  });

  ngOnInit() {
    const slots: Slot[] = [];
    for (const item of this.combo().items.filter(i => i.type === 'PizzaSlot')) {
      const product = this.products().find(p => p.id === item.productId)!;
      for (let index = 0; index < item.quantity; index++) {
        slots.push({ comboItemId: item.id, index, sizeName: item.sizeName ?? '', maxFlavors: item.maxFlavors ?? 1, product, sizeId: item.pizzaSizeId! });
      }
    }
    this.slots.set(slots);
  }

  protected key(s: Slot) { return `${s.comboItemId}:${s.index}`; }
  protected selected(s: Slot) { return this.choices()[this.key(s)] ?? []; }
  protected flavorsFor(s: Slot) { return s.product.flavors.filter(f => f.prices.some(p => p.sizeId === s.sizeId)); }
  protected names(s: Slot) { return this.selected(s).map(id => s.product.flavors.find(f => f.id === id)?.name).join(' / '); }

  /** "Pizza Grande" ou, com mais de uma, "Pizza Grande 1". */
  protected slotTitle(s: Slot) {
    return `Pizza ${s.sizeName}`.trim() + (this.slots().length > 1 ? ` ${this.slots().indexOf(s) + 1}` : '');
  }

  /** Evita "Pizza Salgada Grande Grande" quando o nome do item já traz o tamanho. */
  protected itemName(i: CatalogComboItem) {
    return i.sizeName && !i.name.toLowerCase().endsWith(i.sizeName.toLowerCase()) ? `${i.name} ${i.sizeName}` : i.name;
  }

  protected crustOf(s: Slot) {
    const id = this.crusts()[this.key(s)];
    return id ? s.product.crusts.find(c => c.id === id) ?? null : null;
  }
  protected crustColorFor(s: Slot) { return crustColor(this.crustOf(s)?.name); }
  protected setCrust(s: Slot, id: string | null) { this.crusts.update(c => ({ ...c, [this.key(s)]: id })); }

  protected colorFor(s: Slot, flavorId: string) {
    return COLORS[Math.max(0, this.selected(s).indexOf(flavorId)) % COLORS.length];
  }

  protected fillFor(s: Slot) {
    const ids = this.selected(s);
    if (ids.length === 0) return 'repeating-conic-gradient(#3a2a20 0 10deg, #2c2019 10deg 20deg)';
    const step = 360 / ids.length;
    return 'conic-gradient(' + ids.map((_, i) => `${COLORS[i % COLORS.length]} ${i * step}deg ${(i + 1) * step}deg`).join(', ') + ')';
  }

  protected toggle(s: Slot, flavorId: string) {
    const k = this.key(s);
    this.choices.update(c => {
      const list = c[k] ?? [];
      return { ...c, [k]: list.includes(flavorId) ? list.filter(x => x !== flavorId) : [...list, flavorId] };
    });
  }

  protected add() {
    const comboPizzas = this.slots().map(s => ({ comboItemId: s.comboItemId, flavorIds: this.selected(s), crustId: this.crustOf(s)?.id ?? null }));
    this.added.emit({
      kind: 'Combo', comboId: this.combo().id, flavorIds: [], addonIds: [], quantity: this.quantity(),
      notes: this.notes || undefined, comboPizzas, label: this.combo().name, detail: this.slots().map(s => [this.names(s), this.crustOf(s)?.name].filter(Boolean).join(' • ')).join(' + ')
    });
  }
}
