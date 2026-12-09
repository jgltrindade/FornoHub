import { Component, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom, Observable } from 'rxjs';
import { AuthService } from '../core/auth.service';
import { errorMessage } from '../core/http-errors';
import { UiService } from '../core/ui.service';
import { AdminApi } from './admin.api';
import { AddonAdmin, Category, Size, UnitAdmin } from './admin.models';

/** Categorias, tamanhos de pizza e adicionais (com preço por unidade). */
@Component({
  selector: 'app-catalog-basics-page',
  imports: [FormsModule],
  template: `
    <nav class="tabs">
      <button [class.active]="tab() === 'categories'" (click)="tab.set('categories')">Categorias</button>
      <button [class.active]="tab() === 'sizes'" (click)="tab.set('sizes')">Tamanhos</button>
      <button [class.active]="tab() === 'addons'" (click)="tab.set('addons')">Adicionais e bordas</button>
    </nav>

    @if (tab() === 'categories') {
      <div class="table-wrap"><table class="table">
        <thead><tr><th>Nome</th><th>Descrição</th><th>Ordem</th><th>Produtos</th><th>Situação</th><th></th></tr></thead>
        <tbody>
          @for (c of categories(); track c.id) {
            <tr>
              <td><input [(ngModel)]="c.name" [disabled]="!auth.isAdmin()" aria-label="Nome"></td>
              <td><input [(ngModel)]="c.description" [disabled]="!auth.isAdmin()" aria-label="Descrição"></td>
              <td><input type="number" [(ngModel)]="c.displayOrder" [disabled]="!auth.isAdmin()" aria-label="Ordem" style="width:80px"></td>
              <td>{{ c.productCount }}</td>
              <td><span class="badge" [class.ok]="c.isActive" [class.danger]="!c.isActive">{{ c.isActive ? 'Ativa' : 'Inativa' }}</span></td>
              <td class="row">@if (auth.isAdmin()) {
                <button class="btn sm" (click)="saveCategory(c)">Salvar</button>
                <button class="btn sm" [class.danger]="c.isActive" (click)="toggle('categoria', c, api.setCategoryActive(c.id, !c.isActive))">{{ c.isActive ? 'Inativar' : 'Ativar' }}</button>
              }</td>
            </tr>
          }
        </tbody>
      </table></div>
      @if (auth.isAdmin()) {
        <form class="row card" (ngSubmit)="createCategory()">
          <label class="field grow">Nova categoria<input [(ngModel)]="newCategory" name="newCategory" required></label>
          <button class="btn primary" type="submit">Adicionar</button>
        </form>
      }
    }

    @if (tab() === 'sizes') {
      <div class="table-wrap"><table class="table">
        <thead><tr><th>Nome</th><th>Fatias</th><th>Diâmetro (cm)</th><th>Máx. sabores</th><th>Ordem</th><th>Situação</th><th></th></tr></thead>
        <tbody>
          @for (s of sizes(); track $index) {
            <tr>
              <td><input [(ngModel)]="s.name" [disabled]="!auth.isAdmin()" aria-label="Nome"></td>
              <td><input type="number" min="1" [(ngModel)]="s.slices" [disabled]="!auth.isAdmin()" aria-label="Fatias" style="width:70px"></td>
              <td><input type="number" min="10" [(ngModel)]="s.diameterCm" [disabled]="!auth.isAdmin()" aria-label="Diâmetro" style="width:80px"></td>
              <td><input type="number" min="1" max="5" [(ngModel)]="s.maxFlavors" [disabled]="!auth.isAdmin()" aria-label="Máximo de sabores" style="width:70px"></td>
              <td><input type="number" [(ngModel)]="s.displayOrder" [disabled]="!auth.isAdmin()" aria-label="Ordem" style="width:70px"></td>
              <td>@if (s.id) { <span class="badge" [class.ok]="s.isActive" [class.danger]="!s.isActive">{{ s.isActive ? 'Ativo' : 'Inativo' }}</span> }</td>
              <td class="row">@if (auth.isAdmin()) {
                <button class="btn sm" (click)="saveSize(s)">Salvar</button>
                @if (s.id) { <button class="btn sm" [class.danger]="s.isActive" (click)="toggle('tamanho', s, api.setSizeActive(s.id, !s.isActive))">{{ s.isActive ? 'Inativar' : 'Ativar' }}</button> }
              }</td>
            </tr>
          }
        </tbody>
      </table></div>
      @if (auth.isAdmin()) { <button class="btn" (click)="addSize()">Adicionar tamanho</button> }
    }

    @if (tab() === 'addons') {
      @for (a of addons(); track a.id) {
        <section class="card stack">
          <div class="row between">
            <div class="row grow">
              <input [(ngModel)]="a.name" [disabled]="!auth.isAdmin()" aria-label="Nome do adicional" class="grow">
              <span class="badge" [class.ok]="a.isActive" [class.danger]="!a.isActive">{{ a.isActive ? 'Ativo' : 'Inativo' }}</span>
              <label class="check"><input type="checkbox" [(ngModel)]="a.isCrust" [disabled]="!auth.isAdmin()"> É borda</label>
            </div>
            @if (auth.isAdmin()) {
              <div class="row">
                <button class="btn sm" (click)="saveAddon(a)">Salvar</button>
                <button class="btn sm" [class.danger]="a.isActive" (click)="toggle('adicional', a, api.setAddonActive(a.id, !a.isActive))">{{ a.isActive ? 'Inativar' : 'Ativar' }}</button>
              </div>
            }
          </div>
          <div class="table-wrap"><table class="table">
            <thead><tr><th>Unidade</th><th>Preço</th><th>Disponível</th><th></th></tr></thead>
            <tbody>
              @for (u of units(); track u.id) {
                @let row = addonRow(a, u);
                <tr>
                  <td>{{ u.name }} @if (!row.configured) { <span class="small muted">(não oferecido)</span> }</td>
                  <td><input type="number" min="0" step="0.01" [(ngModel)]="row.price" aria-label="Preço"></td>
                  <td><input type="checkbox" [(ngModel)]="row.isAvailable" aria-label="Disponível"></td>
                  <td class="row"><button class="btn sm" (click)="saveAddonUnit(a, u, row)">Salvar</button>
                    @if (row.configured) { <button class="btn sm danger" (click)="removeAddonUnit(a, u)">Remover da unidade</button> }</td>
                </tr>
              }
            </tbody>
          </table></div>
          @if (a.isCrust) { <p class="small muted">Borda: oferecida em todas as pizzas que aceitam borda, uma por pizza.</p> }
        </section>
      }
      @if (auth.isAdmin()) {
        <form class="row card" (ngSubmit)="createAddon()">
          <label class="field grow">Novo adicional ou borda<input [(ngModel)]="newAddon" name="newAddon" required></label>
          <label class="check"><input type="checkbox" [(ngModel)]="newAddonIsCrust" name="newAddonIsCrust"> É borda</label>
          <button class="btn primary" type="submit">Adicionar</button>
        </form>
      }
    }
  `
})
export class CatalogBasicsPage implements OnInit {
  protected readonly auth = inject(AuthService);
  protected readonly api = inject(AdminApi);
  private readonly ui = inject(UiService);
  protected readonly tab = signal<'categories' | 'sizes' | 'addons'>('categories');
  protected readonly categories = signal<Category[]>([]);
  protected readonly sizes = signal<(Size | (Omit<Size, 'id'> & { id: '' }))[]>([]);
  protected readonly addons = signal<AddonAdmin[]>([]);
  protected readonly units = signal<UnitAdmin[]>([]);
  protected newCategory = '';
  protected newAddon = '';
  protected newAddonIsCrust = false;
  private readonly addonRows = new Map<string, { price: number; isAvailable: boolean; configured: boolean }>();

