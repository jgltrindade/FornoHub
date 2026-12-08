import { Component, input } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Address } from '../core/models';

/** Campos de endereço reutilizados na loja (entrega, endereços salvos) e no admin (unidades). */
@Component({
  selector: 'app-address-form',
  imports: [FormsModule],
  template: `
    @let a = address();
    <div class="grid-2">
      <label class="field">CEP<input [(ngModel)]="a.zipCode" name="zip" required inputmode="numeric" placeholder="00000-000" autocomplete="postal-code"></label>
      <label class="field">Bairro<input [(ngModel)]="a.neighborhood" name="neighborhood" required autocomplete="address-level3"></label>
      <label class="field">Rua<input [(ngModel)]="a.street" name="street" required autocomplete="address-line1"></label>
      <label class="field">Número<input [(ngModel)]="a.number" name="number" required></label>
      <label class="field">Complemento<input [(ngModel)]="a.complement" name="complement"></label>
      <label class="field">Referência<input [(ngModel)]="a.reference" name="reference"></label>
      <label class="field">Cidade<input [(ngModel)]="a.city" name="city" required autocomplete="address-level2"></label>
      <label class="field">UF<input [(ngModel)]="a.state" name="state" required maxlength="2" autocomplete="address-level1"></label>
    </div>
  `
})
export class AddressForm {
  readonly address = input.required<Address>();
}

export function isAddressComplete(a: Address | null | undefined): boolean {
  return !!a && /^\d{5}-?\d{3}$/.test(a.zipCode ?? '') && !!a.street && !!a.number && !!a.neighborhood && !!a.city && (a.state ?? '').length === 2;
}
