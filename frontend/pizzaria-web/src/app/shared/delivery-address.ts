import { Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Address } from '../core/models';

/** Endereço completo em linhas: rua/número/complemento, bairro/cidade/UF/CEP e referência. */
export function deliveryAddressLines(a: Address | null | undefined): string[] {
  if (!a) return [];
  const zip = (a.zipCode ?? '').replace(/\D/g, '');
  return [
    [`${a.street}, ${a.number}`, a.complement?.trim()].filter(Boolean).join(' · '),
    `${a.neighborhood} — ${a.city}/${a.state}` + (zip.length === 8 ? ` · CEP ${zip.slice(0, 5)}-${zip.slice(5)}` : ''),
    ...(a.reference?.trim() ? [`Ref.: ${a.reference.trim()}`] : [])
  ];
}

/** Bloco "Entregar em" da comanda, para o cliente conferir o endereço antes de fechar o pedido. */
@Component({
  selector: 'app-delivery-address',
  imports: [RouterLink],
  template: `
    @if (lines(); as l) {
      @if (l.length) {
        <div class="ship" role="group" aria-label="Endereço de entrega">
          <div class="head"><span>Entregar em</span><a routerLink="/" class="change">Alterar</a></div>
          <strong>{{ l[0] }}</strong>
          @for (x of l.slice(1); track $index) { <span class="sub">{{ x }}</span> }
        </div>
      }
    }
  `,
  styles: `
    .ship { display: flex; flex-direction: column; gap: .15rem; margin: .35rem 0 .75rem; padding: .65rem .8rem; border: 1px dashed currentColor; border-radius: 12px; }
    .head { display: flex; justify-content: space-between; align-items: baseline; gap: .5rem; font-size: .72rem; letter-spacing: .08em; text-transform: uppercase; opacity: .7; }
    .change { color: inherit; font-weight: 700; text-decoration: underline; }
    strong { font-size: .95rem; line-height: 1.3; }
    .sub { font-size: .82rem; opacity: .8; line-height: 1.35; }
  `
})
export class DeliveryAddress {
  readonly address = input<Address | null>(null);
  protected readonly lines = computed(() => deliveryAddressLines(this.address()));
}