  ngOnInit() { void this.reload(); }

  async reload() {
    try {
      const [categories, sizes, addons, units] = await Promise.all([
        firstValueFrom(this.api.categories()), firstValueFrom(this.api.sizes()), firstValueFrom(this.api.addons()), firstValueFrom(this.api.units())
      ]);
      this.categories.set(categories);
      this.sizes.set(sizes);
      this.addonRows.clear();
      this.addons.set(addons);
      this.units.set(units);
    } catch (e) { this.ui.error(errorMessage(e)); }
  }

  private async run(action: Observable<unknown>, message: string, reload = true) {
    try { await firstValueFrom(action); this.ui.success(message); if (reload) await this.reload(); }
    catch (e) { this.ui.error(errorMessage(e)); }
  }

  async toggle(kind: string, item: { isActive: boolean; name: string }, action: Observable<unknown>) {
    if (item.isActive && !(await this.ui.confirm(`Inativar ${kind} "${item.name}"? Ele deixará de aparecer no cardápio.`, { confirmLabel: 'Inativar', danger: true }))) return;
    await this.run(action, 'Situação atualizada.');
  }

  saveCategory(c: Category) { return this.run(this.api.saveCategory(c.id, { name: c.name, description: c.description, displayOrder: c.displayOrder }), 'Categoria salva.'); }
  async createCategory() {
    if (!this.newCategory.trim()) return;
    await this.run(this.api.saveCategory(null, { name: this.newCategory.trim(), displayOrder: this.categories().length + 1 }), 'Categoria criada.');
    this.newCategory = '';
  }

  addSize() { this.sizes.update(l => [...l, { id: '', name: '', slices: 8, diameterCm: 35, maxFlavors: 2, displayOrder: l.length + 1, isActive: true }]); }
  saveSize(s: Size | (Omit<Size, 'id'> & { id: '' })) {
    const { id, isActive: _a, ...body } = s;
    return this.run(this.api.saveSize(id || null, body), 'Tamanho salvo.');
  }

  addonRow(a: AddonAdmin, u: UnitAdmin) {
    const key = `${a.id}:${u.id}`;
    let row = this.addonRows.get(key);
    if (!row) {
      const existing = a.units.find(x => x.storeUnitId === u.id);
      row = { price: existing?.price ?? 0, isAvailable: existing?.isAvailable ?? true, configured: !!existing };
      this.addonRows.set(key, row);
    }
    return row;
  }

  saveAddon(a: AddonAdmin) { return this.run(this.api.saveAddon(a.id, { name: a.name, description: a.description, isCrust: a.isCrust }), a.isCrust ? 'Borda salva.' : 'Adicional salvo.'); }
  async createAddon() {
    if (!this.newAddon.trim()) return;
    await this.run(this.api.saveAddon(null, { name: this.newAddon.trim(), isCrust: this.newAddonIsCrust }),
      `${this.newAddonIsCrust ? 'Borda criada' : 'Adicional criado'}. Defina os preços por unidade.`);
    this.newAddon = '';
    this.newAddonIsCrust = false;
  }
  saveAddonUnit(a: AddonAdmin, u: UnitAdmin, row: { price: number; isAvailable: boolean }) {
    return this.run(this.api.setAddonUnit(a.id, u.id, { price: row.price, isAvailable: row.isAvailable }), `Preço em ${u.name} salvo.`);
  }
  async removeAddonUnit(a: AddonAdmin, u: UnitAdmin) {
    if (!(await this.ui.confirm(`Remover "${a.name}" da unidade ${u.name}?`, { confirmLabel: 'Remover', danger: true }))) return;
    await this.run(this.api.removeAddonUnit(a.id, u.id), 'Adicional removido da unidade.');
  }
}
