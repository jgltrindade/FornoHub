import { Component, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { AuthService } from '../../core/auth.service';
import { errorMessage } from '../../core/http-errors';
import { Address, CustomerAddress, emptyAddress } from '../../core/models';
import { UiService } from '../../core/ui.service';
import { addressLine } from '../../core/util';
import { AddressForm, isAddressComplete } from '../../shared/address-form';
import { StoreApi } from '../store.api';

/** Dados do cliente e endereços salvos. */
@Component({
  selector: 'app-account-page',
  imports: [FormsModule, AddressForm],
  template: `
    <div class="container stack narrow">
      <h1>Minha conta</h1>
      <form class="card stack" (ngSubmit)="saveProfile()">
        <h2>Dados pessoais</h2>
        <label class="field">Nome<input [(ngModel)]="name" name="name" required></label>
        <label class="field">E-mail<input [value]="auth.user()?.email" disabled></label>
        <label class="field">Telefone<input [(ngModel)]="phone" name="phone" inputmode="tel"></label>
        <button class="btn primary" type="submit">Salvar</button>
      </form>

      <section class="card stack">
        <div class="row between"><h2>Endereços</h2>
          @if (!editing()) { <button class="btn sm" (click)="startNew()">Novo endereço</button> }</div>
        @for (a of addresses(); track a.id) {
          <div class="row between">
            <div><strong>{{ a.label }}</strong><div class="small muted">{{ line(a.address) }}</div></div>
            <div class="row">
              <button class="btn sm" (click)="edit(a)">Editar</button>
              <button class="btn sm danger" (click)="remove(a)">Excluir</button>
            </div>
          </div>
        } @empty { <p class="muted small">Nenhum endereço salvo.</p> }

        @if (editing()) {
          <div class="stack">
            <label class="field">Apelido<input [(ngModel)]="label" placeholder="Casa, Trabalho…"></label>
            <app-address-form [address]="draft" [lookup]="true" />
            <div class="row">
              <button class="btn primary" (click)="saveAddress()">Salvar endereço</button>
              <button class="btn ghost" (click)="editing.set(false)">Cancelar</button>
            </div>
          </div>
        }
      </section>
    </div>
  `,
  styles: `.narrow { max-width: 760px; }`
})
export class AccountPage implements OnInit {
  protected readonly auth = inject(AuthService);
  private readonly api = inject(StoreApi);
  private readonly ui = inject(UiService);
  protected readonly line = addressLine;
  protected readonly addresses = signal<CustomerAddress[]>([]);
  protected readonly editing = signal(false);
  protected name = this.auth.user()?.name ?? '';
  protected phone = this.auth.user()?.phone ?? '';
  protected label = '';
  protected draft: Address = emptyAddress();
  private editingId: string | null = null;

  ngOnInit() { void this.reload(); }

  async reload() {
    try { this.addresses.set(await firstValueFrom(this.api.addresses())); }
    catch (e) { this.ui.error(errorMessage(e)); }
  }

  async saveProfile() {
    try {
      await firstValueFrom(this.api.updateProfile(this.name.trim(), this.phone.trim() || null));
      await this.auth.reloadProfile();
      this.ui.success('Dados atualizados.');
    } catch (e) { this.ui.error(errorMessage(e)); }
  }

  startNew() { this.editingId = null; this.label = ''; this.draft = emptyAddress(); this.editing.set(true); }
  edit(a: CustomerAddress) { this.editingId = a.id; this.label = a.label; this.draft = { ...a.address }; this.editing.set(true); }

  async saveAddress() {
    if (!this.label.trim() || !isAddressComplete(this.draft)) { this.ui.error('Informe o apelido e o endereço completo.'); return; }
    try {
      if (this.editingId) await firstValueFrom(this.api.updateAddress(this.editingId, this.label.trim(), this.draft));
      else await firstValueFrom(this.api.createAddress(this.label.trim(), this.draft));
      this.editing.set(false);
      this.ui.success('Endereço salvo.');
      await this.reload();
    } catch (e) { this.ui.error(errorMessage(e)); }
  }

  async remove(a: CustomerAddress) {
    if (!(await this.ui.confirm(`Excluir o endereço "${a.label}"?`, { confirmLabel: 'Excluir', danger: true }))) return;
    try { await firstValueFrom(this.api.deleteAddress(a.id)); this.ui.success('Endereço excluído.'); await this.reload(); }
    catch (e) { this.ui.error(errorMessage(e)); }
  }
}
