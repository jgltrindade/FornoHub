import { CurrencyPipe } from '@angular/common';
import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { AuthService } from '../../core/auth.service';
import { errorMessage } from '../../core/http-errors';
import { Address, CustomerAddress, EligibleUnit, emptyAddress, FulfillmentType, UnitPublic } from '../../core/models';
import { UiService } from '../../core/ui.service';
import { addressLine } from '../../core/util';
import { AddressForm, isAddressComplete, ZipState } from '../../shared/address-form';
import { StoreApi } from '../store.api';
import { StoreContextService } from '../store-context.service';

/** Início do fluxo de compra: modalidade (entrega/retirada) e seleção da unidade (RF-027 a RF-030). */
@Component({
  selector: 'app-home-page',
  imports: [FormsModule, CurrencyPipe, AddressForm, RouterLink],
  template: `
    <section class="hero">
      <img src="img/forno-chamas.jpg" alt="" aria-hidden="true" class="hero-oven">
      <div aria-hidden="true" class="hero-glow"></div>
      <div class="container hero-grid">
        <div class="hero-copy">
          @if (context.isReady() && context.unit(); as unit) {
            <p class="eyebrow"><span class="live-dot" [class.off]="!unit.isOpenNow" aria-hidden="true"></span>{{ unit.name }} · {{ unit.isOpenNow ? 'aberta agora' : 'fechada no momento' }}</p>
            <h1 class="display">Do forno <em class="serif">direto</em> pra sua mesa.</h1>
            <p class="lead">Monte a pizza do seu jeito, com o preço calculado na hora, e acompanhe o pedido ao vivo.</p>
            <a routerLink="/cardapio" class="btn resume">Ver cardápio da {{ unit.name }}
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"></path></svg></a>
          } @else {
            <p class="eyebrow"><span class="live-dot" aria-hidden="true"></span>Pedidos online · entrega ou retirada</p>
            <h1 class="display">Do forno <em class="serif">direto</em> pra sua mesa.</h1>
            <p class="lead">Escolha entrega ou retirada, a unidade mais perto e monte a pizza do seu jeito. O preço é calculado na hora e você acompanha o pedido ao vivo.</p>
          }

          <div class="mode-card stack">
            <div class="segmented" role="radiogroup" aria-label="Modalidade">
              <button type="button" role="radio" [attr.aria-checked]="mode() === 'Delivery'" [class.on]="mode() === 'Delivery'" (click)="choose('Delivery')">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="5.5" cy="17.5" r="3"></circle><circle cx="18.5" cy="17.5" r="3"></circle><path d="M15 6h3l3 7.5M5.5 17.5 9 9h6l3.5 8.5M9 9 7.5 6H5"></path></svg>
                Entrega
              </button>
              <button type="button" role="radio" [attr.aria-checked]="mode() === 'Pickup'" [class.on]="mode() === 'Pickup'" (click)="choose('Pickup')">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 9l1.5-5h15L21 9"></path><path d="M4 9v11h16V9"></path><path d="M9 20v-6h6v6"></path></svg>
                Retirada
              </button>
            </div>

            @if (mode() === 'Delivery') {
              @if (savedAddresses().length) {
                <div class="row">
                  @for (a of savedAddresses(); track a.id) {
                    <button class="btn sm" [class.primary]="savedId() === a.id" (click)="useSaved(a)">{{ a.label }}</button>
                  }
                  <button class="btn sm" [class.primary]="savedId() === null" (click)="useNew()">Outro endereço</button>
                </div>
              }
              @if (savedId() === null) {
                <form (ngSubmit)="searchDelivery()"><app-address-form [address]="address" [lookup]="true" [requireDelivery]="true" (stateChange)="zipState.set($event)" /></form>
              } @else {
                <p class="muted">{{ line(address) }}</p>
              }
              <button class="btn primary go" (click)="searchDelivery()" [disabled]="loading() || !canSearch()">
                Ver unidades que entregam
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"></path></svg>
              </button>
            } @else if (mode() === 'Pickup') {
              <p class="muted small">Mostrando as unidades que aceitam retirada logo abaixo.</p>
            } @else {
              <p class="muted small">Escolha como quer receber para ver as unidades disponíveis.</p>
            }
          </div>
        </div>

        <div class="hero-photo">
          <img src="img/pizza-topo.jpg" alt="Pizza inteira vista de cima, recém-saída do forno" class="pizza-disc">
          <div class="float-chip">
            <span class="eyebrow">Monte do seu jeito</span>
            <strong>Até 3 sabores</strong>
            <span class="small">vale o preço do sabor mais caro</span>
          </div>
        </div>
      </div>
    </section>

    <section id="unidades" class="units-section">
      <img src="img/tijolos.jpg" alt="" aria-hidden="true" class="bg-bricks">
      <div class="container stack units-inner">
        @if (loading()) { <div class="empty"><span class="spinner"></span></div> }

        @if (searched() && mode() === 'Delivery' && !loading()) {
          @if (eligible().length === 0) {
            <div class="alert warn">Infelizmente nenhuma unidade entrega neste endereço. Você pode escolher retirada.</div>
          } @else {
            <h2 class="section-title">{{ eligible().length > 1 ? 'Escolha a' : 'A' }} <em class="serif">unidade</em> que atende você.</h2>
            <div class="unit-grid">
              @for (e of eligible(); track e.unit.id) {
                <article class="unit-card" [class.featured]="$first">
                  <div class="row between">
                    <h3>{{ e.unit.name }}</h3>
                    <span class="badge" [class.ok]="isOpen(e.unit)" [class.danger]="!isOpen(e.unit)">{{ status(e.unit) }}</span>
                  </div>
                  <p class="muted small">{{ line(e.unit.address) }}</p>
                  <dl class="facts">
                    <div><dt>Entrega</dt><dd>{{ e.deliveryFee | currency: 'BRL' }}</dd></div>
                    <div><dt>Tempo</dt><dd>~{{ e.estimatedMinutes }} min</dd></div>
                    <div><dt>Mínimo</dt><dd>{{ e.minimumOrderValue | currency: 'BRL' }}</dd></div>
                  </dl>
                  <button class="btn primary" (click)="select(e.unit)">Ver cardápio</button>
                </article>
              }
            </div>
          }
        }

        @if (mode() === 'Pickup' && !loading()) {
          <h2 class="section-title">Onde você vai <em class="serif">retirar</em>?</h2>
          <div class="unit-grid">
            @for (u of pickupUnits(); track u.id) {
              <article class="unit-card" [class.featured]="$first">
                <div class="row between">
                  <h3>{{ u.name }}</h3>
                  <span class="badge" [class.ok]="isOpen(u)" [class.danger]="!isOpen(u)">{{ status(u) }}</span>
                </div>
                <p class="muted small">{{ line(u.address) }} · {{ u.phone }}</p>
                <dl class="facts">
                  <div><dt>Preparo</dt><dd>~{{ u.estimatedPrepMinutes }} min</dd></div>
                  <div><dt>Retirada</dt><dd>No balcão</dd></div>
                </dl>
                <button class="btn primary" (click)="select(u)">Ver cardápio</button>
              </article>
            } @empty {
              <div class="empty">Nenhuma unidade oferece retirada no momento.</div>
            }
          </div>
        }

        @if (!searched() && mode() !== 'Pickup' && !loading()) {
          <h2 class="section-title">Duas unidades, um <em class="serif">só</em> forno.</h2>
          <p class="muted lead-sm">Cardápio, preços e horários mudam por unidade. Informe o endereço acima para ver quem entrega, com taxa e tempo reais — ou escolha retirada.</p>
        }
      </div>
    </section>

    <section class="steps-section">
      <div class="container stack">
        <h2 class="section-title">Três passos, <em class="serif ink">zero</em> surpresa.</h2>
        <ol class="steps">
          <li><span class="num">01</span><h3>Escolha a unidade</h3><p>Informe o CEP e veja só quem entrega no seu endereço, com taxa e tempo reais.</p></li>
          <li><span class="num">02</span><h3>Monte sua pizza</h3><p>Até 3 sabores na grande. Vale o preço do sabor mais caro — você vê o valor antes de adicionar.</p></li>
          <li><span class="num">03</span><h3>Acompanhe ao vivo</h3><p>Do forno à porta: cada mudança de status chega na hora, sem recarregar a página.</p></li>
        </ol>
      </div>
    </section>

    <section class="picks">
      <img src="img/lenha-cortada.jpg" alt="" aria-hidden="true" class="bg-wood">
      <div class="container stack picks-inner">
        <h2 class="section-title">Do nosso <em class="serif">forno</em></h2>
        <div class="pick-grid">
          <figure><img src="img/pizza-pepperoni.jpg" alt="Fatia de pizza de pepperoni com queijo derretido, em frente ao forno a lenha"><figcaption><strong>Pizzas salgadas</strong><span class="muted small">Até 3 sabores, do tamanho que você quiser.</span></figcaption></figure>
          <figure><img src="img/pizza-caixa-refri.jpg" alt="Pizza de calabresa na caixa, com refrigerante e copo com gelo"><figcaption><strong>Combos</strong><span class="muted small">Pizza e bebida com preço fechado.</span></figcaption></figure>
          <figure><img src="img/duas-pizzas.jpg" alt="Duas pizzas de queijo lado a lado sobre a mesa de madeira"><figcaption><strong>Para dividir</strong><span class="muted small">Duas médias para a mesa toda.</span></figcaption></figure>
        </div>
      </div>
    </section>

    <section class="container promo-wrap">
      <div class="promo">
        <div class="stack promo-copy">
          <p class="eyebrow dark">Primeiro pedido</p>
          <h2>10% off com <span class="coupon">BEMVINDO10</span></h2>
          <p>Em pedidos a partir de R$ 50,00. Uma promoção por pedido.</p>
        </div>
        <a class="btn promo-btn" href="#top" (click)="scrollTop($event)">Pedir agora
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"></path></svg></a>
      </div>
    </section>
  `,
  styles: `
    .hero { position: relative; overflow: hidden; padding: 3rem 0 4rem; }
    /* Forno, brilho e pizza ficam presos ao topo: trocar entrega/retirada só aumenta o cartão, sem mover o fundo. */
    .hero-oven { position: absolute; top: -6rem; right: 0; width: 64%; height: 50rem; object-fit: cover; object-position: 50% 62%; opacity: .9; pointer-events: none;
      -webkit-mask-image: radial-gradient(70% 78% at 72% 46%, #000 35%, rgba(0,0,0,.45) 68%, transparent 100%), linear-gradient(#000 70%, transparent);
      mask-image: radial-gradient(70% 78% at 72% 46%, #000 35%, rgba(0,0,0,.45) 68%, transparent 100%), linear-gradient(#000 70%, transparent);
      -webkit-mask-composite: source-in; mask-composite: intersect; }
    .hero-glow { position: absolute; left: 50%; top: 21.5rem; width: 1100px; height: 620px; transform: translateX(-50%); pointer-events: none;
      background: radial-gradient(closest-side, rgba(255,91,35,.42), rgba(255,91,35,.10) 55%, rgba(18,15,13,0) 100%); }
    .hero-grid { position: relative; display: flex; flex-wrap: wrap; gap: 3rem; align-items: flex-start; }
    .hero-copy { flex: 1 1 480px; min-width: 0; display: flex; flex-direction: column; gap: 1.5rem; }
    .live-dot { display: inline-block; width: 8px; height: 8px; border-radius: 50%; background: var(--ok); margin-right: .6rem; vertical-align: middle; }
    .display { margin: 0; font-size: clamp(3rem, 8vw, 6.5rem); line-height: .92; letter-spacing: -0.045em; font-stretch: 80%; }
    .live-dot.off { background: var(--faint); }
    .resume { align-self: flex-start; min-height: 52px; padding: 0 1.5rem; gap: .6rem; border-color: var(--flour); background: var(--flour); color: var(--coal); font-weight: 700; }
    .resume:hover { background: #fff; color: var(--coal); }
    @media (max-width: 720px) { .resume { align-self: stretch; justify-content: center; } }
    .lead { margin: 0; max-width: 520px; font-size: 1.15rem; color: var(--muted); }
    .mode-card { max-width: 600px; padding: 1.1rem; background: rgba(27, 23, 20, .92); border: 1px solid var(--line); border-radius: 24px; }
    .segmented { display: flex; gap: 4px; padding: 4px; background: var(--coal); border-radius: 999px; }
    .segmented button { flex: 1; display: inline-flex; align-items: center; justify-content: center; gap: .5rem; min-height: 44px; border: 0; border-radius: 999px; background: transparent; color: var(--muted); font: 600 .95rem var(--font-ui); cursor: pointer; }
    .segmented button.on { background: var(--flour); color: var(--coal); font-weight: 700; }
    .go { align-self: flex-start; }
    .hero-photo { flex: 1 1 380px; min-width: 0; position: relative; max-width: 560px; margin: 0 auto; }
    .pizza-disc { display: block; width: 100%; aspect-ratio: 1 / 1; border-radius: 50%; object-fit: cover; background: #0b0908; border: 1px solid var(--line); box-shadow: 0 40px 90px rgba(255,91,35,.30); }
    .float-chip { position: absolute; left: -12px; bottom: 32px; padding: .85rem 1.1rem; background: var(--flour); color: var(--coal); border-radius: 18px; display: flex; flex-direction: column; gap: 2px; box-shadow: 0 18px 40px rgba(0,0,0,.45); }
    .float-chip .eyebrow { color: #5f5750; font-size: .7rem; }
    .float-chip strong { font: 800 1.35rem var(--font-display); }
    .float-chip .small { color: #5f5750; }

    .units-section { position: relative; overflow: hidden; border-top: 1px solid #26201c; padding: 4.5rem 0; }
    .bg-bricks { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; opacity: .32; pointer-events: none;
      -webkit-mask-image: linear-gradient(#000, rgba(0,0,0,.4) 45%, transparent 85%); mask-image: linear-gradient(#000, rgba(0,0,0,.4) 45%, transparent 85%); }
    .units-inner { position: relative; gap: 1.5rem; }
    .section-title { margin: 0; font-size: clamp(2.2rem, 5vw, 4rem); line-height: .95; letter-spacing: -0.04em; font-stretch: 85%; }
    .lead-sm { max-width: 560px; font-size: 1.05rem; margin: 0; }
    .unit-grid { display: flex; gap: 1.25rem; flex-wrap: wrap; }
    .unit-card { flex: 1 1 420px; min-width: 0; padding: 1.75rem; border-radius: 28px; background: var(--surface); border: 1px solid var(--line); display: flex; flex-direction: column; gap: 1rem; }
    .unit-card.featured { border-color: var(--ember); }
    .unit-card h3 { margin: 0; font-size: 1.9rem; }
    .unit-card p { margin: 0; }
    .unit-card .btn { align-self: flex-end; }
    .facts { margin: 0; display: grid; grid-template-columns: repeat(auto-fit, minmax(110px, 1fr)); gap: 1rem; padding: 1.1rem 0; border-top: 1px solid var(--line); border-bottom: 1px solid var(--line); }
    .facts dt { font: 600 .7rem var(--font-mono); text-transform: uppercase; letter-spacing: .08em; color: var(--faint); }
    .facts dd { margin: .35rem 0 0; font-size: 1.2rem; font-weight: 700; }

    .steps-section { background: var(--flour); color: var(--coal); padding: 4.5rem 0; }
    .steps-section .serif.ink { color: var(--ember-ink); }
    .steps { margin: 1.5rem 0 0; padding: 0; list-style: none; display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 1.5rem; }
    .steps li { display: flex; flex-direction: column; gap: .6rem; padding-top: 1.1rem; border-top: 2px solid var(--coal); }
    .steps .num { font: 600 .9rem var(--font-mono); color: var(--ember-ink); }
    .steps h3 { margin: 0; font-size: 1.6rem; }
    .steps p { margin: 0; color: #4a423c; }

    .picks { position: relative; overflow: hidden; padding: 4.5rem 0; }
    .bg-wood { position: absolute; top: 0; right: 0; width: 38%; height: 100%; object-fit: cover; opacity: .32; pointer-events: none;
      -webkit-mask-image: linear-gradient(to left, #000, rgba(0,0,0,.35) 45%, transparent 90%); mask-image: linear-gradient(to left, #000, rgba(0,0,0,.35) 45%, transparent 90%); }
    .picks-inner { position: relative; gap: 1.75rem; }
    .pick-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 1.25rem; }
    .pick-grid figure { margin: 0; display: flex; flex-direction: column; gap: .8rem; }
    .pick-grid img { display: block; width: 100%; aspect-ratio: 4 / 3; object-fit: cover; border-radius: 24px; border: 1px solid var(--line); }
    .pick-grid figcaption { display: flex; flex-direction: column; gap: .2rem; }
    .pick-grid strong { font: 800 1.45rem var(--font-display); letter-spacing: -0.02em; }

    .promo-wrap { padding-top: 0; }
    .promo { padding: clamp(1.5rem, 4vw, 4rem); border-radius: 36px; background: var(--ember); color: var(--coal); display: flex; flex-wrap: wrap; gap: 2rem; align-items: center; justify-content: space-between; }
    .promo-copy { flex: 1 1 480px; min-width: 0; gap: .9rem; }
    .promo-copy p { margin: 0; font-weight: 500; }
    .eyebrow.dark { color: var(--coal); }
    .promo h2 { margin: 0; font-size: clamp(2.2rem, 5vw, 4.4rem); line-height: .95; letter-spacing: -0.045em; font-stretch: 80%; }
    .coupon { display: inline-block; font: 600 .78em var(--font-mono); letter-spacing: 0; padding: 0 .3em; border: 2px dashed var(--coal); border-radius: 12px; }
    .promo-btn { min-height: 60px; padding: 0 1.8rem; background: var(--coal); border-color: var(--coal); color: var(--flour); font-weight: 700; font-size: 1.05rem; }
    .promo-btn:hover { border-color: var(--coal); filter: brightness(1.3); }
    @media (max-width: 720px) { .hero-oven { width: 100%; opacity: .5; } .float-chip { left: 8px; } }
  `
})
export class HomePage implements OnInit {
  private readonly api = inject(StoreApi);
  protected readonly context = inject(StoreContextService);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly ui = inject(UiService);

