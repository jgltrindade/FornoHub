import { Component, inject } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AuthService } from '../core/auth.service';

@Component({
  selector: 'app-admin-layout',
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  template: `
    <div class="admin">
      <nav class="side" aria-label="Administração">
        <p class="eyebrow">Administração</p>
        <a routerLink="dashboard" routerLinkActive="active">Dashboard</a>
        <a routerLink="unidades" routerLinkActive="active">Unidades</a>
        <a routerLink="cardapio" routerLinkActive="active">Categorias, tamanhos e adicionais</a>
        <a routerLink="produtos" routerLinkActive="active">Produtos e sabores</a>
        <a routerLink="combos" routerLinkActive="active">Combos</a>
        @if (auth.isAdmin()) {
          <a routerLink="promocoes" routerLinkActive="active">Promoções</a>
          <a routerLink="usuarios" routerLinkActive="active">Usuários</a>
          <a routerLink="auditoria" routerLinkActive="active">Auditoria</a>
        }
      </nav>
      <div class="content theme-light stack">
        <router-outlet />
      </div>
    </div>
  `,
  styles: `
    .admin { max-width: 1440px; margin: 1rem auto 0; padding: 0 1rem 2rem; display: flex; gap: 1rem; align-items: flex-start; }
    .side { flex: 0 0 250px; position: sticky; top: 6rem; display: flex; flex-direction: column; gap: .2rem; padding: 1rem .75rem; border-radius: 24px; background: #1b1714; border: 1px solid #3a322c; }
    .side .eyebrow { padding: 0 .6rem .5rem; }
    .side a { padding: .7rem .8rem; border-radius: 14px; color: #d9cfc5; text-decoration: none; font-weight: 500; }
    .side a:hover { background: #26201c; color: var(--flour); }
    .side a.active { background: var(--flour); color: var(--coal); font-weight: 700; }
    .content { flex: 1 1 auto; min-width: 0; padding: 1.75rem; border-radius: 28px; gap: 1rem; }
    @media (max-width: 900px) {
      .admin { flex-direction: column; align-items: stretch; }
      .side { position: static; flex-basis: auto; flex-direction: row; overflow-x: auto; }
      .side .eyebrow { display: none; }
      .side a { white-space: nowrap; }
      .content { padding: 1.1rem; }
    }
  `
})
export class AdminLayout {
  protected readonly auth = inject(AuthService);
}
