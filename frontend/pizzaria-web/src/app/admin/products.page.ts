import { ChangeDetectorRef, Component, computed, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom, Observable } from 'rxjs';
import { AuthService } from '../core/auth.service';
import { errorMessage } from '../core/http-errors';
import { ProductType } from '../core/models';
import { UiService } from '../core/ui.service';
import { AdminApi } from './admin.api';
import { AddonAdmin, Category, Flavor, ProductDetail, ProductListItem, SaveProduct, Size, UnitAdmin } from './admin.models';

interface UnitRow { unit: UnitAdmin; configured: boolean; price: number | null; isAvailable: boolean; isVisible: boolean; }
interface PriceCell { price: number | null; isAvailable: boolean; }

/** Produtos do catálogo central, disponibilidade/preço por unidade e sabores de pizza com matriz de preços. */
@Component({
  selector: 'app-products-page',
  imports: [FormsModule],
  template: `
    <div class="row between">
      <h1>Produtos e sabores</h1>
      @if (auth.isAdmin()) { <button class="btn primary" (click)="newProduct()">Novo produto</button> }
    </div>
    <div class="row">
      <label class="field">Categoria
        <select [(ngModel)]="categoryFilter" (ngModelChange)="load()">
          <option [ngValue]="null">Todas</option>
          @for (c of categories(); track c.id) { <option [ngValue]="c.id">{{ c.name }}</option> }
        </select>
      </label>
      <label class="field grow">Buscar<input [(ngModel)]="search" (keyup.enter)="load()"></label>
    </div>
    <div class="table-wrap"><table class="table">
      <thead><tr><th>Produto</th><th>Categoria</th><th>Tipo</th><th>Unidades</th><th>Situação</th><th></th></tr></thead>
      <tbody>
        @for (p of products(); track p.id) {
          <tr>
            <td><strong>{{ p.name }}</strong></td><td>{{ p.categoryName }}</td><td>{{ p.type === 'Pizza' ? 'Pizza' : 'Simples' }}</td>
            <td>{{ p.unitCount }}</td>
            <td><span class="badge" [class.ok]="p.isActive" [class.danger]="!p.isActive">{{ p.isActive ? 'Ativo' : 'Inativo' }}</span></td>
            <td class="row"><button class="btn sm" (click)="open(p.id)">Gerenciar</button>
              @if (auth.isAdmin()) { <button class="btn sm" [class.danger]="p.isActive" (click)="toggleProduct(p)">{{ p.isActive ? 'Inativar' : 'Ativar' }}</button> }</td>
          </tr>
        } @empty { <tr><td colspan="6" class="muted">Nenhum produto.</td></tr> }
      </tbody>
    </table></div>

    @if (editing()) {
      <div class="modal-backdrop" (click)="close()">
        <div class="modal wide stack" (click)="$event.stopPropagation()" role="dialog" aria-modal="true">
          <div class="row between"><h2>{{ detail()?.name ?? 'Novo produto' }}</h2><button class="btn sm ghost" (click)="close()">✕</button></div>
          <nav class="tabs">
            <button [class.active]="tab() === 'info'" (click)="tab.set('info')">Dados</button>
            @if (detail(); as d) {
              <button [class.active]="tab() === 'units'" (click)="tab.set('units')">Unidades</button>
              <button [class.active]="tab() === 'addons'" (click)="tab.set('addons')">Adicionais</button>
              @if (d.type === 'Pizza') { <button [class.active]="tab() === 'flavors'" (click)="tab.set('flavors')">Sabores e preços</button> }
            }
          </nav>

          @if (tab() === 'info') {
            <fieldset [disabled]="!auth.isAdmin()" class="stack">
              <div class="grid-2">
                <label class="field">Nome<input [(ngModel)]="form.name" required></label>
                <label class="field">Categoria
                  <select [(ngModel)]="form.categoryId">@for (c of categories(); track c.id) { <option [value]="c.id">{{ c.name }}</option> }</select>
                </label>
                <label class="field">Tipo
                  <select [(ngModel)]="form.type" [disabled]="!!detail()"><option value="Simple">Simples</option><option value="Pizza">Pizza (tamanho + sabores)</option></select>
                </label>
                <label class="field">Ordem<input type="number" [(ngModel)]="form.displayOrder"></label>
              </div>
              <label class="field">Descrição<textarea [(ngModel)]="form.description"></textarea></label>
              <label class="field">URL da imagem<input [(ngModel)]="form.imageUrl" placeholder="https://…"></label>
              @if (form.type === 'Pizza') {
                <label class="check crust-toggle">
                  <input type="checkbox" [checked]="form.offersCrust !== false" (change)="toggleCrust($event)">
                  <span><strong>Oferece escolha de borda</strong>
                    <span class="small muted">O cliente escolhe uma borda por pizza (bordas e preços em Catálogo › Adicionais).
                      @if (form.offersCrust === false) { <strong class="warn">Desligado: esta pizza é vendida só com borda tradicional.</strong> }</span></span>
                </label>
              }
              @if (auth.isAdmin()) { <button class="btn primary" (click)="saveProduct()">Salvar</button> }
            </fieldset>
          }

          @if (tab() === 'units') {
            <p class="small muted">{{ detail()?.type === 'Pizza' ? 'Para pizzas, o preço vem da matriz de sabores. Aqui se define disponibilidade e visibilidade.' : 'Preço e disponibilidade por unidade.' }}</p>
            <div class="table-wrap"><table class="table">
              <thead><tr><th>Unidade</th>@if (detail()?.type !== 'Pizza') { <th>Preço</th> }<th>Disponível</th><th>Visível</th><th></th></tr></thead>
              <tbody>
                @for (r of unitRows; track r.unit.id) {
                  <tr>
                    <td>{{ r.unit.name }} @if (!r.configured) { <span class="small muted">(não vende)</span> }</td>
                    @if (detail()?.type !== 'Pizza') { <td><input type="number" min="0" step="0.01" [(ngModel)]="r.price" aria-label="Preço"></td> }
                    <td><input type="checkbox" [(ngModel)]="r.isAvailable" aria-label="Disponível"></td>
                    <td><input type="checkbox" [(ngModel)]="r.isVisible" aria-label="Visível"></td>
                    <td class="row"><button class="btn sm" (click)="saveUnit(r)">Salvar</button>
                      @if (r.configured) { <button class="btn sm danger" (click)="removeUnit(r)">Remover</button> }</td>
                  </tr>
                }
              </tbody>
            </table></div>
          }

          @if (tab() === 'addons') {
            <fieldset [disabled]="!auth.isAdmin()" class="stack">
              <p class="small muted">Bordas não entram aqui: valem para todas as pizzas que oferecem borda (aba Dados).</p>
              @for (a of addons(); track a.id) {
                @if (!a.isCrust) {
                <label class="check"><input type="checkbox" [checked]="addonIds.has(a.id)" (change)="toggleAddon(a.id)"> {{ a.name }} @if (!a.isActive) { <span class="muted small">(inativo)</span> }</label>
                }
              } @empty { <p class="muted">Nenhum adicional cadastrado.</p> }
              @if (auth.isAdmin()) { <button class="btn primary" (click)="saveAddons()">Salvar adicionais</button> }
            </fieldset>
          }

          @if (tab() === 'flavors') {
            <div class="row">
              <label class="field grow">Sabor
                <select [(ngModel)]="flavorId" (ngModelChange)="selectFlavor($event)">
                  <option [ngValue]="null">— novo sabor —</option>
                  @for (f of flavors(); track f.id) { <option [ngValue]="f.id">{{ f.name }}{{ f.isActive ? '' : ' (inativo)' }}</option> }
                </select>
              </label>
            </div>
            <fieldset [disabled]="!auth.isAdmin()" class="stack">
              <div class="grid-2">
                <label class="field">Nome<input [(ngModel)]="flavorForm.name"></label>
                <label class="field">Ordem<input type="number" [(ngModel)]="flavorForm.displayOrder"></label>
              </div>
              <label class="field">Ingredientes<input [(ngModel)]="flavorForm.ingredients"></label>
              @if (auth.isAdmin()) {
                <div class="row">
                  <button class="btn primary" (click)="saveFlavor()">Salvar sabor</button>
                  @if (currentFlavor(); as f) { <button class="btn" [class.danger]="f.isActive" (click)="toggleFlavor(f)">{{ f.isActive ? 'Inativar' : 'Ativar' }}</button> }
                </div>
              }
            </fieldset>
            @if (flavorId) {
              <h3>Preços por unidade e tamanho</h3>
              <p class="small muted">Deixe o preço vazio ou desmarque para não vender o sabor naquele tamanho/unidade.</p>
              <div class="table-wrap"><table class="table">
                <thead><tr><th>Unidade</th>@for (s of activeSizes(); track s.id) { <th>{{ s.name }}</th> }</tr></thead>
                <tbody>
                  @for (u of units(); track u.id) {
                    <tr><td>{{ u.name }}</td>
                      @for (s of activeSizes(); track s.id) {
                        @let cell = priceCell(u.id, s.id);
                        <td><div class="row nowrap"><input type="number" min="0" step="0.01" [(ngModel)]="cell.price" [attr.aria-label]="u.name + ' ' + s.name" style="width:90px">
                          <input type="checkbox" [(ngModel)]="cell.isAvailable" aria-label="Disponível"></div></td>
                      }
                    </tr>
                  }
                </tbody>
              </table></div>
              <button class="btn primary" (click)="savePrices()">Salvar preços</button>
            }
          }
        </div>
      </div>
    }
  `,
  styles: `.modal.wide { max-width: 1000px; } .nowrap { flex-wrap: nowrap; }
    .crust-toggle { align-items: flex-start; padding: .85rem 1rem; border: 1px solid var(--line); border-radius: 12px; }
    .crust-toggle input { margin-top: .2rem; } .crust-toggle > span { display: flex; flex-direction: column; gap: .2rem; }
    .crust-toggle .warn { color: var(--warn); font-weight: 700; }`
})
export class ProductsPage implements OnInit {
  protected readonly auth = inject(AuthService);
  private readonly api = inject(AdminApi);
  private readonly ui = inject(UiService);
  /** Componente zoneless: campos simples alterados após await precisam sinalizar nova verificação. */
  private readonly cdr = inject(ChangeDetectorRef);

