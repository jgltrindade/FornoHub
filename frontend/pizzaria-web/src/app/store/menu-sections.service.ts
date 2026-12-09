import { effect, inject, Injectable, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { UnitCatalog } from '../core/models';
import { StoreApi } from './store.api';
import { StoreContextService } from './store-context.service';

export interface MenuSection { id: string; name: string; }

/**
 * Seções do cardápio da unidade escolhida (Combos + categorias) e a seção aberta.
 * Compartilhado entre a página do cardápio e a faixa "Cardápio" do header mobile, que aparece
 * assim que o cliente escolhe a modalidade e a unidade.
 */
@Injectable({ providedIn: 'root' })
export class MenuSectionsService {
  private readonly api = inject(StoreApi);
  private readonly context = inject(StoreContextService);

  readonly sections = signal<MenuSection[]>([]);
  /** 'combos' ou o id de uma categoria. */
  readonly active = signal('');
  private unitId: string | null = null;

  constructor() {
    effect(() => {
      const unit = this.context.isReady() ? this.context.unit() : null;
      if (!unit) { this.unitId = null; this.sections.set([]); this.active.set(''); return; }
      if (unit.id === this.unitId) return;
      this.unitId = unit.id;
      this.sections.set([]);
      this.active.set('');
      firstValueFrom(this.api.catalog(unit.id))
        .then(catalog => { if (this.unitId === catalog.unit.id) this.useCatalog(catalog); })
        .catch(() => { /* a faixa some; o cardápio mostra o erro */ });
    });
  }

  /** Atualiza as seções a partir do catálogo e mantém a seção aberta, se ainda existir. */
  useCatalog(catalog: UnitCatalog) {
    const categories = catalog.categories.map(c => ({ id: c.id, name: c.name }));
    const combos = catalog.combos.length ? [{ id: 'combos', name: 'Combos' }] : [];
    // Pizzas abrem a lista; Combos vêm logo depois (mesma ordem do header mobile e das abas).
    const pizzasFirst = catalog.categories[0]?.products.some(p => p.type === 'Pizza') ?? false;
    const sections: MenuSection[] = pizzasFirst ? [categories[0], ...combos, ...categories.slice(1)] : [...combos, ...categories];
    this.sections.set(sections);
    if (!sections.some(s => s.id === this.active())) this.active.set(defaultSection(catalog));
  }
}

/** Abre nas pizzas quando a primeira categoria tem pizza; senão nos combos. */
function defaultSection(catalog: UnitCatalog) {
  const first = catalog.categories[0];
  if (first?.products.some(p => p.type === 'Pizza')) return first.id;
  return catalog.combos.length ? 'combos' : first?.id ?? '';
}
