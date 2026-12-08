import { DatePipe } from '@angular/common';
import { Component, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { AuthService } from '../core/auth.service';
import { errorMessage } from '../core/http-errors';
import { ROLE_LABEL, UserRole } from '../core/models';
import { UiService } from '../core/ui.service';
import { AdminApi } from './admin.api';
import { UnitAdmin, UserListItem } from './admin.models';

interface UserForm { name: string; email: string; phone: string; password: string; role: UserRole; isActive: boolean; unitIds: string[]; }

/** Usuários internos e vínculo com unidades (somente OwnerAdmin). */
@Component({
  selector: 'app-users-page',
  imports: [FormsModule, DatePipe],
  template: `
    <div class="row between"><h1>Usuários</h1><button class="btn primary" (click)="edit(null)">Novo funcionário</button></div>
    <div class="row">
      <label class="field">Perfil
        <select [(ngModel)]="roleFilter" (ngModelChange)="load()">
          <option [ngValue]="null">Todos</option>
          @for (r of roles; track r) { <option [ngValue]="r">{{ roleLabel[r] }}</option> }
        </select></label>
      <label class="field">Unidade
        <select [(ngModel)]="unitFilter" (ngModelChange)="load()">
          <option [ngValue]="null">Todas</option>
          @for (u of units(); track u.id) { <option [ngValue]="u.id">{{ u.name }}</option> }
        </select></label>
      <label class="field grow">Buscar<input [(ngModel)]="search" (keyup.enter)="load()" placeholder="Nome ou e-mail"></label>
    </div>
    <div class="table-wrap"><table class="table">
      <thead><tr><th>Nome</th><th>E-mail</th><th>Perfil</th><th>Unidades</th><th>Desde</th><th>Situação</th><th></th></tr></thead>
      <tbody>
        @for (u of users(); track u.id) {
          <tr>
            <td>{{ u.name }}</td><td class="small">{{ u.email }}</td><td>{{ roleLabel[u.role] }}</td>
            <td class="small">{{ u.role === 'OwnerAdmin' ? 'Todas' : unitNames(u.unitIds) }}</td>
            <td class="small">{{ u.createdAt | date: 'dd/MM/yyyy' }}</td>
            <td><span class="badge" [class.ok]="u.isActive" [class.danger]="!u.isActive">{{ u.isActive ? 'Ativo' : 'Inativo' }}</span></td>
            <td><button class="btn sm" (click)="edit(u)">Editar</button></td>
          </tr>
        } @empty { <tr><td colspan="7" class="muted">Nenhum usuário.</td></tr> }
      </tbody>
    </table></div>

    @if (editing()) {
      <div class="modal-backdrop" (click)="editing.set(false)">
        <form class="modal stack" (click)="$event.stopPropagation()" (ngSubmit)="save()" role="dialog" aria-modal="true">
          <div class="row between"><h2>{{ currentId ? 'Editar usuário' : 'Novo funcionário' }}</h2><button type="button" class="btn sm ghost" (click)="editing.set(false)">✕</button></div>
          <label class="field">Nome<input [(ngModel)]="form.name" name="name" required></label>
          <label class="field">E-mail<input type="email" [(ngModel)]="form.email" name="email" required [disabled]="!!currentId"></label>
          <label class="field">Telefone<input [(ngModel)]="form.phone" name="phone"></label>
          <label class="field">Perfil
            <select [(ngModel)]="form.role" name="role" [disabled]="currentRole === 'Customer'">
              @for (r of roleOptions(); track r) { <option [value]="r">{{ roleLabel[r] }}</option> }
            </select></label>
          @if (form.role !== 'OwnerAdmin' && form.role !== 'Customer') {
            <fieldset><legend>Unidades vinculadas</legend>
              @for (u of units(); track u.id) {
                <label class="check"><input type="checkbox" [checked]="form.unitIds.includes(u.id)" (change)="toggleUnit(u.id)"> {{ u.name }}</label>
              }
            </fieldset>
          }
          <label class="field">{{ currentId ? 'Nova senha (opcional)' : 'Senha inicial' }}
            <input type="password" [(ngModel)]="form.password" name="password" autocomplete="new-password" [required]="!currentId" minlength="8"></label>
          @if (currentId) {
            <label class="check"><input type="checkbox" [(ngModel)]="form.isActive" name="active" [disabled]="currentId === auth.user()?.id"> Usuário ativo</label>
          }
          <button class="btn primary" type="submit">Salvar</button>
        </form>
      </div>
    }
  `
})
export class UsersPage implements OnInit {
  protected readonly auth = inject(AuthService);
  private readonly api = inject(AdminApi);
  private readonly ui = inject(UiService);
  protected readonly roleLabel = ROLE_LABEL;
  protected readonly roles: UserRole[] = ['OwnerAdmin', 'UnitManager', 'Attendant', 'Kitchen', 'Courier', 'Customer'];
  protected readonly staffRoles: UserRole[] = ['OwnerAdmin', 'UnitManager', 'Attendant', 'Kitchen', 'Courier'];
  protected readonly users = signal<UserListItem[]>([]);
  protected readonly units = signal<UnitAdmin[]>([]);
  protected readonly editing = signal(false);
  protected roleFilter: UserRole | null = null;
  protected unitFilter: string | null = null;
  protected search = '';
  protected currentId: string | null = null;
  protected currentRole: UserRole | null = null;
  protected form: UserForm = this.blank();

  async ngOnInit() {
    try { this.units.set(await firstValueFrom(this.api.units())); } catch (e) { this.ui.error(errorMessage(e)); }
    await this.load();
  }

  async load() {
    try { this.users.set((await firstValueFrom(this.api.users({ role: this.roleFilter, unitId: this.unitFilter, search: this.search }))).items); }
    catch (e) { this.ui.error(errorMessage(e)); }
  }

  protected roleOptions(): UserRole[] { return this.currentRole === 'Customer' ? ['Customer'] : this.staffRoles; }

  private blank(): UserForm { return { name: '', email: '', phone: '', password: '', role: 'Attendant', isActive: true, unitIds: [] }; }

  unitNames(ids: string[]) { return ids.map(id => this.units().find(u => u.id === id)?.name ?? '?').join(', ') || '—'; }

  edit(u: UserListItem | null) {
    this.currentId = u?.id ?? null;
    this.currentRole = u?.role ?? null;
    this.form = u ? { name: u.name, email: u.email, phone: u.phone ?? '', password: '', role: u.role, isActive: u.isActive, unitIds: [...u.unitIds] } : this.blank();
    this.editing.set(true);
  }

  toggleUnit(id: string) {
    const i = this.form.unitIds.indexOf(id);
    if (i >= 0) this.form.unitIds.splice(i, 1); else this.form.unitIds.push(id);
  }

  async save() {
    const unitIds = this.form.role === 'OwnerAdmin' || this.form.role === 'Customer' ? [] : this.form.unitIds;
    if (this.currentId && !this.form.isActive && !(await this.ui.confirm(`Inativar ${this.form.name}? O acesso será revogado imediatamente.`, { confirmLabel: 'Inativar', danger: true }))) return;
    try {
      if (this.currentId) {
        await firstValueFrom(this.api.updateUser(this.currentId, { name: this.form.name, phone: this.form.phone || null, role: this.form.role,
          isActive: this.form.isActive, unitIds, newPassword: this.form.password || null }));
      } else {
        await firstValueFrom(this.api.createUser({ name: this.form.name, email: this.form.email, phone: this.form.phone || null,
          password: this.form.password, role: this.form.role, unitIds }));
      }
      this.ui.success('Usuário salvo.');
      this.editing.set(false);
      await this.load();
    } catch (e) { this.ui.error(errorMessage(e)); }
  }
}