  protected readonly products = signal<ProductListItem[]>([]);
  protected readonly categories = signal<Category[]>([]);
  protected readonly units = signal<UnitAdmin[]>([]);
  protected readonly sizes = signal<Size[]>([]);
  protected readonly addons = signal<AddonAdmin[]>([]);
  protected readonly flavors = signal<Flavor[]>([]);
  protected readonly detail = signal<ProductDetail | null>(null);
  protected readonly editing = signal(false);
  protected readonly tab = signal<'info' | 'units' | 'addons' | 'flavors'>('info');
  protected readonly activeSizes = computed(() => this.sizes().filter(s => s.isActive));
  protected readonly currentFlavor = computed(() => this.flavors().find(f => f.id === this.flavorIdSignal()) ?? null);
  private readonly flavorIdSignal = signal<string | null>(null);

  protected categoryFilter: string | null = null;
  protected search = '';
  protected form: SaveProduct = this.emptyForm();
  protected unitRows: UnitRow[] = [];
  protected addonIds = new Set<string>();
  protected flavorId: string | null = null;
  protected flavorForm = { name: '', ingredients: '', displayOrder: 0 };
  private prices = new Map<string, PriceCell>();

  async ngOnInit() {
    try {
      const [categories, units, sizes, addons] = await Promise.all([
        firstValueFrom(this.api.categories()), firstValueFrom(this.api.units()), firstValueFrom(this.api.sizes()), firstValueFrom(this.api.addons())
      ]);
      this.categories.set(categories); this.units.set(units); this.sizes.set(sizes); this.addons.set(addons);
    } catch (e) { this.ui.error(errorMessage(e)); }
    await this.load();
  }

