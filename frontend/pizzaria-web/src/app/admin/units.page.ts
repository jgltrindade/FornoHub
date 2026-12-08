import { ChangeDetectorRef, Component, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { AuthService } from '../core/auth.service';
import { errorMessage } from '../core/http-errors';
import { DAY_LABEL, DAYS, emptyAddress } from '../core/models';
import { UiService } from '../core/ui.service';
import { addressLine } from '../core/util';
import { AddressForm } from '../shared/address-form';
import { AdminApi } from './admin.api';
import { DeliveryArea, HoursRow, SaveUnit, UnitAdmin, UnitSettings } from './admin.models';

/** Unidades: identidade (admin), configurações operacionais, horários e áreas de entrega (admin/gerente). */
@Component({
  selector: 'app-units-page',
  imports: [FormsModule, AddressForm],
  template: `
    <div class="row between"><h1>Unidades</h1>
      @if (auth.isAdmin()) { <button class="btn primary" (click)="newUnit()">Nova unidade</button> }</div>

    <div class="table-wrap"><table class="table">
      <thead><tr><th>Unidade</th><th>Endereço</th><th>Situação</th><th></th></tr></thead>
      <tbody>
        @for (u of units(); track u.id) {
          <tr [class.muted]="!u.isActive">
            <td><strong>{{ u.name }}</strong> <span class="small muted">({{ u.code }})</span></td>
            <td class="small">{{ line(u.address) }}</td>
            <td>
              <span class="badge" [class.ok]="u.isActive" [class.danger]="!u.isActive">{{ u.isActive ? 'Ativa' : 'Inativa' }}</span>
              <span class="badge" [class.ok]="u.isOpenNow">{{ u.isOpenNow ? 'Aberta' : 'Fechada' }}</span>
              @if (!u.isAcceptingOrders) { <span class="badge danger">Pausada</span> }
            </td>
            <td class="right">
              <button class="btn sm" (click)="open(u)">Gerenciar</button>
              @if (auth.isAdmin()) {
                <button class="btn sm" [class.danger]="u.isActive" (click)="toggleActive(u)">{{ u.isActive ? 'Inativar' : 'Ativar' }}</button>
              }
            </td>
          </tr>
        }
      </tbody>
    </table></div>

    @if (editing()) {
      <div class="modal-backdrop" (click)="close()">
        <div class="modal wide stack" (click)="$event.stopPropagation()" role="dialog" aria-modal="true">
          <div class="row between"><h2>{{ current()?.name ?? 'Nova unidade' }}</h2><button class="btn sm ghost" (click)="close()">✕</button></div>
          <nav class="tabs">
            <button [class.active]="tab() === 'info'" (click)="tab.set('info')">Dados</button>
            @if (current()) {
              <button [class.active]="tab() === 'settings'" (click)="tab.set('settings')">Operação</button>
              <button [class.active]="tab() === 'hours'" (click)="tab.set('hours')">Horários</button>
              <button [class.active]="tab() === 'areas'" (click)="tab.set('areas')">Áreas de entrega</button>
            }
          </nav>

          @if (tab() === 'info') {
            <fieldset [disabled]="!auth.isAdmin()" class="stack">
              <div class="grid-2">
                <label class="field">Nome<input [(ngModel)]="info.name" required></label>
                <label class="field">Código<input [(ngModel)]="info.code" required pattern="[A-Za-z0-9_-]+"></label>
                <label class="field">Telefone<input [(ngModel)]="info.phone" required></label>
                <label class="field">Fuso horário<input [(ngModel)]="info.timeZoneId"></label>
              </div>
              <app-address-form [address]="info.address" />
              @if (auth.isAdmin()) { <button class="btn primary" (click)="saveInfo()">Salvar dados</button> }
            </fieldset>
          }

          @if (tab() === 'settings') {
            <div class="stack">
              <label class="check"><input type="checkbox" [(ngModel)]="settings.isAcceptingOrders"> Aceitando pedidos agora</label>
              <div class="row">
                <label class="check"><input type="checkbox" [(ngModel)]="settings.offersDelivery"> Oferece entrega</label>
                <label class="check"><input type="checkbox" [(ngModel)]="settings.offersPickup"> Oferece retirada</label>
              </div>
              <div class="grid-2">
                <label class="field">Taxa de entrega padrão (R$)<input type="number" min="0" step="0.01" [(ngModel)]="settings.deliveryFee"></label>
                <label class="field">Pedido mínimo para entrega (R$)<input type="number" min="0" step="0.01" [(ngModel)]="settings.minimumOrderValue"></label>
                <label class="field">Tempo de preparo (min)<input type="number" min="1" [(ngModel)]="settings.estimatedPrepMinutes"></label>
                <label class="field">Tempo de entrega (min)<input type="number" min="0" [(ngModel)]="settings.estimatedDeliveryMinutes"></label>
              </div>
              <fieldset><legend>Formas de pagamento</legend>
                <label class="check"><input type="checkbox" [(ngModel)]="settings.acceptsOnlinePayment"> Online</label>
                <label class="check"><input type="checkbox" [(ngModel)]="settings.acceptsCashOnSite"> Dinheiro na entrega/retirada</label>
                <label class="check"><input type="checkbox" [(ngModel)]="settings.acceptsCardOnSite"> Cartão na entrega/retirada</label>
              </fieldset>
              <button class="btn primary" (click)="saveSettings()">Salvar configurações</button>
            </div>
          }

          @if (tab() === 'hours') {
            <div class="stack">
              <p class="small muted">Horários no fuso da unidade. Fechamento menor que a abertura cruza a meia-noite; abertura igual ao fechamento = 24 horas.</p>
              @for (h of hours; track h.dayOfWeek) {
                <div class="row hours">
                  <strong>{{ dayLabel[h.dayOfWeek] }}</strong>
                  <label class="check"><input type="checkbox" [(ngModel)]="h.isClosed"> Fechado</label>
                  <input type="time" [(ngModel)]="h.openTime" [disabled]="h.isClosed" aria-label="Abertura">
                  <input type="time" [(ngModel)]="h.closeTime" [disabled]="h.isClosed" aria-label="Fechamento">
                </div>
              }
              <button class="btn primary" (click)="saveHours()">Salvar horários</button>
            </div>
          }

          @if (tab() === 'areas') {
            <div class="stack">
              <p class="small muted">A área atende por faixa de CEP e/ou bairro. Taxa e mínimo vazios usam o padrão da unidade.</p>
              <div class="table-wrap"><table class="table">
                <thead><tr><th>Nome</th><th>Bairro</th><th>CEP inicial</th><th>CEP final</th><th>Taxa</th><th>Mínimo</th><th>Ativa</th><th></th></tr></thead>
                <tbody>
                  @for (a of areas; track $index) {
                    <tr>
                      <td><input [(ngModel)]="a.name" aria-label="Nome"></td>
                      <td><input [(ngModel)]="a.neighborhood" aria-label="Bairro"></td>
                      <td><input [(ngModel)]="a.zipCodeStart" aria-label="CEP inicial" size="9"></td>
                      <td><input [(ngModel)]="a.zipCodeEnd" aria-label="CEP final" size="9"></td>
                      <td><input type="number" step="0.01" min="0" [(ngModel)]="a.fee" aria-label="Taxa"></td>
                      <td><input type="number" step="0.01" min="0" [(ngModel)]="a.minimumOrderValue" aria-label="Mínimo"></td>
                      <td><input type="checkbox" [(ngModel)]="a.isActive" aria-label="Ativa"></td>
                      <td class="row"><button class="btn sm" (click)="saveArea(a)">Salvar</button>
                        <button class="btn sm danger" (click)="deleteArea(a, $index)">Excluir</button></td>
                    </tr>
                  }
                </tbody>
              </table></div>
              <button class="btn" (click)="areas.push({ name: '', isActive: true })">Adicionar área</button>
            </div>
          }
        </div>
      </div>
    }
  `,
  styles: `.modal.wide { max-width: 980px; } .hours > strong { width: 80px; } .hours input[type=time] { width: auto; } td input { min-width: 80px; }`
})
export class UnitsPage implements OnInit {
  protected readonly auth = inject(AuthService);
  private readonly api = inject(AdminApi);
  private readonly ui = inject(UiService);
  private readonly cdr = inject(ChangeDetectorRef);
  protected readonly line = addressLine;
  protected readonly dayLabel = DAY_LABEL;
  protected readonly units = signal<UnitAdmin[]>([]);
  protected readonly current = signal<UnitAdmin | null>(null);
  protected readonly editing = signal(false);
  protected readonly tab = signal<'info' | 'settings' | 'hours' | 'areas'>('info');
  protected info: SaveUnit = { name: '', code: '', phone: '', address: emptyAddress(), timeZoneId: 'America/Sao_Paulo' };
  protected settings!: UnitSettings;
  protected hours: HoursRow[] = [];
  protected areas: DeliveryArea[] = [];

  ngOnInit() { void this.reload(); }

  async reload() {
    try { this.units.set(await firstValueFrom(this.api.units())); }
    catch (e) { this.ui.error(errorMessage(e)); }
  }

  newUnit() {
    this.current.set(null);
    this.info = { name: '', code: '', phone: '', address: emptyAddress(), timeZoneId: 'America/Sao_Paulo' };
    this.tab.set('info');
    this.editing.set(true);
  }

  open(u: UnitAdmin) {
    this.fill(u);
    this.tab.set(this.auth.isAdmin() ? 'info' : 'settings');
    this.editing.set(true);
  }

  close() { this.editing.set(false); void this.reload(); }

  private fill(u: UnitAdmin) {
    this.current.set(u);
    this.info = { name: u.name, code: u.code, phone: u.phone, address: { ...u.address }, timeZoneId: u.timeZoneId };
    const { isAcceptingOrders, offersDelivery, offersPickup, deliveryFee, minimumOrderValue, estimatedPrepMinutes, estimatedDeliveryMinutes,
      acceptsOnlinePayment, acceptsCashOnSite, acceptsCardOnSite } = u;
    this.settings = { isAcceptingOrders, offersDelivery, offersPickup, deliveryFee, minimumOrderValue, estimatedPrepMinutes, estimatedDeliveryMinutes,
      acceptsOnlinePayment, acceptsCashOnSite, acceptsCardOnSite };
    this.hours = DAYS.map(d => {
      const h = u.hours.find(x => x.dayOfWeek === d);
      return h ? { ...h } : { dayOfWeek: d, openTime: '18:00', closeTime: '23:00', isClosed: true };
    });
    this.areas = u.deliveryAreas.map(a => ({ ...a }));
  }

  private async save(action: () => Promise<UnitAdmin>, message: string) {
    try { this.fill(await action()); this.ui.success(message); }
    catch (e) { this.ui.error(errorMessage(e)); }
  }

  saveInfo() {
    const id = this.current()?.id;
    return this.save(() => firstValueFrom(id ? this.api.updateUnit(id, this.info) : this.api.createUnit(this.info)), 'Unidade salva.');
  }
  saveSettings() { return this.save(() => firstValueFrom(this.api.unitSettings(this.current()!.id, this.settings)), 'Configurações salvas.'); }
  saveHours() { return this.save(() => firstValueFrom(this.api.unitHours(this.current()!.id, this.hours)), 'Horários salvos.'); }

  async saveArea(a: DeliveryArea) {
    const unitId = this.current()!.id;
    const body = { ...a, neighborhood: a.neighborhood || null, zipCodeStart: a.zipCodeStart || null, zipCodeEnd: a.zipCodeEnd || null,
      fee: a.fee ?? null, minimumOrderValue: a.minimumOrderValue ?? null };
    try {
      const saved = await firstValueFrom(a.id ? this.api.updateArea(unitId, a.id, body) : this.api.createArea(unitId, body));
      Object.assign(a, saved);
      this.ui.success('Área salva.');
    } catch (e) { this.ui.error(errorMessage(e)); }
    finally { this.cdr.markForCheck(); }
  }

  async deleteArea(a: DeliveryArea, index: number) {
    if (!(await this.ui.confirm(`Excluir a área "${a.name || 'sem nome'}"?`, { confirmLabel: 'Excluir', danger: true }))) return;
    try {
      if (a.id) await firstValueFrom(this.api.deleteArea(this.current()!.id, a.id));
      this.areas.splice(index, 1);
      this.ui.success('Área excluída.');
    } catch (e) { this.ui.error(errorMessage(e)); }
    finally { this.cdr.markForCheck(); }
  }

  async toggleActive(u: UnitAdmin) {
    const activate = !u.isActive;
    if (!activate && !(await this.ui.confirm(`Inativar a unidade ${u.name}? Ela deixará de aparecer para os clientes.`, { confirmLabel: 'Inativar', danger: true }))) return;
    try { await firstValueFrom(this.api.setUnitActive(u.id, activate)); this.ui.success(activate ? 'Unidade ativada.' : 'Unidade inativada.'); await this.reload(); }
    catch (e) { this.ui.error(errorMessage(e)); }
  }
}