  protected readonly mode = signal<FulfillmentType | null>(this.context.fulfillment());
  protected readonly loading = signal(false);
  protected readonly searched = signal(false);
  protected readonly pickupUnits = signal<UnitPublic[]>([]);
  protected readonly eligible = signal<EligibleUnit[]>([]);
  protected readonly savedAddresses = signal<CustomerAddress[]>([]);
  protected readonly savedId = signal<string | null>(null);
  /** Endereço novo: só procura unidades depois que o CEP foi aceito (ou a consulta caiu e o cliente digitou tudo). */
  protected readonly zipState = signal<ZipState>('idle');
  protected readonly canSearch = computed(() => this.savedId() !== null || this.zipState() === 'ok' || this.zipState() === 'manual');
  protected address: Address = this.context.deliveryAddress() ?? emptyAddress();
  protected readonly line = addressLine;

  async ngOnInit() {
    if (this.auth.isCustomer()) {
      try {
        const list = await firstValueFrom(this.api.addresses());
        this.savedAddresses.set(list);
        const current = list.find(a => a.id === this.context.customerAddressId());
        if (current) this.useSaved(current);
      } catch { /* endereços são opcionais */ }
    }
    if (this.mode()) await this.choose(this.mode()!);
  }

  async choose(mode: FulfillmentType) {
    this.mode.set(mode);
    this.searched.set(false);
    if (mode === 'Pickup') {
      this.loading.set(true);
      try { this.pickupUnits.set(await firstValueFrom(this.api.units('Pickup'))); }
      catch (e) { this.ui.error(errorMessage(e)); }
      finally { this.loading.set(false); }
    }
  }