  async load() {
    try { this.products.set((await firstValueFrom(this.api.products({ categoryId: this.categoryFilter, search: this.search }))).items); }
    catch (e) { this.ui.error(errorMessage(e)); }
  }

  private emptyForm(): SaveProduct {
    return { categoryId: this.categories?.()[0]?.id ?? '', name: '', description: '', imageUrl: '', type: 'Simple' as ProductType, displayOrder: 0, offersCrust: true };
  }

  newProduct() { this.detail.set(null); this.form = this.emptyForm(); this.tab.set('info'); this.editing.set(true); }

  async open(id: string) {
    try {
      this.fill(await firstValueFrom(this.api.product(id)));
      this.tab.set(this.auth.isAdmin() ? 'info' : 'units');
      this.editing.set(true);
    } catch (e) { this.ui.error(errorMessage(e)); }
  }

  close() { this.editing.set(false); void this.load(); }

  private fill(d: ProductDetail) {
    this.detail.set(d);
    this.form = { categoryId: d.categoryId, name: d.name, description: d.description, imageUrl: d.imageUrl, type: d.type, displayOrder: d.displayOrder, offersCrust: d.offersCrust };
    this.unitRows = this.units().map(unit => {
      const u = d.units.find(x => x.storeUnitId === unit.id);
      return { unit, configured: !!u, price: u?.price ?? null, isAvailable: u?.isAvailable ?? true, isVisible: u?.isVisible ?? true };
    });
    this.addonIds = new Set(d.addonIds);
    this.flavors.set([]);
    this.flavorId = null;
    this.flavorIdSignal.set(null);
    this.flavorForm = { name: '', ingredients: '', displayOrder: 0 };
    if (d.type === 'Pizza') void this.loadFlavors();
  }

  private async exec<T>(action: Observable<T>, message: string): Promise<T | null> {
    try { const r = await firstValueFrom(action); this.ui.success(message); return r; }
    catch (e) { this.ui.error(errorMessage(e)); return null; }
    finally { this.cdr.markForCheck(); }
  }

