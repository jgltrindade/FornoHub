import { CurrencyPipe, DatePipe } from '@angular/common';
import { Component, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { errorMessage } from '../core/http-errors';
import { UiService } from '../core/ui.service';
import { AdminApi } from './admin.api';
import { Category, ProductListItem, PromotionAdmin, SavePromotion, UnitAdmin } from './admin.models';

function toInput(iso: string) { const d = new Date(iso); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().substring(0, 16); }

/** Promoções e cupons: globais ou restritos a unidades, produtos e categorias. */
@Component({
  selector: 'app-promotions-page',
  imports: [FormsModule, CurrencyPipe, DatePipe],
  template: `
    <div class="row between"><h1>Promoções e cupons</h1><button class="btn primary" (click)="edit(null)">Nova promoção</button></div>
    <p class="small muted">Uma promoção por pedido: cupom informado tem prioridade; sem cupom, aplica-se a automática de maior desconto.</p>
    <div class="table-wrap"><table class="table">
      <thead><tr><th>Nome</th><th>Cupom</th><th>Desconto</th><th>Vigência</th><th>Escopo</th><th>Situação</th><th></th></tr></thead>
      <tbody>
        @for (p of promotions(); track p.id) {
          <tr>
            <td><strong>{{ p.name }}</strong></td>
            <td>{{ p.couponCode ?? 'automática' }}</td>
            <td>{{ p.discountType === 'Percentage' ? p.discountValue + '%' : (p.discountValue | currency: 'BRL') }}
              @if (p.minimumOrderValue) { <span class="small muted">(mín. {{ p.minimumOrderValue | currency: 'BRL' }})</span> }</td>
            <td class="small">{{ p.validFrom | date: 'dd/MM/yy' }} – {{ p.validUntil | date: 'dd/MM/yy' }}</td>
            <td class="small">{{ scope(p) }}</td>
            <td><span class="badge" [class.ok]="p.isActive" [class.danger]="!p.isActive">{{ p.isActive ? 'Ativa' : 'Inativa' }}</span></td>
            <td class="row"><button class="btn sm" (click)="edit(p)">Editar</button>
              <button class="btn sm" [class.danger]="p.isActive" (click)="toggle(p)">{{ p.isActive ? 'Inativar' : 'Ativar' }}</button></td>
          </tr>
        } @empty { <tr><td colspan="7" class="muted">Nenhuma promoção.</td></tr> }
      </tbody>
    </table></div>

    @if (editing()) {
      <div class="modal-backdrop" (click)="editing.set(false)">
        <div class="modal wide stack" (click)="$event.stopPropagation()" role="dialog" aria-modal="true">
          <div class="row between"><h2>{{ currentId ? 'Editar promoção' : 'Nova promoção' }}</h2><button class="btn sm ghost" (click)="editing.set(false)">✕</button></div>
          <div class="grid-2">
            <label class="field">Nome<input [(ngModel)]="form.name"></label>
            <label class="field">Cupom <span class="hint">vazio = promoção automática</span><input [(ngModel)]="form.couponCode"></label>
            <label class="field">Tipo
              <select [(ngModel)]="form.discountType"><option value="Percentage">Percentual</option><option value="FixedAmount">Valor fixo</option></select></label>
            <label class="field">Valor<input type="number" min="0.01" step="0.01" [(ngModel)]="form.discountValue"></label>
            <label class="field">Pedido mínimo (R$)<input type="number" min="0" step="0.01" [(ngModel)]="form.minimumOrderValue"></label>
            <span></span>
            <label class="field">Início<input type="datetime-local" [(ngModel)]="from"></label>
            <label class="field">Fim<input type="datetime-local" [(ngModel)]="until"></label>
          </div>
          <label class="field">Descrição<textarea [(ngModel)]="form.description"></textarea></label>
          <fieldset><legend>Unidades <span class="hint small muted">(nenhuma = todas)</span></legend>
            @for (u of units(); track u.id) { <label class="check"><input type="checkbox" [checked]="form.unitIds.includes(u.id)" (change)="toggleIn(form.unitIds, u.id)"> {{ u.name }}</label> }
          </fieldset>
          <fieldset><legend>Categorias <span class="hint small muted">(opcional)</span></legend>
            @for (c of categories(); track c.id) { <label class="check"><input type="checkbox" [checked]="form.categoryIds.includes(c.id)" (change)="toggleIn(form.categoryIds, c.id)"> {{ c.name }}</label> }
          </fieldset>
          <fieldset><legend>Produtos <span class="hint small muted">(opcional; com categorias/produtos o desconto incide só sobre eles)</span></legend>
            @for (p of products(); track p.id) { <label class="check"><input type="checkbox" [checked]="form.productIds.includes(p.id)" (change)="toggleIn(form.productIds, p.id)"> {{ p.name }}</label> }
          </fieldset>
          <button class="btn primary" (click)="save()">Salvar</button>
        </div>
      </div>
    }
  `,
  styles: `.modal.wide { max-width: 820px; } fieldset label.check { margin-right: 1rem; }`
})
export class PromotionsPage implements OnInit {
  private readonly api = inject(AdminApi);
  private readonly ui = inject(UiService);
  protected readonly promotions = signal<PromotionAdmin[]>([]);
  protected readonly units = signal<UnitAdmin[]>([]);
  protected readonly categories = signal<Category[]>([]);
  protected readonly products = signal<ProductListItem[]>([]);
  protected readonly editing = signal(false);
  protected currentId: string | null = null;
  protected form!: SavePromotion;
  protected from = '';
  protected until = '';

  async ngOnInit() {
    try {
      const [units, categories, products] = await Promise.all([
        firstValueFrom(this.api.units()), firstValueFrom(this.api.categories()), firstValueFrom(this.api.products())
      ]);
      this.units.set(units); this.categories.set(categories); this.products.set(products.items);
    } catch (e) { this.ui.error(errorMessage(e)); }
    await this.reload();
  }

  async reload() {
    try { this.promotions.set((await firstValueFrom(this.api.promotions())).items); }
    catch (e) { this.ui.error(errorMessage(e)); }
  }

  scope(p: PromotionAdmin) {
    const units = p.unitIds.length ? p.unitIds.map(id => this.units().find(u => u.id === id)?.name ?? '?').join(', ') : 'Todas as unidades';
    const items = p.categoryIds.length || p.productIds.length ? ` • ${p.categoryIds.length} categoria(s), ${p.productIds.length} produto(s)` : '';
    return units + items;
  }

  edit(p: PromotionAdmin | null) {
    this.currentId = p?.id ?? null;
    const now = new Date();
    const inMonth = new Date(now.getTime() + 30 * 86400000);
    this.form = p
      ? { name: p.name, description: p.description, couponCode: p.couponCode, discountType: p.discountType, discountValue: p.discountValue,
          minimumOrderValue: p.minimumOrderValue, validFrom: p.validFrom, validUntil: p.validUntil,
          unitIds: [...p.unitIds], productIds: [...p.productIds], categoryIds: [...p.categoryIds] }
      : { name: '', description: '', couponCode: '', discountType: 'Percentage', discountValue: 10, minimumOrderValue: null,
          validFrom: now.toISOString(), validUntil: inMonth.toISOString(), unitIds: [], productIds: [], categoryIds: [] };
    this.from = toInput(this.form.validFrom);
    this.until = toInput(this.form.validUntil);
    this.editing.set(true);
  }

  toggleIn(list: string[], id: string) {
    const i = list.indexOf(id);
    if (i >= 0) list.splice(i, 1); else list.push(id);
  }

  async save() {
    const body: SavePromotion = {
      ...this.form, couponCode: this.form.couponCode?.trim().toUpperCase() || null, description: this.form.description || null,
      minimumOrderValue: this.form.minimumOrderValue || null,
      validFrom: new Date(this.from).toISOString(), validUntil: new Date(this.until).toISOString()
    };
    try {
      await firstValueFrom(this.api.savePromotion(this.currentId, body));
      this.ui.success('Promoção salva.');
      this.editing.set(false);
      await this.reload();
    } catch (e) { this.ui.error(errorMessage(e)); }
  }

  async toggle(p: PromotionAdmin) {
    if (p.isActive && !(await this.ui.confirm(`Inativar a promoção "${p.name}"?`, { confirmLabel: 'Inativar', danger: true }))) return;
    try { await firstValueFrom(this.api.setPromotionActive(p.id, !p.isActive)); this.ui.success('Situação atualizada.'); await this.reload(); }
    catch (e) { this.ui.error(errorMessage(e)); }
  }
}
