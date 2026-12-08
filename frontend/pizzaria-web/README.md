# FornoHub — frontend (Angular)

Loja, operação e administração do FornoHub. Veja o [README principal](../../README.md) para a visão geral, a API e os usuários de demonstração.

```powershell
npm install
npm start          # http://localhost:4200 (proxy de /api e /hubs para http://localhost:5080)
npx ng test --watch=false
npx ng build       # saída em dist/pizzaria-web
```

## Organização

| Pasta | Conteúdo |
|---|---|
| `src/app/core` | Modelos, autenticação (JWT + refresh), interceptor, guards, SignalR, toasts/confirmação |
| `src/app/store` | Loja do cliente: unidade, cardápio, montagem de pizza/combo, carrinho, checkout, pedidos, conta |
| `src/app/auth` | Login, cadastro e recuperação de senha |
| `src/app/ops` | Fila Kanban da operação e detalhe do pedido |
| `src/app/admin` | Dashboard, unidades, catálogo, preços por unidade, combos, promoções, usuários, auditoria |
| `src/app/shared` | Shell (cabeçalho/navegação), formulário de endereço, badge de status |

Preços exibidos sempre vêm da API (`/api/v1/cart/quote`); o carrinho guarda apenas as escolhas do cliente.
