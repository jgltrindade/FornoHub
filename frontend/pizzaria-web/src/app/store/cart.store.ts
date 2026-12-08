import { computed, Injectable, signal } from '@angular/core';
import { CartItemRequest } from '../core/models';
import { newId } from '../core/util';

/** Linha do carrinho: somente escolhas do cliente. Preços exibidos vêm da cotação do backend. */
export interface CartLine extends CartItemRequest {
  key: string;
  label: string;
  detail: string;
}

interface CartState { unitId: string | null; lines: CartLine[]; couponCode: string | null; }

const STORAGE_KEY = 'fornohub.cart';

/**
 * Carrinho vinculado a uma única unidade (RN-008). Itens de outra unidade são recusados e a troca de
 * unidade só limpa o carrinho após confirmação explícita (RN-021).
 */
@Injectable({ providedIn: 'root' })
export class CartStore {
  private readonly state = signal<CartState>(this.load());

  readonly unitId = computed(() => this.state().unitId);
  readonly lines = computed(() => this.state().lines);
  readonly couponCode = computed(() => this.state().couponCode);
  readonly count = computed(() => this.state().lines.reduce((sum, l) => sum + l.quantity, 0));
  readonly isEmpty = computed(() => this.state().lines.length === 0);

  /** Adiciona um item; retorna false se o carrinho pertencer a outra unidade. */
  add(unitId: string, item: Omit<CartLine, 'key'>): boolean {
    const current = this.state();
    if (current.unitId && current.unitId !== unitId && current.lines.length > 0) return false;
    this.update({ ...current, unitId, lines: [...current.lines, { ...item, key: newId() }] });
    return true;
  }

  setQuantity(key: string, quantity: number) {
    const q = Math.max(1, Math.min(50, Math.floor(quantity)));
    this.update({ ...this.state(), lines: this.state().lines.map(l => (l.key === key ? { ...l, quantity: q } : l)) });
  }

  remove(key: string) {
    this.update({ ...this.state(), lines: this.state().lines.filter(l => l.key !== key) });
  }

  setCoupon(code: string | null) {
    this.update({ ...this.state(), couponCode: code?.trim() ? code.trim().toUpperCase() : null });
  }

  clear() {
    this.update({ unitId: this.state().unitId, lines: [], couponCode: null });
  }

  /**
   * Troca a unidade do carrinho. Com itens de outra unidade, pede confirmação; se negada, nada muda.
   * Retorna true quando a unidade foi alterada (e o carrinho limpo, se necessário).
   */
  async changeUnit(unitId: string, confirm: () => Promise<boolean>): Promise<boolean> {
    const current = this.state();
    if (current.unitId === unitId) return true;
    if (current.lines.length > 0 && !(await confirm())) return false;
    this.update({ unitId, lines: [], couponCode: null });
    return true;
  }

  toItems(): CartItemRequest[] {
    return this.state().lines.map(({ key: _key, label: _label, detail: _detail, ...item }) => item);
  }

  private update(state: CartState) {
    this.state.set(state);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }

  private load(): CartState {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) return JSON.parse(raw) as CartState;
    } catch { /* ignora estado corrompido */ }
    return { unitId: null, lines: [], couponCode: null };
  }
}