  useSaved(a: CustomerAddress) { this.savedId.set(a.id); this.address = { ...a.address }; }
  useNew() { this.savedId.set(null); this.address = emptyAddress(); }

  async searchDelivery() {
    if (!isAddressComplete(this.address)) {
      this.ui.error(this.address.street && !this.address.number ? 'Informe o número do endereço.' : 'Preencha o endereço completo (CEP, cidade, UF, bairro, rua e número).');
      return;
    }
    this.loading.set(true);
    try {
      const list = await firstValueFrom(this.api.deliveryUnits(this.address));
      this.eligible.set(list);
      this.searched.set(true);
    } catch (e) { this.ui.error(errorMessage(e)); }
    finally { this.loading.set(false); }
  }

  async select(unit: UnitPublic) {
    const mode = this.mode()!;
    if (await this.context.select(mode, unit, mode === 'Delivery' ? { ...this.address } : null, this.savedId())) {
      await this.router.navigateByUrl('/cardapio');
    }
  }

  status(u: UnitPublic) {
    if (!u.isAcceptingOrders) return 'Não está aceitando pedidos';
    return u.isOpenNow ? 'Aberta agora' : 'Fechada no momento';
  }

  isOpen(u: UnitPublic) { return u.isOpenNow && u.isAcceptingOrders; }

  scrollTop(event: Event) {
    event.preventDefault();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

}
