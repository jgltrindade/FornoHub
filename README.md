[![FornoHub — do forno direto pra sua mesa](docs/cover/cover.png)](https://jgltrindade.github.io/FornoHub/)

# FornoHub — Pedidos online para pizzaria com várias unidades

MVP de um sistema de pedidos e gestão para **uma empresa com várias unidades** (matriz e filiais). Não é multiempresa (SaaS): há um catálogo central, e cada unidade define preço, disponibilidade, horários, área de entrega, taxas e formas de pagamento.

- **Backend:** ASP.NET Core 10 (Web API), EF Core 10 + SQL Server, JWT, SignalR, Swagger/OpenAPI.
- **Frontend:** Angular 22 (standalone, signals, zoneless), responsivo e mobile-first, com áreas separadas de **loja**, **operação** e **administração**.
- **Testes:** xUnit (unidade e integração com `WebApplicationFactory`) e Vitest (Angular).

> Projeto demonstrativo. As unidades, endereços, telefones e usuários do seed são **fictícios**. Nenhum dado de cartão é coletado ou armazenado: o pagamento online usa um gateway **simulado**.

## Demonstração online (GitHub Pages)

**https://jgltrindade.github.io/FornoHub/** — o frontend publicado em modo demonstração, sem servidor: o build `demo`
(`ng build --configuration production,demo`) troca `core/demo-mode.ts` por `core/demo-mode.pages.ts`, que liga um backend
simulado no navegador (`src/app/demo/`). Ele reproduz as regras da API (catálogo por unidade, preço da pizza pelo sabor mais
caro, promoções, áreas de entrega, máquina de estados do pedido, pagamento simulado e permissões por perfil/unidade) e guarda
os dados no `localStorage`. Pedidos feitos como cliente avançam sozinhos a cada ~20 s para mostrar o acompanhamento ao vivo.
A tela **Entrar** tem atalhos para as contas de teste, e o aviso no topo permite restaurar os dados iniciais.

O deploy é feito pelo workflow `.github/workflows/deploy-pages.yml` a cada push na `main` que altere o frontend.

**Imagens:** as fotos de forno, lenha e tijolos são do [Pexels](https://www.pexels.com/license/) (uso livre); as fotos de
pizza foram geradas por IA para este projeto.

---

## Estrutura

```
/src
  Pizzaria.Domain          Entidades, regras de negócio (máquina de status, regra de preço de pizza, promoções, horários)
  Pizzaria.Application     Casos de uso por feature, DTOs, validação, cotação/checkout, pagamentos, autorização por unidade
  Pizzaria.Infrastructure  EF Core (DbContext, migrations, seed, auditoria), hash de senha, gateway de pagamento fake, e-mail de dev
  Pizzaria.Api             Controllers REST, JWT, SignalR (OrdersHub), tratamento global de erros, Swagger
/frontend/pizzaria-web     Angular: loja (cliente), operação (Kanban) e administração
/tests
  Pizzaria.UnitTests        Regras de domínio
  Pizzaria.IntegrationTests API completa sobre SQLite em memória + SignalR
/docs                       Documentação técnica original, prompt e decisões (docs/decisions)
```

## Pré-requisitos

| Ferramenta | Versão usada |
|---|---|
| .NET SDK | 10.0 (LTS) — testado com 10.0.404 |
| Node.js | 22 LTS ou superior (testado com 26.x) e npm |
| Docker | Para subir o SQL Server local (ou um SQL Server 2019+ acessível) |

A ferramenta `dotnet-ef` está fixada em `dotnet-tools.json` (`dotnet tool restore`).

## Como executar localmente

1. **Banco de dados (SQL Server em Docker)**

   ```powershell
   docker compose up -d
   ```

   Sobe o SQL Server 2022 em `localhost,14333` (usuário `sa`, senha definida por `MSSQL_SA_PASSWORD`; o padrão de desenvolvimento está em `.env.example`).

2. **API**

   ```powershell
   dotnet run --project src/Pizzaria.Api --launch-profile http
   ```

   Em `Development`, a API aplica as migrations e cria os dados de demonstração automaticamente (`Database:MigrateOnStartup` e `Seed:DemoData` em `appsettings.Development.json`).

   - API: http://localhost:5080
   - Swagger: http://localhost:5080/swagger
   - Health check: http://localhost:5080/health
   - SignalR: `/hubs/orders`

3. **Frontend**

   ```powershell
   cd frontend/pizzaria-web
   npm install
   npm start
   ```

   Acesse http://localhost:4200. O `proxy.conf.json` encaminha `/api` e `/hubs` para a API em `localhost:5080`.

### Aplicar migrations manualmente (opcional)

```powershell
dotnet tool restore
dotnet ef database update --project src/Pizzaria.Infrastructure --startup-project src/Pizzaria.Api
```

## Usuários de demonstração (somente ambiente local)

Todos com a senha `Demo@12345`, criada pelo seed **apenas** quando `Seed:DemoData=true`. Nunca habilite o seed de demonstração em produção.

| E-mail | Perfil | Unidades |
|---|---|---|
| admin@fornohub.local | Administrador (OwnerAdmin) | todas |
| gerente.centro@fornohub.local | Gerente | Unidade Centro |
| atendente.centro@fornohub.local | Atendente | Unidade Centro |
| cozinha.centro@fornohub.local | Cozinha | Unidade Centro |
| entregador.centro@fornohub.local | Entregador | Unidade Centro |
| gerente.filial@fornohub.local | Gerente | Unidade Filial |
| atendente.filial@fornohub.local | Atendente | Unidade Filial |
| cozinha.filial@fornohub.local | Cozinha | Unidade Filial |
| cliente@fornohub.local | Cliente (com endereço salvo) | — |
| cliente2@fornohub.local | Cliente | — |

Dados de exemplo: Unidade Centro (aberta 24h para facilitar a demonstração, todas as formas de pagamento) e Unidade Filial (11h–23h, fechada às segundas, sem cartão na entrega, preços ~10% maiores). Cupom `BEMVINDO10` (10%, pedido mínimo R$ 50), promoção automática "Bebidas 15% na Filial" e cupom expirado `NATAL2025`. As lojas são fictícias, mas ficam em ruas reais do centro de Florianópolis, e o CEP é consultado no [ViaCEP](https://viacep.com.br) (endereço preenchido automaticamente). Áreas de entrega: Unidade Centro atende Centro (CEPs `88010-000` a `88015-999`), José Mendes e Agronômica; Unidade Filial atende Trindade (`88036-xxx`) e Agronômica. Para testar: `88010-001` (Centro), `88025-053` (Agronômica, as duas unidades), `88036-002` (Trindade) e `88062-000` (Lagoa da Conceição, fora da área).

## Variáveis de ambiente

A API lê configurações de `appsettings*.json` e de variáveis de ambiente (separador `__`). Veja `.env.example`.

| Variável | Descrição |
|---|---|
| `ConnectionStrings__Default` | Connection string do SQL Server |
| `Jwt__SigningKey` | Chave HMAC do JWT (**obrigatória**, ≥ 32 bytes; a API não inicia sem ela. O valor de `appsettings.Development.json` serve só para desenvolvimento) |
| `Jwt__Issuer`, `Jwt__Audience`, `Jwt__AccessTokenMinutes` | Parâmetros do token de acesso |
| `Auth__RefreshTokenDays`, `Auth__PasswordResetMinutes` | Validade do refresh token e do link de redefinição de senha |
| `Payments__AllowSimulation` | Permite ao cliente escolher o cenário do gateway fake (aprovado/recusado/pendente). Somente dev/demo |
| `Payments__Fake__WebhookSecret` | Segredo HMAC usado para assinar/validar o webhook do gateway fake |
| `Payments__Fake__DefaultScenario` | Cenário padrão do gateway fake (`approved`, `rejected`, `pending`) |
| `Cors__AllowedOrigins__0..n` | Origens permitidas para o frontend |
| `Database__MigrateOnStartup` | Aplica migrations ao iniciar |
| `Seed__DemoData` | Cria dados fictícios de demonstração |
| `Http__UseHttpsRedirection` | Redireciona para HTTPS (desligado no perfil http local) |
| `MSSQL_SA_PASSWORD` | Senha do SQL Server no `docker-compose.yml` |

## Testes

```powershell
dotnet test
```

```powershell
cd frontend/pizzaria-web
npx ng test --watch=false
```

Resultados na última execução: **29** testes de unidade, **33** de integração e **7** do Angular — todos passando.

### Cobertura dos testes de aceitação exigidos

| # | Cenário | Teste |
|---|---|---|
| 1 | Administrador consulta as duas unidades | `UnitScopeAuthorizationTests.Admin_can_query_both_units` |
| 2 | Funcionário do Centro não acessa pedidos da Filial | `UnitScopeAuthorizationTests.Centro_employee_cannot_access_filial_orders` |
| 3 | Produto disponível em uma unidade e indisponível na outra | `CatalogByUnitTests.Catalog_depends_on_selected_unit_and_availability`, `Unavailable_toggle_removes_item_without_deleting_it` |
| 4 | Mesmo produto com preços diferentes por unidade | `CatalogByUnitTests.Same_product_has_different_prices_per_unit` |
| 5 | Catálogo depende da unidade selecionada | `CatalogByUnitTests.Catalog_depends_on_selected_unit_and_availability` |
| 6 | Carrinho não mistura unidades | `CatalogByUnitTests.Cart_cannot_contain_items_from_another_unit` (backend) e `cart.store.spec.ts` (frontend) |
| 7 | Trocar a unidade limpa o carrinho somente após confirmação | `cart.store.spec.ts` |
| 8 | Endereço fora da área bloqueia checkout de entrega | `CheckoutTests.Address_outside_delivery_area_blocks_delivery_checkout` |
| 9 | Limite de sabores do tamanho | `CheckoutTests.Flavor_limit_of_size_is_enforced`, `PizzaPricingTests` |
| 10 | Pizza de dois sabores usa o maior preço | `CheckoutTests.Two_flavor_pizza_uses_highest_price_rule`, `PizzaPricingTests` |
| 11 | Promoção expirada/não aplicável rejeitada no backend | `CheckoutTests.Expired_or_inapplicable_coupon_is_rejected_by_backend`, `PromotionTests` |
| 12 | Alteração de preço não altera o snapshot do pedido | `CheckoutTests.Price_change_after_purchase_does_not_change_order_snapshot` |
| 13 | Pagamento aprovado segue o fluxo online | `PaymentTests.Approved_simulated_payment_moves_online_order_forward` |
| 14 | Pagamento recusado não libera produção | `PaymentTests.Rejected_simulated_payment_does_not_release_production` |
| 15 | Pagamento na entrega pendente não bloqueia preparo | `PaymentTests.Pay_on_site_keeps_payment_pending_without_blocking_preparation` |
| 16 | Reprocessar o mesmo webhook não duplica | `PaymentTests.Reprocessing_same_webhook_event_does_not_duplicate_update` |
| 17 | Cliente não consulta pedido de outro cliente | `UnitScopeAuthorizationTests.Customer_cannot_view_another_customers_order` |
| 18 | Status refletido no painel e no acompanhamento | `RealtimeTests.Status_update_reaches_unit_panel_and_customer_tracking_only` |

## Principais endpoints (v1)

Documentação completa e interativa no Swagger (botão **Authorize** aceita o JWT).

| Área | Endpoints |
|---|---|
| Autenticação | `POST /api/v1/auth/register`, `login`, `refresh`, `logout`, `forgot-password`, `reset-password`; `GET /api/v1/auth/me` |
| Loja | `GET /api/v1/units?fulfillment=`, `GET /api/v1/units/{id}/catalog`, `POST /api/v1/units/delivery-eligibility`, `POST /api/v1/cart/quote` |
| Pedidos | `POST /api/v1/orders` (checkout idempotente), `GET /api/v1/orders` (equipe, filtros), `GET /api/v1/orders/{id}`, `POST /api/v1/orders/{id}/status`, `POST /api/v1/orders/{id}/payments` (nova tentativa), `.../payments/sync`, `.../payments/confirm-on-site` |
| Cliente | `PUT /api/v1/me/profile`, `GET/POST/PUT/DELETE /api/v1/me/addresses`, `GET /api/v1/me/orders` |
| Webhooks | `POST /api/v1/payments/webhooks/{provider}` (assinatura HMAC, idempotente) |
| Administração | `/api/v1/admin/units` (+ `settings`, `hours`, `delivery-areas`), `/categories`, `/products` (+ `units/{unitId}`, `addons`), `/pizza-sizes`, `/pizza-flavors` (+ `prices`), `/addons`, `/combos`, `/promotions`, `/users`, `/dashboard`, `/audit-logs` |
| Desenvolvimento | `GET /api/v1/dev/mailbox` (e-mails de redefinição de senha), `POST /api/v1/dev/fake-payments/{externalId}/resolve` (simula a decisão do provedor e envia o webhook assinado). Respondem 404 fora de Development/Testing |

## Funcionalidades

### Concluídas

- **Unidades:** cadastro, ativação, aceitação de pedidos, entrega/retirada, taxa e pedido mínimo, tempos estimados, formas de pagamento, horários por dia (inclusive madrugada e 24h, por fuso da unidade) e áreas de entrega por faixa de CEP e/ou bairro com taxa/mínimo próprios.
- **Catálogo central** com preço, disponibilidade e visibilidade por unidade: categorias, produtos simples, pizzas (tamanhos com limite de sabores, sabores com matriz de preço unidade × tamanho), adicionais com preço por unidade, combos com preço local opcional.
- **Loja:** escolha de entrega/retirada, unidades elegíveis por endereço, cardápio da unidade, montagem de pizza com preço cotado pelo backend, combos com escolha de sabores, carrinho vinculado a uma unidade com troca confirmada, cupom, bloqueios (fechada, fora da área, pedido mínimo), checkout idempotente, acompanhamento em tempo real com fallback por polling, nova tentativa de pagamento, cancelamento antes da confirmação, endereços salvos, perfil, cadastro, login e recuperação de senha.
- **Pedidos:** snapshot completo (preços, sabores, adicionais, componentes de combo, endereço, promoção), máquina de status com permissões por perfil e histórico com autor.
- **Pagamentos:** `IPaymentGateway` + gateway fake (aprovado/recusado/pendente), webhook com assinatura HMAC e idempotência por evento, consulta ativa ao gateway, pagamento na entrega/retirada com confirmação pela equipe.
- **Operação:** fila Kanban por unidade com filtros de data, código e status; ações rápidas por perfil; detalhe com itens, pagamento e histórico; atualização via SignalR com polling de reserva.
- **Administração:** dashboard (consolidado ou por unidade, período), unidades, categorias, tamanhos, adicionais, produtos, sabores e preços, combos, promoções, usuários e vínculos com unidades, trilha de auditoria. Ações destrutivas pedem confirmação.
- **Segurança:** JWT com refresh token rotativo (armazenado como hash), senhas com `PasswordHasher` do ASP.NET Identity, escopo de unidade validado no backend em toda consulta/alteração, rate limiting em autenticação e webhooks, ProblemDetails padronizado, auditoria de alterações sensíveis.

### Pendentes / fora do escopo do MVP

- Integração com um gateway de pagamento real (há a interface e o webhook prontos; falta o adaptador do provedor escolhido).
- Envio real de e-mails (em dev os e-mails ficam em `/api/v1/dev/mailbox`; fora de dev é preciso implementar `IAccountEmailSender` com um provedor SMTP/API).
- Geolocalização/raio de entrega por distância (hoje: faixa de CEP e bairro) e consulta de CEP.
- Upload de imagens (o catálogo aceita URL de imagem).
- Impressão de comanda, notificações push/sonoras na fila e gestão de entregadores/rotas.
- Relatórios exportáveis e agregações do dashboard no banco para grandes volumes (hoje agregam em memória por período).
- Testes end-to-end automatizados do frontend (o fluxo principal foi validado manualmente no navegador).
- Pipeline de CI/CD e configuração de produção (HTTPS, segredos em cofre, observabilidade).

## Decisões de arquitetura

Resumo em [`docs/decisions/README.md`](docs/decisions/README.md).
