import { CurrencyPipe } from '@angular/common';
import { ChangeDetectorRef, Component, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { AuthService } from '../core/auth.service';
import { errorMessage } from '../core/http-errors';
import { UiService } from '../core/ui.service';
import { AdminApi } from './admin.api';
import { ComboAdmin, ProductListItem, SaveCombo, Size, UnitAdmin } from './admin.models';

interface ComboUnitRow { unit: UnitAdmin; configured: boolean; price: number | null; isAvailable: boolean; }

/** Combos: composição (admin) e disponibilidade/preço local por unidade (admin/gerente). */
@Component({
  selector: 'app-combos-page',
  imports: [FormsModule, CurrencyPipe],
  template: `
    <div class="row between"><h1>Combos</h1>
      @if (auth.isAdmin()) { <button class="btn primary" (click)="edit(null)">Novo combo</button> }</div>
    <div class="table-wrap"><table class="table">
      <thead><tr><th>Combo</th><th>Itens</th><th>Preço base</th><th>Unidades</th><th>Situação</th><th></th></tr></thead>
      <tbody>
        @for (c of combos(); track c.id) {
          <tr>
            <td><strong>{{ c.name }}</strong></td>
            <td class="small">@for (i of c.items; track i.id) { {{ i.quantity }}× {{ i.productName }} {{ i.pizzaSizeName ?? '' }}<br> }</td>
            <td>{{ c.price | currency: 'BRL' }}</td>
            <td class="small">@for (u of c.units; track u.storeUnitId) { {{ u.storeUnitName }}: {{ (u.price ?? c.price) | currency: 'BRL' }} {{ u.isAvailable ? '' : '(indisp.)' }}<br> }</td>
            <td><span class="badge" [class.ok]="c.isActive" [class.danger]="!c.isActive">{{ c.isActive ? 'Ativo' : 'Inativo' }}</span></td>
            <td class="row"><button class="btn sm" (click)="edit(c)">Gerenciar</button>
              @if (auth.isAdmin()) { <button class="btn sm" [class.danger]="c.isActive" (click)="toggle(c)">{{ c.isActive ? 'Inativar' : 'Ativar' }}</button> }</td>
          </tr>
        } @empty { <tr><td colspan="6" class="muted">Nenhum combo.</td></tr> }
      </tbody>
    </table></div>

    @if (editing()) {
      <div class="modal-backdrop" (click)="close()">
        <div class="modal wide stack" (click)="$event.stopPropagation()" role="dialog" aria-modal="true">
          <div class="row between"><h2>{{ current()?.name ?? 'Novo combo' }}</h2><button class="btn sm ghost" (click)="close()">✕</button></div>
          <fieldset [disabled]="!auth.isAdmin()" class="stack">
            <div class="grid-2">
              <label class="field">Nome<input [(ngModel)]="form.name"></label>
              <label class="field">Preço base (R$)<input type="number" min="0.01" step="0.01" [(ngModel)]="form.price"></label>
              <label class="field">Válido de<input type="date" [(ngModel)]="validFrom"></label>
              <label class="field">Válido até<input type="date" [(ngModel)]="validUntil"></label>
            </div>
            <label class="field">Descrição<textarea [(ngModel)]="form.description"></textarea></label>
            <h3>Itens</h3>
            @for (i of form.items; track $index) {
              <div class="row">
                <input type="number" min="1" max="10" [(ngModel)]="i.quantity" style="width:70px" aria-label="Quantidade">
                <select [(ngModel)]="i.productId" (ngModelChange)="onProduct(i)" aria-label="Produto" class="grow">
                  @for (p of products(); track p.id) { <option [value]="p.id">{{ p.name }}</option> }
                </select>
                @if (i.type === 'PizzaSlot') {
                  <select [(ngModel)]="i.pizzaSizeId" aria-label="Tamanho">
                    @for (s of sizes(); track s.id) { <option [value]="s.id">{{ s.name }}</option> }
                  </select>
                }
                <button class="btn sm danger" (click)="form.items.splice($index, 1)">Remover</button>
              </div>
            }
            @if (auth.isAdmin()) {
              <div class="row">
                <button class="btn sm" (click)="addItem()">Adicionar item</button>
                <button class="btn primary" (click)="save()">Salvar combo</button>
              </div>
            }
          </fieldset>

          @if (current()) {
            <h3>Disponibilidade por unidade</h3>
            <p class="small muted">Preço vazio usa o preço base. O combo só aparece na unidade se todos os itens estiverem disponíveis nela.</p>
            <div class="table-wrap"><table class="table">
              <thead><tr><th>Unidade</th><th>Preço local</th><th>Disponível</th><th></th></tr></thead>
              <tbody>@for (r of unitRows; track r.unit.id) {
                <tr><td>{{ r.unit.name }} @if (!r.configured) { <span class="small muted">(não oferecido)</span> }</td>
                  <td><input type="number" min="0.01" step="0.01" [(ngModel)]="r.price" aria-label="Preço local"></td>
                  <td><input type="checkbox" [(ngModel)]="r.isAvailable" aria-label="Disponível"></td>
                  <td class="row"><button class="btn sm" (click)="saveUnit(r)">Salvar</button>
                    @if (r.configured) { <button class="btn sm danger" (click)="removeUnit(r)">Remover</button> }</td></tr>
              }</tbody>
            </table></div>
          }
        </div>
      </div>
    }
  `,
  styles: `.modal.wide { max-width: 900px; }`
})
export class CombosPage implements OnInit {
  protected readonly auth = inject(AuthService);
  private readonly api = inject(AdminApi);
  private readonly ui = inject(UiService);
  private readonly cdr = inject(ChangeDetectorRef);
  protected readonly combos = signal<ComboAdmin[]>([]);
  protected readonly products = signal<ProductListItem[]>([]);
  protected readonly sizes = signal<Size[]>([]);
  protected readonly units = signal<UnitAdmin[]>([]);
  protected readonly current = signal<ComboAdmin | null>(null);
  protected readonly editing = signal(false);
  protected form: SaveCombo = { name: '', price: 0, items: [] };
  protected validFrom = '';
  protected validUntil = '';
  protected unitRows: ComboUnitRow[] = [];

  async ngOnInit() {
    try {
      const [products, sizes, units] = await Promise.all([
        firstValueFrom(this.api.products({ isActive: true })), firstValueFrom(this.api.sizes()), firstValueFrom(this.api.units())
      ]);
      this.products.set(products.items); this.sizes.set(sizes.filter(s => s.isActive)); this.units.set(units);
    } catch (e) { this.ui.error(errorMessage(e)); }
    await this.reload();
  }

  async reload() {
    try { this.combos.set(await firstValueFrom(this.api.combos())); }
    catch (e) { this.ui.error(errorMessage(e)); }
  }

  edit(c: ComboAdmin | null) {
    this.current.set(c);
    this.form = c
      ? { name: c.name, description: c.description, imageUrl: c.imageUrl, price: c.price,
          items: c.items.map(i => ({ type: i.type, productId: i.productId, pizzaSizeId: i.pizzaSizeId, quantity: i.quantity })) }
      : { name: '', description: '', price: 0, items: [] };
    this.validFrom = c?.validFrom?.substring(0, 10) ?? '';
    this.validUntil = c?.validUntil?.substring(0, 10) ?? '';
    this.unitRows = this.units().map(unit => {
      const u = c?.units.find(x => x.storeUnitId === unit.id);
      return { unit, configured: !!u, price: u?.price ?? null, isAvailable: u?.isAvailable ?? true };
    });
    this.editing.set(true);
  }

  close() { this.editing.set(false); void this.reload(); }

  addItem() {
    const p = this.products()[0];
    if (!p) return;
    const item = { type: p.type === 'Pizza' ? 'PizzaSlot' as const : 'Product' as const, productId: p.id, pizzaSizeId: p.type === 'Pizza' ? this.sizes()[0]?.id : null, quantity: 1 };
    this.form.items.push(item);
  }

  onProduct(i: SaveCombo['items'][number]) {
    const p = this.products().find(x => x.id === i.productId);
    i.type = p?.type === 'Pizza' ? 'PizzaSlot' : 'Product';
    i.pizzaSizeId = i.type === 'PizzaSlot' ? (i.pizzaSizeId ?? this.sizes()[0]?.id) : null;
  }

  async save() {
    const body: SaveCombo = {
      ...this.form, description: this.form.description || null, imageUrl: this.form.imageUrl || null,
      validFrom: this.validFrom ? new Date(`${this.validFrom}T00:00:00`).toISOString() : null,
      validUntil: this.validUntil ? new Date(`${this.validUntil}T23:59:59`).toISOString() : null
    };
    try {
      const saved = await firstValueFrom(this.api.saveCombo(this.current()?.id ?? null, body));
      this.ui.success('Combo salvo.');
      this.edit(saved);
    } catch (e) { this.ui.error(errorMessage(e)); }
  }

  async toggle(c: ComboAdmin) {
    if (c.isActive && !(await this.ui.confirm(`Inativar o combo "${c.name}"?`, { confirmLabel: 'Inativar', danger: true }))) return;
    try { await firstValueFrom(this.api.setComboActive(c.id, !c.isActive)); this.ui.success('Situação atualizada.'); await this.reload(); }
    catch (e) { this.ui.error(errorMessage(e)); }
  }

  async saveUnit(r: ComboUnitRow) {
    try {
      await firstValueFrom(this.api.setComboUnit(this.current()!.id, r.unit.id, { price: r.price || null, isAvailable: r.isAvailable }));
      r.configured = true;
      this.ui.success(`Configuração de ${r.unit.name} salva.`);
    } catch (e) { this.ui.error(errorMessage(e)); }
    finally { this.cdr.markForCheck(); }
  }

  async removeUnit(r: ComboUnitRow) {
    if (!(await this.ui.confirm(`Deixar de oferecer o combo em ${r.unit.name}?`, { confirmLabel: 'Remover', danger: true }))) return;
    try { await firstValueFrom(this.api.removeComboUnit(this.current()!.id, r.unit.id)); r.configured = false; this.ui.success('Removido da unidade.'); }
    catch (e) { this.ui.error(errorMessage(e)); }
    finally { this.cdr.markForCheck(); }
  }
}
