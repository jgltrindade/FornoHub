import { CurrencyPipe } from '@angular/common';
import { Component, computed, input, OnInit, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CatalogCombo, CatalogProduct } from '../../core/models';
import { CartLine } from '../cart.store';

interface Slot { comboItemId: string; index: number; sizeName: string; maxFlavors: number; product: CatalogProduct; sizeId: string; }

/** Escolha dos sabores de cada pizza do combo (o preço do combo é fixo por unidade). */
@Component({
  selector: 'app-combo-builder',
  imports: [FormsModule, CurrencyPipe],
  template: `
    @let c = combo();
    <div class="modal-backdrop" (click)="closed.emit()">
      <div class="modal stack" (click)="$event.stopPropagation()" role="dialog" aria-modal="true" [attr.aria-label]="c.name">
        <div class="row between"><h2>{{ c.name }}</h2><button class="btn sm ghost" (click)="closed.emit()" aria-label="Fechar">✕</button></div>
        <p class="muted">{{ c.description }}</p>
        <ul class="small">
          @for (i of c.items; track i.id) { <li>{{ i.quantity }}× {{ i.name }} {{ i.sizeName ?? '' }}</li> }
        </ul>
        @for (slot of slots(); track slot.comboItemId + slot.index) {
          <fieldset>
            <legend>Pizza {{ slot.sizeName }} #{{ slot.index + 1 }} <span class="muted small">até {{ slot.maxFlavors }} sabor(es)</span></legend>
            @for (f of flavorsFor(slot); track f.id) {
              <label class="check"><input type="checkbox" [checked]="selected(slot).includes(f.id)" (change)="toggle(slot, f.id)"
                [disabled]="!selected(slot).includes(f.id) && selected(slot).length >= slot.maxFlavors"> {{ f.name }}</label>
            }
          </fieldset>
        }
        <label class="field">Observações<textarea [(ngModel)]="notes" maxlength="300"></textarea></label>
        <div class="row between">
          <span class="price">{{ c.price | currency: 'BRL' }}</span>
          <button class="btn primary" [disabled]="!complete()" (click)="add()">Adicionar combo</button>
        </div>
      </div>
    </div>
  `
})
export class ComboBuilder implements OnInit {
  readonly combo = input.required<CatalogCombo>();
  readonly products = input.required<CatalogProduct[]>();
  readonly added = output<Omit<CartLine, 'key'>>();
  readonly closed = output<void>();

  protected notes = '';
  protected readonly choices = signal<Record<string, string[]>>({});
  protected readonly slots = signal<Slot[]>([]);
  protected readonly complete = computed(() => this.slots().every(s => (this.choices()[this.key(s)] ?? []).length > 0));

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

  protected toggle(s: Slot, flavorId: string) {
    const k = this.key(s);
    this.choices.update(c => {
      const list = c[k] ?? [];
      return { ...c, [k]: list.includes(flavorId) ? list.filter(x => x !== flavorId) : [...list, flavorId] };
    });
  }

  protected add() {
    const comboPizzas = this.slots().map(s => ({ comboItemId: s.comboItemId, flavorIds: this.selected(s) }));
    const detail = this.slots().map(s => this.selected(s).map(id => s.product.flavors.find(f => f.id === id)?.name).join(' / ')).join(' + ');
    this.added.emit({
      kind: 'Combo', comboId: this.combo().id, flavorIds: [], addonIds: [], quantity: 1,
      notes: this.notes || undefined, comboPizzas, label: this.combo().name, detail
    });
  }
}
