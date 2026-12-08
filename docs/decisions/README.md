# Decisões de arquitetura (resumo)

Registro curto das decisões relevantes tomadas na implementação do MVP. Cada item traz o contexto, a decisão e as consequências.

## 1. .NET 10 LTS e versões estáveis

- **Contexto:** a documentação pede versões estáveis e suportadas. O ambiente tinha o SDK 10.0.404; o .NET 11 não estava instalado e os pacotes 11.x exigem `net11.0`.
- **Decisão:** `net10.0` (LTS) com pacotes Microsoft 10.0.x fixados centralmente em `Directory.Packages.props`; Swashbuckle 10 para Swagger; Angular 22 (estável) no frontend; SQL Server 2022 no Docker.
- **Consequência:** suporte de longo prazo; atualizar exige mudar só o arquivo central de pacotes.

## 2. Monólito modular em camadas, sem repositórios genéricos

- **Decisão:** `Domain` (regras puras), `Application` (casos de uso por feature), `Infrastructure` (EF Core, gateway, e-mail) e `Api` (HTTP/SignalR). A camada de aplicação usa `IAppDbContext` com `DbSet`s diretamente, sem repositórios genéricos.
- **Por quê:** o EF Core já é Unit of Work + Repository; uma camada extra só duplicaria código num MVP. As regras críticas (status, preço de pizza, promoções, horários) ficam no domínio e são testadas isoladamente.

## 3. Uma empresa, várias unidades (não multi-tenant)

- **Decisão:** catálogo central (`Product`, `PizzaFlavor`, `Addon`, `Combo`) e tabelas por unidade (`UnitProduct`, `UnitFlavorPrice`, `UnitAddon`, `UnitCombo`) para preço/disponibilidade/visibilidade. Todo pedido tem `StoreUnitId` obrigatório.
- **Consequência:** um produto pode existir em uma unidade e não em outra, ou ter preços diferentes, sem duplicar o cadastro.

## 4. Usuário próprio com perfil único e vínculo com unidades

- **Decisão:** entidade `User` com um `UserRole` (Customer, OwnerAdmin, UnitManager, Attendant, Kitchen, Courier) e `UserStoreUnit` para os vínculos. Hash de senha com o `PasswordHasher` do ASP.NET Identity, sem adotar o Identity completo.
- **Autorização:** políticas por perfil no controller e **escopo de unidade validado no serviço** (`UnitAccessService`), lendo os vínculos do banco a cada requisição — inativar um usuário ou remover um vínculo tem efeito imediato, sem depender de claims antigas no token. OwnerAdmin acessa todas as unidades.

## 5. JWT curto + refresh token rotativo

- **Decisão:** access token de 30 min; refresh token aleatório guardado apenas como hash SHA-256, rotacionado a cada uso e revogado no logout/redefinição de senha. O token de redefinição de senha também é guardado como hash.
- **Frontend:** o interceptor tenta uma única renovação ao receber 401 e compartilha a mesma requisição entre chamadas concorrentes.

## 6. Preço sempre calculado no backend

- **Decisão:** o carrinho vive no cliente (localStorage) contendo só **escolhas** (ids, quantidades, observações). Valores exibidos vêm de `POST /cart/quote`; o checkout recalcula tudo a partir do catálogo da unidade e ignora qualquer preço enviado.
- **Regra de pizza:** `IPizzaPricingPolicy` com `HighestFlavorPricePolicy` (maior preço entre os sabores no tamanho e na unidade), permitindo trocar a política no futuro (ex.: média).
- **Bloqueios × erros:** itens inválidos geram 422 (com lista de erros); condições da unidade (fechada, não aceitando pedidos, fora da área, pedido mínimo) aparecem como `blockers` na cotação e impedem o checkout.

## 7. Promoções: uma por pedido

- **Decisão:** no máximo uma promoção por pedido. Cupom informado precisa ser válido (senão 422); sem cupom, aplica-se automaticamente a promoção sem cupom de maior desconto. Escopo opcional por unidade, categoria e produto; o desconto nunca excede o subtotal elegível.
- **Pedido mínimo da unidade** vale só para entrega; a retirada não tem mínimo.

## 8. Snapshot do pedido e componentes de combo