  async saveProduct() {
    const body = { ...this.form, description: this.form.description || null, imageUrl: this.form.imageUrl || null };
    const saved = await this.exec(this.api.saveProduct(this.detail()?.id ?? null, body), 'Produto salvo.');
    if (saved) { this.fill(saved); this.tab.set('units'); }
  }

  /** Deixar de oferecer borda é uma decisão explícita: pede confirmação antes de desmarcar. */
  async toggleCrust(event: Event) {
    const box = event.target as HTMLInputElement;
    if (box.checked) { this.form.offersCrust = true; return; }
    const ok = await this.ui.confirm(
      `"${this.form.name || 'Esta pizza'}" deixará de oferecer escolha de borda em todas as unidades. Os clientes só poderão pedi-la com borda tradicional.`,
      { title: 'Remover opção de borda', confirmLabel: 'Remover borda', danger: true });
    this.form.offersCrust = !ok;
    box.checked = !ok;
    this.cdr.markForCheck();
  }

  async toggleProduct(p: ProductListItem) {
    if (p.isActive && !(await this.ui.confirm(`Inativar "${p.name}" em todas as unidades?`, { confirmLabel: 'Inativar', danger: true }))) return;
    if (await this.exec(this.api.setProductActive(p.id, !p.isActive), 'Situação atualizada.') !== null) await this.load();
  }

  async saveUnit(r: UnitRow) {
    const saved = await this.exec(this.api.setProductUnit(this.detail()!.id, r.unit.id,
      { price: this.detail()!.type === 'Pizza' ? null : r.price, isAvailable: r.isAvailable, isVisible: r.isVisible }), `Configuração de ${r.unit.name} salva.`);
    if (saved) r.configured = true;
  }

  async removeUnit(r: UnitRow) {
    if (!(await this.ui.confirm(`Deixar de vender "${this.detail()!.name}" em ${r.unit.name}?`, { confirmLabel: 'Remover', danger: true }))) return;
    if (await this.exec(this.api.removeProductUnit(this.detail()!.id, r.unit.id), 'Produto removido da unidade.') !== null) r.configured = false;
  }

  toggleAddon(id: string) { if (this.addonIds.has(id)) this.addonIds.delete(id); else this.addonIds.add(id); }
  saveAddons() { return this.exec(this.api.setProductAddons(this.detail()!.id, [...this.addonIds]), 'Adicionais salvos.'); }

  async loadFlavors() {
    try { this.flavors.set(await firstValueFrom(this.api.flavors(this.detail()!.id))); }
    catch (e) { this.ui.error(errorMessage(e)); }
  }

  async selectFlavor(id: string | null) {
    this.flavorIdSignal.set(id);
    this.prices.clear();
    const f = this.flavors().find(x => x.id === id);
    this.flavorForm = { name: f?.name ?? '', ingredients: f?.ingredients ?? '', displayOrder: f?.displayOrder ?? 0 };
    if (!id) return;
    try {
      for (const p of await firstValueFrom(this.api.flavorPrices(id))) {
        this.prices.set(`${p.storeUnitId}:${p.pizzaSizeId}`, { price: p.price, isAvailable: p.isAvailable });
      }
    } catch (e) { this.ui.error(errorMessage(e)); }
    finally { this.cdr.markForCheck(); }
  }

  priceCell(unitId: string, sizeId: string): PriceCell {
    const key = `${unitId}:${sizeId}`;
    let cell = this.prices.get(key);
    if (!cell) { cell = { price: null, isAvailable: false }; this.prices.set(key, cell); }
    return cell;
  }

  async saveFlavor() {
    const body = { productId: this.detail()!.id, name: this.flavorForm.name, ingredients: this.flavorForm.ingredients || null, displayOrder: this.flavorForm.displayOrder };
    const saved = await this.exec(this.api.saveFlavor(this.flavorId, body), 'Sabor salvo.');
    if (saved) { await this.loadFlavors(); this.flavorId = saved.id; await this.selectFlavor(saved.id); }
  }

  async toggleFlavor(f: Flavor) {
    if (f.isActive && !(await this.ui.confirm(`Inativar o sabor "${f.name}"?`, { confirmLabel: 'Inativar', danger: true }))) return;
    if (await this.exec(this.api.setFlavorActive(f.id, !f.isActive), 'Situação atualizada.') !== null) await this.loadFlavors();
  }

  async savePrices() {
    const prices = this.units().flatMap(u => this.activeSizes().map(s => {
      const c = this.priceCell(u.id, s.id);
      const has = c.price !== null && c.price !== undefined && String(c.price) !== '';
      return { storeUnitId: u.id, pizzaSizeId: s.id, price: has ? Number(c.price) : null, isAvailable: has && c.isAvailable };
    }));
    await this.exec(this.api.setFlavorPrices(this.flavorId!, prices), 'Preços salvos.');
  }
}
