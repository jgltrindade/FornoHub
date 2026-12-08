import { DatePipe } from '@angular/common';
import { Component, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { errorMessage } from '../core/http-errors';
import { UiService } from '../core/ui.service';
import { AdminApi } from './admin.api';
import { AuditLog } from './admin.models';

/** Trilha de auditoria de alterações sensíveis (preços, disponibilidade, usuários, unidades, promoções). */
@Component({
  selector: 'app-audit-page',
  imports: [DatePipe, FormsModule],
  template: `
    <h1>Auditoria</h1>
    <div class="row">
      <label class="field">Entidade
        <select [(ngModel)]="entityType" (ngModelChange)="load(1)">
          <option [ngValue]="null">Todas</option>
          @for (t of types; track t) { <option [ngValue]="t">{{ t }}</option> }
        </select></label>
    </div>
    <div class="table-wrap"><table class="table">
      <thead><tr><th>Quando</th><th>Usuário</th><th>Entidade</th><th>Ação</th><th>Alterações</th></tr></thead>
      <tbody>
        @for (l of logs(); track l.id) {
          <tr><td class="small">{{ l.createdAt | date: 'dd/MM/yy HH:mm:ss' }}</td><td>{{ l.userName ?? 'sistema' }}</td>
            <td>{{ l.entityType }}</td><td>{{ l.action }}</td><td><code class="small changes">{{ l.changes }}</code></td></tr>
        } @empty { <tr><td colspan="5" class="muted">Nenhum registro.</td></tr> }
      </tbody>
    </table></div>
    <div class="row">
      <button class="btn sm" [disabled]="page() <= 1" (click)="load(page() - 1)">Anterior</button>
      <span class="small">Página {{ page() }} de {{ totalPages() }}</span>
      <button class="btn sm" [disabled]="page() >= totalPages()" (click)="load(page() + 1)">Próxima</button>
    </div>
  `,
  styles: `.changes { white-space: pre-wrap; word-break: break-all; display: block; max-width: 520px; }`
})
export class AuditPage implements OnInit {
  private readonly api = inject(AdminApi);
  private readonly ui = inject(UiService);
  protected readonly types = ['UnitProduct', 'UnitFlavorPrice', 'UnitAddon', 'UnitCombo', 'Product', 'PizzaFlavor', 'Addon', 'Combo',
    'Promotion', 'User', 'UserStoreUnit', 'StoreUnit', 'StoreHours', 'DeliveryArea'];
  protected readonly logs = signal<AuditLog[]>([]);
  protected readonly page = signal(1);
  protected readonly totalPages = signal(1);
  protected entityType: string | null = null;

  ngOnInit() { void this.load(1); }

  async load(page: number) {
    try {
      const res = await firstValueFrom(this.api.audit({ page, entityType: this.entityType }));
      this.logs.set(res.items); this.page.set(res.page); this.totalPages.set(Math.max(1, res.totalPages));
    } catch (e) { this.ui.error(errorMessage(e)); }
  }
}
