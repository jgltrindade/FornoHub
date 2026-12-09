import { Component, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { DEMO_MODE } from '../core/demo-mode';
import { Address, ZipLookup } from '../core/models';
import { StoreApi } from '../store/store.api';

/**
 * Situação da consulta de CEP: idle (CEP incompleto), checking, ok (endereço encontrado e, se exigido, atendido),
 * outside (encontrado, mas nenhuma unidade entrega), notfound, manual (consulta fora do ar: o cliente digita tudo).
 */
export type ZipState = 'idle' | 'checking' | 'ok' | 'outside' | 'notfound' | 'manual';

type AutoField = 'street' | 'neighborhood' | 'city' | 'state';

/**
 * Campos de endereço reutilizados na loja (entrega, endereços salvos) e no admin (unidades).
 * Com [lookup], o CEP preenche cidade, UF, bairro e rua; o cliente completa só número, complemento e referência.
 * Com [requireDelivery], esses campos só liberam se alguma unidade entrega no CEP.
 */
@Component({
  selector: 'app-address-form',
  imports: [FormsModule],
  template: `
    @let a = address();
    <div class="addr">
      <label class="field zip">CEP
        <input [ngModel]="a.zipCode" (ngModelChange)="onZip($event)" name="zip" required inputmode="numeric" placeholder="00000-000"
               autocomplete="postal-code" maxlength="9" [attr.aria-describedby]="lookup() ? 'zip-status' : null">
      </label>
      <label class="field city">Cidade<input [(ngModel)]="a.city" name="city" required autocomplete="address-level2" [readonly]="locked('city')"></label>
      <label class="field uf">UF<input [(ngModel)]="a.state" name="state" required maxlength="2" autocomplete="address-level1" [readonly]="locked('state')"></label>
      <label class="field half">Bairro<input [(ngModel)]="a.neighborhood" name="neighborhood" required autocomplete="address-level3" [readonly]="locked('neighborhood')"></label>
      <label class="field half">Rua<input [(ngModel)]="a.street" name="street" required autocomplete="address-line1" [readonly]="locked('street')"></label>
      <label class="field third">Número<input [(ngModel)]="a.number" name="number" required [disabled]="detailsLocked()" autocomplete="address-line2"></label>
      <label class="field third">Complemento<input [(ngModel)]="a.complement" name="complement" [disabled]="detailsLocked()"></label>
      <label class="field third">Referência<input [(ngModel)]="a.reference" name="reference" [disabled]="detailsLocked()"></label>
    </div>
    @if (lookup()) {
      <p id="zip-status" class="zip-status small" [class]="state()" aria-live="polite">
        @switch (state()) {
          @case ('checking') { <span class="spin" aria-hidden="true"></span> Consultando o CEP… }
          @case ('ok') { @if (requireDelivery()) { ✓ Entregamos neste endereço. Complete o número. } @else { ✓ Endereço encontrado. Complete o número. } }
          @case ('outside') { Nenhuma unidade entrega no CEP {{ a.zipCode }} ({{ a.neighborhood || a.city }}). Você pode escolher retirada. }
          @case ('notfound') { CEP não encontrado. Confira os números. }
          @case ('manual') { Não foi possível consultar o CEP agora. Preencha o endereço. }
          @default { Digite o CEP: cidade, bairro e rua são preenchidos automaticamente. }
        }
        @if (demo && (state() === 'idle' || state() === 'notfound')) {
          <span class="demo-hint">Demonstração com CEPs reais do centro de Florianópolis: 88010-001 (Centro), 88025-053 (Agronômica, duas unidades), 88036-002 (Trindade) ou 88062-000 (Lagoa, fora da área).</span>
        }
      </p>
    }
  `,
  styles: `
    .addr { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: .75rem; }
    .zip { grid-column: span 2; } .city { grid-column: span 3; } .uf { grid-column: span 1; }
    .half { grid-column: span 3; } .third { grid-column: span 2; }
    input[readonly] { color: var(--muted); background: transparent; border-style: dashed; cursor: default; }
    input:disabled { opacity: .45; cursor: not-allowed; }
    .zip-status { margin: .6rem 0 0; display: flex; flex-wrap: wrap; align-items: center; gap: .25rem .5rem; color: var(--muted); min-height: 1.4em; }
    .zip-status.ok { color: var(--ok); }
    .zip-status.outside, .zip-status.notfound { color: var(--warn); }
    .demo-hint { flex-basis: 100%; color: var(--faint); font-family: var(--font-mono); font-size: .72rem; }
    .spin { width: 12px; height: 12px; border-radius: 50%; border: 2px solid currentColor; border-right-color: transparent; animation: spin .7s linear infinite; }
    @keyframes spin { to { transform: rotate(360deg); } }
    @media (max-width: 560px) {
      .zip, .half { grid-column: span 6; } .city { grid-column: span 4; } .uf { grid-column: span 2; }
      .third { grid-column: span 3; } .third:last-child { grid-column: span 6; }
    }
  `
})
export class AddressForm {
  private readonly api = inject(StoreApi);
  readonly address = input.required<Address>();
  /** Consulta o CEP e preenche cidade, UF, bairro e rua. */
  readonly lookup = input(false);
  /** Com a consulta: só libera número/complemento/referência se alguma unidade entrega no CEP. */
  readonly requireDelivery = input(false);
  /** Resultado de cada consulta (unidades que entregam). */
  readonly lookedUp = output<ZipLookup>();
  readonly stateChange = output<ZipState>();

  protected readonly demo = DEMO_MODE;
  protected readonly state = signal<ZipState>('idle');
  private readonly filled = signal(new Set<AutoField>());
  private lastZip = '';
  private seq = 0;

  /** Sem a consulta, nada é travado. Com ela, número e complementos só liberam após o CEP ser aceito. */
  protected readonly detailsLocked = computed(() => this.lookup() && this.state() !== 'ok' && this.state() !== 'manual');

  constructor() {
    // Endereço novo (ou trocado) no formulário: valida o CEP que já vier preenchido.
    effect(() => {
      const a = this.address();
      const lookup = this.lookup();
      untracked(() => {
        this.lastZip = '';
        this.filled.set(new Set());
        this.setState('idle');
        if (lookup) this.onZip(a.zipCode ?? '', true);
      });
    });
  }

  /** Campo preenchido pelo CEP fica só leitura; os que a base não informar continuam editáveis. */
  protected locked(field: AutoField) {
    if (!this.lookup()) return false;
    const s = this.state();
    if (s === 'manual') return false;
    if (s === 'ok') return this.filled().has(field);
    return true;
  }

  protected onZip(value: string, keepDetails = false) {
    const a = this.address();
    const digits = (value ?? '').replace(/\D/g, '').slice(0, 8);
    a.zipCode = digits.length > 5 ? `${digits.slice(0, 5)}-${digits.slice(5)}` : digits;
    if (!this.lookup() || digits === this.lastZip) return;
    this.lastZip = digits;
    if (digits.length < 8) {
      this.seq++;
      if (!keepDetails) this.clearFilled();
      this.setState('idle');
      return;
    }
    void this.run(digits, keepDetails);
  }

  private async run(zip: string, keepDetails: boolean) {
    const seq = ++this.seq;
    this.setState('checking');
    try {
      const r = await firstValueFrom(this.api.zipLookup(zip));
      if (seq !== this.seq) return;
      this.lookedUp.emit(r);
      if (r.status === 'Unavailable') { this.filled.set(new Set()); this.setState('manual'); return; }
      if (r.status === 'NotFound' || !r.address) { this.clearFilled(); this.setState('notfound'); return; }
      const a = this.address();
      const filled = new Set<AutoField>();
      for (const f of ['street', 'neighborhood', 'city', 'state'] as AutoField[]) {
        const v = r.address[f]?.trim();
        if (v) { a[f] = v; filled.add(f); } else if (this.filled().has(f)) a[f] = '';
      }
      if (!keepDetails) { a.number = ''; a.complement = ''; a.reference = ''; }
      this.filled.set(filled);
      this.setState(this.requireDelivery() && r.units.length === 0 ? 'outside' : 'ok');
    } catch {
      if (seq === this.seq) { this.filled.set(new Set()); this.setState('manual'); }
    }
  }

  private clearFilled() {
    const a = this.address();
    for (const f of this.filled()) a[f] = '';
    this.filled.set(new Set());
  }

  private setState(s: ZipState) { this.state.set(s); this.stateChange.emit(s); }
}

export function isAddressComplete(a: Address | null | undefined): boolean {
  return !!a && /^\d{5}-?\d{3}$/.test(a.zipCode ?? '') && !!a.street && !!a.number && !!a.neighborhood && !!a.city && (a.state ?? '').length === 2;
}