- **Decisão:** o pedido copia nomes, preços, sabores, adicionais, endereço, área de entrega e promoção no momento da compra. Combos viram um item pai com o preço do combo e itens filhos (`ParentItemId`, preço 0) para a cozinha ver cada componente.
- **Idempotência:** `ClientRequestId` gerado pelo frontend evita pedidos duplicados em duplo clique/retentativa.
- **Concorrência:** `ConcurrencyStamp` no pedido; alteração concorrente de status responde 409.

## 9. Máquina de status com permissões por perfil

- **Decisão:** transições explícitas em `OrderStatusMachine`, cada uma com perfis permitidos e modalidade (retirada não passa por "saiu para entrega"). `AwaitingPayment → Received` só pelo sistema, quando o pagamento online é aprovado. Pedidos com pagamento online só seguem para produção com pagamento aprovado; pagamento na entrega/retirada fica pendente sem bloquear o preparo.
- A API devolve `allowedTransitions` para o perfil atual; o frontend apenas exibe esses botões.

## 10. Pagamentos: gateway abstrato, fake e webhook idempotente

- **Decisão:** `IPaymentGateway` (criar cobrança, consultar status) + `IPaymentWebhookVerifier`. O `FakePaymentGateway` simula aprovado/recusado/pendente; a escolha do cenário pelo cliente só é aceita com `Payments:AllowSimulation=true`.
- **Webhook:** assinatura HMAC-SHA256 obrigatória; o evento é registrado com índice único (provedor, id do evento) para não ser processado duas vezes; o status **sempre** é confirmado consultando o gateway — o conteúdo do webhook nunca é confiado.
- **Fallback:** `POST /orders/{id}/payments/sync` consulta o gateway quando o webhook atrasa. Nenhum dado de cartão trafega pelo sistema.

## 11. Tempo real com SignalR e polling de reserva

- **Decisão:** hub `/hubs/orders`; os grupos (`customer:{id}`, `unit:{id}`, `units:all`) são atribuídos **pelo servidor** na conexão, a partir do banco — o cliente não escolhe grupo. Eventos: `OrderCreated`, `OrderStatusChanged`, `PaymentStatusChanged`.
- **Fallback:** a fila e o acompanhamento consultam a API periodicamente quando a conexão em tempo real não está ativa.

## 12. Convenções de persistência

- Valores monetários `decimal(10,2)`; datas em UTC; enums como texto; índices únicos filtrados; consultas divididas (split queries) para agregados com várias coleções; `ValueGeneratedNever` para ids gerados no domínio.
- **Auditoria:** interceptor do EF registra alterações de preços, disponibilidade, produtos, promoções, usuários, vínculos e unidades (sem campos de senha/token).

## 13. Testes de integração com SQLite em memória

- **Decisão:** `WebApplicationFactory` substituindo o SQL Server por SQLite em memória (`EnsureCreated`) e o relógio por `FakeTimeProvider`. Os índices filtrados usam sintaxe compatível com ambos.
- **Consequência:** testes rápidos e sem dependência externa; a compatibilidade com SQL Server foi validada com as migrations e testes manuais contra o container.

## 14. Dashboard agregado em memória

- **Decisão:** o dashboard carrega os pedidos do período/unidades autorizadas e agrega em memória, mantendo o mesmo comportamento em SQL Server e SQLite.
- **Consequência:** adequado ao volume de um MVP; para grandes volumes, mover agregações para o banco (views/consultas agrupadas).

## 15. Frontend Angular zoneless com signals

- **Decisão:** componentes standalone, signals e detecção de mudanças sem zone.js (padrão do Angular 22), rotas com lazy loading e guards por perfil. Áreas separadas: loja (`/`), operação (`/operacao`) e administração (`/admin`).
- **Atenção:** em componentes zoneless, campos comuns alterados após `await` exigem um signal ou `markForCheck()` para atualizar a tela.

## 16. Dados de demonstração

- **Decisão:** seed com duas unidades fictícias, sem endereço/contato reais, habilitado só por configuração (`Seed:DemoData`). A Unidade Centro fica aberta 24h para a demonstração funcionar em qualquer horário; a Filial tem horário comercial e folga às segundas.
