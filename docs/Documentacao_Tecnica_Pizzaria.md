# Sistema de Pedidos e Gestão para Pizzaria

**Documento:** Especificação funcional e técnica  
**Versão:** 1.0  
**Data:** 30 de novembro de 2026  
**Status:** Proposta base para desenvolvimento do MVP

---

## 1. Visão geral

O projeto consiste em um sistema web de vendas e gestão desenvolvido sob encomenda para uma única empresa do ramo de pizzarias. A empresa poderá operar uma ou mais unidades físicas (por exemplo, uma matriz no Centro e uma filial em outro bairro), utilizando uma única aplicação e um único painel administrativo.

O sistema terá dois ambientes principais:

- **Loja virtual:** permite que clientes consultem o cardápio, escolham uma unidade, personalizem pizzas, montem o carrinho, finalizem pedidos, efetuem ou simulem pagamentos e acompanhem o andamento.
- **Painel administrativo/operacional:** permite que proprietários e funcionários administrem unidades, cardápio, sabores, tamanhos, adicionais, produtos, combos, promoções, pedidos e configurações operacionais.

A solução será um **monólito modular**, com uma única API e um banco de dados central. Não será um SaaS, marketplace ou plataforma multi-tenant. Existe uma única empresa proprietária; as unidades são filiais dessa mesma empresa e não clientes independentes da plataforma.

### 1.1 Objetivos

1. Facilitar a compra de pizzas e outros produtos pelo cliente.
2. Centralizar a operação das unidades em um único sistema.
3. Permitir que cada unidade tenha disponibilidade, preços e regras operacionais próprios quando necessário.
4. Simplificar o cadastro e a manutenção do cardápio por usuários não técnicos.
5. Dar visibilidade do status dos pedidos ao cliente e à equipe da pizzaria.
6. Preparar a integração com um provedor real de pagamento sem exigir sua implementação integral no MVP.

### 1.2 Premissas e decisões adotadas

- Uma única empresa administrará o sistema.
- A empresa poderá cadastrar várias unidades.
- Haverá um painel administrativo central, com visão consolidada e filtros por unidade.
- O catálogo será centralizado; a associação de produtos e sabores às unidades definirá onde estão disponíveis.
- Preços, disponibilidade, horário, taxa e área de entrega poderão variar por unidade.
- Cada pedido será obrigatoriamente vinculado a uma unidade.
- O cliente fará um pedido por unidade. Não será possível misturar itens de unidades diferentes no mesmo carrinho.
- A escolha de pagamento será preparada para um gateway externo. No MVP, será utilizado um gateway simulado.
- O sistema deverá ser responsivo para celular e desktop.

## 2. Escopo do produto

### 2.1 Incluído no MVP

- Cadastro e autenticação de clientes e funcionários.
- Cadastro, edição, ativação e inativação de unidades.
- Configuração de horários, contato, endereço, modalidades de atendimento e parâmetros de entrega por unidade.
- Cadastro de categorias e produtos.
- Cadastro de sabores e tamanhos de pizza, com preço por tamanho e unidade.
- Cadastro de adicionais e associações com produtos ou pizzas.
- Configuração da disponibilidade de produtos por unidade.
- Criação de combos e promoções simples, globais ou restritos a unidades selecionadas.
- Seleção da unidade pelo cliente.
- Catálogo filtrado pela unidade selecionada.
- Carrinho, cálculo de subtotal, entrega e descontos.
- Checkout com endereço, retirada ou entrega e forma de pagamento.
- Criação e gestão de pedidos.
- Atualização de status e acompanhamento pelo cliente.
- Simulação de pagamento aprovado, recusado ou pendente.
- Histórico de pedidos e histórico de status.
- Painel administrativo com filtros e permissões por unidade.
- Atualização em tempo real dos pedidos por SignalR.

### 2.2 Fora do MVP (possíveis evoluções)

- Controle completo de estoque e ficha técnica de ingredientes.
- Integração com entregadores, roteirização ou rastreamento GPS.
- Emissão de NFC-e ou integração fiscal.
- Programa de fidelidade, pontos e cashback.
- Aplicativo móvel nativo.
- Agendamento de pedidos para data futura.
- Gestão de compras e fornecedores.
- Integração com marketplaces externos.
- Multi-tenant ou comercialização do sistema para outras empresas.
- Relatórios contábeis ou financeiros avançados.

Esses itens não devem atrasar a entrega do MVP. A arquitetura pode permitir sua inclusão futura, sem implementá-los antecipadamente.

## 3. Perfis de usuário e permissões

| Perfil | Responsabilidades e permissões |
|---|---|
| Cliente | Criar conta, manter dados e endereços, consultar cardápio, comprar e acompanhar seus próprios pedidos. |
| Proprietário/Administrador | Acesso global a todas as unidades, usuários, catálogo, preços, promoções, pedidos e configurações. |
| Gerente de unidade | Administrar a unidade autorizada, cardápio local, disponibilidade, pedidos e configurações operacionais permitidas. |
| Atendente | Consultar e registrar pedidos, atualizar etapas permitidas e atender clientes na(s) unidade(s) autorizada(s). |
| Cozinha | Visualizar fila de produção e atualizar pedidos entre preparação e pronto. |
| Entregador (opcional no MVP) | Consultar pedidos destinados à entrega e marcar saída/entrega, limitado à unidade atribuída. |

A autorização deve ser aplicada no backend. Não basta ocultar telas ou botões no Angular. Um funcionário vinculado a uma unidade não pode consultar nem alterar pedidos de outra unidade alterando manualmente uma URL ou identificador.

## 4. Requisitos funcionais

### 4.1 Unidades

- **RF-001:** O administrador poderá cadastrar, editar, ativar e inativar unidades.
- **RF-002:** Cada unidade deverá possuir nome, endereço, telefone, identificação e status operacional.
- **RF-003:** Cada unidade poderá configurar horários de funcionamento por dia da semana.
- **RF-004:** Cada unidade poderá habilitar ou desabilitar entrega e retirada.
- **RF-005:** Cada unidade poderá configurar taxa de entrega, pedido mínimo e tempo estimado de preparo.
- **RF-006:** Cada unidade poderá cadastrar áreas de entrega, inicialmente por bairro e/ou faixa de CEP, associadas a uma taxa.
- **RF-007:** O administrador poderá visualizar dados de forma consolidada ou filtrar por unidade.
- **RF-008:** O administrador poderá associar usuários a uma ou mais unidades e atribuir seus perfis.

### 4.2 Cardápio e produtos

- **RF-009:** O administrador poderá criar categorias e produtos.
- **RF-010:** Cada produto poderá conter nome, descrição, imagem, categoria, tipo, status e informações de exibição.
- **RF-011:** O administrador poderá associar um produto a uma ou mais unidades.
- **RF-012:** O preço e a disponibilidade de um produto poderão ser configurados por unidade.
- **RF-013:** O administrador poderá cadastrar sabores, ingredientes, tamanhos e adicionais de pizza.
- **RF-014:** O preço de um sabor poderá variar conforme tamanho e unidade.
- **RF-015:** O cliente poderá escolher o tamanho e os sabores permitidos, respeitando os limites configurados.
- **RF-016:** O cliente poderá adicionar adicionais quando disponíveis para a combinação escolhida.
- **RF-017:** O cliente poderá visualizar somente itens ativos e disponíveis na unidade selecionada.
- **RF-018:** O administrador poderá ativar ou desativar temporariamente a disponibilidade de um item em uma unidade, sem excluí-lo do catálogo.

### 4.3 Combos e promoções

- **RF-019:** O administrador poderá criar combos com nome, descrição, imagem, validade, preço e itens componentes.
- **RF-020:** Combos poderão ser disponibilizados globalmente ou apenas em unidades selecionadas.
- **RF-021:** Um combo poderá conter produtos e uma opção de pizza configurável, respeitando tamanhos e sabores autorizados.
- **RF-022:** O administrador poderá criar promoções por percentual ou valor fixo, com período de validade e condições básicas.
- **RF-023:** Promoções e cupons poderão ser limitados a produtos, categorias, valor mínimo e/ou unidades selecionadas.
- **RF-024:** O backend deverá validar novamente todas as regras e condições promocionais no checkout.

### 4.4 Cliente e carrinho

- **RF-025:** O cliente poderá criar conta, autenticar-se e recuperar acesso por fluxo seguro.
- **RF-026:** O cliente poderá cadastrar e editar seus endereços.
- **RF-027:** Antes de montar o pedido, o cliente deverá selecionar uma unidade ou informar os dados necessários para determinar as unidades elegíveis.
- **RF-028:** Para retirada, o cliente deverá selecionar uma unidade que ofereça essa modalidade.
- **RF-029:** Para entrega, o sistema deverá validar se o endereço está dentro da área atendida pela unidade.
- **RF-030:** Se mais de uma unidade atender ao endereço, o cliente poderá selecionar uma das opções elegíveis.
- **RF-031:** O carrinho deverá estar vinculado a uma única unidade.
- **RF-032:** O sistema deverá impedir a inclusão de produtos pertencentes a outra unidade no mesmo carrinho.
- **RF-033:** Ao trocar a unidade, o sistema deverá avisar que o carrinho atual será limpo ou exigir que o cliente conclua/cancele o carrinho anterior.
- **RF-034:** O cliente poderá alterar quantidades e remover itens do carrinho.

### 4.5 Pedidos e checkout

- **RF-035:** O cliente poderá escolher entrega ou retirada, quando oferecido pela unidade.
- **RF-036:** No checkout, o sistema deverá apresentar resumo dos itens, adicionais, descontos, taxa de entrega e total.
- **RF-037:** O backend deverá recalcular preços, disponibilidade, taxas e descontos antes de criar o pedido.
- **RF-038:** O cliente poderá informar observações gerais e observações por item.
- **RF-039:** O pedido deverá registrar a unidade, cliente, modalidade, endereço ou dados de retirada, itens, valores e forma de pagamento.
- **RF-040:** O sistema deverá armazenar snapshots de nomes, descrições relevantes e preços dos itens no momento da compra, preservando o histórico mesmo após alterações no catálogo.
- **RF-041:** A equipe poderá visualizar e filtrar pedidos por unidade, data e status.
- **RF-042:** Usuários autorizados poderão avançar ou cancelar pedidos conforme as transições permitidas.
- **RF-043:** O sistema deverá registrar data, usuário e status anterior/novo em cada mudança de status.
- **RF-044:** O cliente poderá consultar o status atual e o histórico dos próprios pedidos.

### 4.6 Pagamentos

- **RF-045:** O checkout deverá permitir formas de pagamento habilitadas pela unidade.
- **RF-046:** O MVP deverá utilizar um provedor simulado que permita testar aprovação, recusa e pendência.
- **RF-047:** A camada de aplicação deverá utilizar uma interface de gateway, permitindo substituir o provedor simulado por um gateway real.
- **RF-048:** O sistema deverá registrar identificador interno, provedor, identificador externo, valor, método e status do pagamento.
- **RF-049:** O backend deverá disponibilizar um ponto de entrada para webhooks do gateway, ainda que o processamento real seja implementado na etapa de integração.
- **RF-050:** Notificações de pagamento deverão ser processadas de forma idempotente, evitando aprovações duplicadas.

### 4.7 Atualizações e acompanhamento

- **RF-051:** O cliente autenticado poderá receber atualizações em tempo real dos próprios pedidos.
- **RF-052:** O painel operacional poderá receber novos pedidos e atualizações de status em tempo real.
- **RF-053:** O sistema deverá manter uma consulta REST como alternativa caso a conexão em tempo real esteja indisponível.

## 5. Requisitos não funcionais

| ID | Requisito |
|---|---|
| RNF-001 | Interface responsiva, priorizando a experiência mobile do cliente. |
| RNF-002 | API documentada com OpenAPI/Swagger em ambiente de desenvolvimento. |
| RNF-003 | Senhas armazenadas com algoritmo apropriado de hash; nunca em texto puro. |
| RNF-004 | Autorização baseada em perfil e escopo de unidade, validada no backend. |
| RNF-005 | Validação de entrada, tratamento centralizado de erros e mensagens consistentes. |
| RNF-006 | Logs estruturados sem registrar senhas, tokens, dados completos de cartão ou segredos. |
| RNF-007 | Segredos e strings de conexão configurados por variáveis de ambiente ou mecanismo seguro. |
| RNF-008 | Operações críticas, como criação de pedido e confirmação de pagamento, devem ser transacionais e idempotentes quando aplicável. |
| RNF-009 | Cobertura de testes unitários para regras de preço, unidade, promoção e transições de status. |
| RNF-010 | Testes de integração para persistência, checkout, autorização e pagamentos simulados. |
| RNF-011 | Banco de dados com migrations versionadas e estratégia de backup. |
| RNF-012 | Aplicação preparada para HTTPS em qualquer ambiente publicado. |
| RNF-013 | A aplicação deve continuar utilizável caso SignalR esteja indisponível, recorrendo à consulta REST. |
| RNF-014 | A solução deve observar os princípios aplicáveis da LGPD, coletando apenas os dados necessários e permitindo correção/eliminação quando legalmente cabível. |

## 6. Regras de negócio

- **RN-001 — Empresa única:** o sistema atende uma única empresa. Não implementar tenant, assinatura ou isolamento entre empresas distintas.
- **RN-002 — Unidade obrigatória:** toda operação de pedido deve possuir `StoreUnitId` válido.
- **RN-003 — Unidade ativa:** unidades inativas não podem receber novos pedidos.
- **RN-004 — Catálogo central:** categorias, produtos e sabores são cadastrados centralmente e associados às unidades em que podem ser vendidos.
- **RN-005 — Configuração local:** preço, disponibilidade, horário, taxa e área de entrega podem variar por unidade.
- **RN-006 — Preço de compra:** o preço final é calculado no backend; valores enviados pelo navegador são apenas referências e nunca são confiáveis.
- **RN-007 — Snapshot:** dados comerciais do item e do pedido são preservados no momento da compra.
- **RN-008 — Carrinho de uma unidade:** não é permitido misturar itens de unidades diferentes.
- **RN-009 — Área de entrega:** um pedido de entrega só pode ser criado se o endereço estiver atendido pela unidade selecionada.
- **RN-010 — Retirada:** a modalidade de retirada só pode ser selecionada em unidade que a ofereça.
- **RN-011 — Horário:** o sistema deve validar o horário de funcionamento e a aceitação de pedidos antes de finalizar o checkout.
- **RN-012 — Pizzas com vários sabores:** cada tamanho define a quantidade máxima de sabores selecionáveis.
- **RN-013 — Regra de preço de sabores:** a regra inicial recomendada é cobrar o maior preço entre os sabores selecionados para o tamanho escolhido. A regra deverá ficar centralizada e documentada para poder ser alterada caso a pizzaria adote outra política.
- **RN-014 — Promoções:** promoções não podem reduzir o total abaixo de zero e devem ser validadas no backend.
- **RN-015 — Combos:** o preço do combo é aplicado conforme sua configuração; os itens componentes e suas quantidades devem constar no pedido.
- **RN-016 — Pagamento online:** o pedido só avança para a etapa de recebimento/produção quando o pagamento exigido for confirmado pelo backend/gateway.
- **RN-017 — Pagamento na entrega/retirada:** quando permitido, o pedido pode ser recebido com pagamento pendente, registrando método e momento esperado do pagamento.
- **RN-018 — Status separado do pagamento:** status do pedido e status do pagamento são conceitos independentes.
- **RN-019 — Cancelamento:** cancelamentos devem respeitar as permissões e o estágio do pedido; qualquer estorno real depende do provedor de pagamento.
- **RN-020 — Escopo de funcionários:** funcionários só podem acessar unidades às quais foram vinculados, salvo proprietário/administrador global.
- **RN-021 — Troca de unidade:** alterar a unidade no carrinho exige confirmação e invalida os itens e preços carregados anteriormente.

## 7. Fluxos principais

### 7.1 Compra pelo cliente

1. O cliente acessa a loja virtual.
2. Seleciona entrega ou retirada.
3. Seleciona uma unidade ou informa seu endereço para encontrar unidades elegíveis.
4. O sistema apresenta apenas o cardápio e os preços daquela unidade.
5. O cliente escolhe pizzas, tamanhos, sabores, adicionais e outros produtos.
6. O cliente adiciona os itens ao carrinho, que fica vinculado à unidade.
7. No checkout, informa endereço/retirada, dados de contato, observações e forma de pagamento.
8. O backend revalida unidade, horário, disponibilidade, preços, taxa e promoção.
9. O pedido é criado e o pagamento é iniciado quando necessário.
10. O pedido passa a ser acompanhado pelo cliente e pela operação da unidade.

### 7.2 Seleção de unidade para entrega

- O cliente informa CEP/bairro/endereço.
- O backend consulta áreas de entrega ativas.
- Se nenhuma unidade atender, o sistema informa que não há entrega disponível para o endereço.
- Se uma unidade atender, ela pode ser pré-selecionada.
- Se várias unidades atenderem, o cliente escolhe entre elas. Não exigir cálculo geográfico complexo no MVP.
- A unidade escolhida fica vinculada ao carrinho e ao pedido.

### 7.3 Operação do pedido

1. A unidade recebe o pedido em sua fila.
2. O atendente confirma o pedido, quando aplicável.
3. A cozinha marca como em preparação.
4. A equipe marca como pronto.
5. Para retirada, o pedido aguarda o cliente e depois é concluído.
6. Para entrega, o pedido passa para saiu para entrega e depois entregue/concluído.
7. Cada alteração é registrada no histórico e comunicada ao cliente.

### 7.4 Pagamento

- Para pagamento online, o backend cria uma tentativa de pagamento via `IPaymentGateway`.
- No MVP, `FakePaymentGateway` simula aprovação, recusa ou pendência.
- Em produção, a implementação concreta poderá usar Mercado Pago ou outro provedor.
- A confirmação real deve vir de consulta autenticada ou webhook validado, nunca de um simples parâmetro enviado pelo frontend.
- Não armazenar dados de cartão. O sistema deve delegar a coleta/processamento ao provedor.

## 8. Arquitetura técnica

### 8.1 Stack proposta

| Camada | Tecnologia | Responsabilidade |
|---|---|---|
| Frontend | Angular + TypeScript | Loja virtual, painel e experiência responsiva. |
| Backend | ASP.NET Core Web API / C# | Regras de negócio e endpoints. |
| Persistência | Entity Framework Core | Mapeamento objeto-relacional e migrations. |
| Banco de dados | SQL Server | Dados transacionais e cadastro. |
| Autenticação | ASP.NET Core Identity ou solução equivalente com JWT | Autenticação, perfis e autorização. |
| Tempo real | SignalR | Eventos de pedidos e atualizações. |
| API docs | OpenAPI/Swagger | Documentação e testes de endpoints. |
| Execução local | Docker Compose, quando viável | Subida padronizada da API e banco. |

Adotar versões estáveis e compatíveis entre si no momento da implementação. Não fixar versões obsoletas apenas por este documento.

### 8.2 Estilo arquitetural

Adotar monólito modular com separação de responsabilidades, sem introduzir microserviços no MVP. A estrutura recomendada é:

```text
/src
  /Pizzaria.Domain
  /Pizzaria.Application
  /Pizzaria.Infrastructure
  /Pizzaria.Api
/frontend
  /pizzaria-web
/tests
  /Pizzaria.UnitTests
  /Pizzaria.IntegrationTests
```

- **Domain:** entidades, enums, regras e invariantes de negócio.
- **Application:** casos de uso, DTOs, validações, interfaces e orquestração.
- **Infrastructure:** EF Core, repositórios quando necessários, gateway de pagamento, e-mail e integrações.
- **Api:** controllers/endpoints, autenticação, autorização, SignalR e configuração HTTP.
- **Frontend:** aplicação Angular com áreas de loja, administração e operação.

Evitar abstrações sem necessidade. Não criar generic repositories ou camadas extras só por formalidade. Regras de negócio não devem ficar nos controllers nem depender diretamente de EF Core.

### 8.3 Áreas funcionais do frontend

- **Loja:** início, seleção de unidade, cardápio, detalhe/personalização, carrinho, checkout, autenticação, meus pedidos e acompanhamento.
- **Administração:** dashboard, unidades, usuários, categorias, produtos, sabores, tamanhos, adicionais, combos, promoções e configurações.
- **Operação:** painel de pedidos em formato Kanban ou fila, com filtros por unidade e status.

O painel deverá permitir ao administrador global selecionar “Todas as unidades” ou uma unidade específica. Funcionários comuns verão apenas as unidades autorizadas.

## 9. Modelo de dados conceitual

O modelo abaixo é uma referência de domínio. O agente de implementação deve validar tipos, chaves, índices, cardinalidades e constraints antes das migrations.

| Entidade | Principais atributos / finalidade |
|---|---|
| BusinessSettings | Identidade da empresa, nome comercial, logotipo, contatos e configurações globais. Uma única configuração ativa. |
| StoreUnit | Id, nome, código, endereço, telefone, status e dados públicos da unidade. |
| StoreHours | Unidade, dia da semana, horário inicial/final e indicador de fechado. |
| DeliveryArea | Unidade, bairro/faixa de CEP, taxa e pedido mínimo ou observações. |
| User | Dados de autenticação e perfil da pessoa. |
| Role / UserRole | Perfis e permissões. |
| UserStoreUnit | Vínculo entre usuário funcionário e unidades autorizadas. |
| CustomerAddress | Endereços salvos pelo cliente. |
| Category | Categorias do cardápio. |
| Product | Catálogo central de itens e dados comuns. |
| UnitProduct | Associação produto/unidade, preço local, disponibilidade e visibilidade. |
| PizzaFlavor | Sabor associado a um produto, com ingredientes e descrição. |
| PizzaSize | Tamanho, nome, diâmetro/descrição e limite de sabores. |
| UnitFlavorPrice | Preço do sabor por tamanho e unidade. |
| Addon | Cadastro central de adicionais. |
| UnitAddon | Disponibilidade e preço do adicional por unidade. |
| ProductAddon | Associação entre produto/pizza e adicionais permitidos. |
| Combo | Cadastro e regras gerais do combo. |
| UnitCombo | Disponibilidade, preço e validade do combo por unidade. |
| ComboItem | Itens e quantidades que compõem o combo, incluindo slot de pizza configurável quando aplicável. |
| Promotion | Regra de desconto, validade, condições e status. |
| PromotionUnit | Unidades nas quais a promoção é válida; ausência de restrição significa todas. |
| PromotionProduct / PromotionCategory | Escopo opcional da promoção. |
| Order | Unidade, cliente, modalidade, status, totais e datas. |
| OrderItem | Item comprado com snapshot de nome, descrição, preço e quantidade. |
| OrderItemFlavor | Sabores escolhidos, tamanho e preços capturados no pedido. |
| OrderItemAddon | Adicionais escolhidos e preço capturado. |
| OrderStatusHistory | Status anterior/novo, data, observação e usuário responsável. |
| Payment | Pedido, método, provedor, identificadores externos, valor e status. |
| PaymentWebhookEvent | Identificador do evento externo, payload minimizado/seguro, processamento e idempotência. |

### 9.1 Relacionamentos essenciais

- Uma empresa possui várias unidades.
- Uma unidade possui horários, áreas de entrega, produtos, preços de sabores, adicionais, combos e pedidos.
- Produtos e categorias são cadastrados centralmente; `UnitProduct` controla a comercialização por unidade.
- Um produto do tipo pizza possui sabores/tamanhos configuráveis.
- Um pedido pertence a exatamente uma unidade e pode possuir vários itens.
- Um item de pizza pode possuir um tamanho e vários sabores, respeitando o limite do tamanho.
- Um pedido pode possuir uma ou mais tentativas/registros de pagamento conforme a estratégia adotada.
- Um funcionário pode atuar em várias unidades por meio de `UserStoreUnit`.

### 9.2 Integridade e histórico

- Utilizar chaves estrangeiras e índices para `StoreUnitId`, `OrderId`, status e datas de consulta frequente.
- Valores monetários devem usar `decimal` com precisão definida; nunca `float` ou `double` para valores financeiros.
- Preços, descontos, taxas e totais devem ser recalculados no backend.
- Salvar snapshots dos itens e preços no pedido; não depender do cadastro atual para exibir compras antigas.
- Aplicar exclusão lógica ou inativação a registros comerciais que possuam histórico relacionado.
- Garantir unicidade apropriada para código da unidade, combinações de preço e identificadores externos de pagamento.

## 10. API — recursos previstos

Os caminhos são sugestões iniciais; o padrão final deverá ser consistente e versionado, por exemplo `/api/v1`.

| Recurso | Operações principais |
|---|---|
| `/auth` | registrar, login, refresh/logout e recuperação de senha. |
| `/units` | listar unidades disponíveis, consultar detalhes e administrar unidades. |
| `/units/{id}/catalog` | consultar cardápio filtrado por unidade. |
| `/units/{id}/delivery-areas` | consultar e administrar áreas de entrega. |
| `/categories` | CRUD administrativo de categorias. |
| `/products` | CRUD administrativo e associação a unidades. |
| `/pizza-flavors` | CRUD de sabores e ingredientes. |
| `/pizza-sizes` | CRUD de tamanhos e limites de sabores. |
| `/addons` | CRUD de adicionais e associações. |
| `/combos` | CRUD de combos e componentes. |
| `/promotions` | CRUD de promoções e cupons. |
| `/cart/quote` | validar carrinho e calcular preço antes do checkout. |
| `/orders` | criar pedido, listar pedidos autorizados e consultar detalhes. |
| `/orders/{id}/status` | alterar status conforme permissão e máquina de estados. |
| `/payments` | iniciar pagamento e consultar status. |
| `/payments/webhooks/{provider}` | receber notificações do provedor, com validação própria. |
| `/dashboard` | indicadores e resumos por unidade ou consolidados. |

Todos os endpoints administrativos devem validar permissões e escopo de unidade. Endpoints do cliente devem impedir acesso a pedidos de outros clientes.

## 11. Status e transições

### 11.1 Status do pedido

| Status | Significado |
|---|---|
| AwaitingPayment | Aguardando confirmação de pagamento online. |
| Received | Pedido recebido pela unidade. |
| Confirmed | Pedido aceito pela operação. |
| Preparing | Em preparação. |
| ReadyForPickup | Pronto para retirada ou aguardando expedição. |
| OutForDelivery | Saiu para entrega. |
| Completed | Entregue ou retirado; pedido concluído. |
| Cancelled | Pedido cancelado. |

### 11.2 Status do pagamento

`Pending`, `Approved`, `Rejected`, `Cancelled`, `Refunded` e, quando necessário, `NotRequired`.

O status do pedido é independente do status do pagamento. Pagamento na entrega pode permanecer pendente enquanto o pedido é preparado. Pagamento online deve ser aprovado antes de o pedido entrar na fila de produção, salvo regra operacional explicitamente configurada.

### 11.3 Eventos em tempo real

Usar SignalR para publicar eventos como:

- `OrderCreated` para a unidade responsável.
- `OrderStatusChanged` para a unidade e o cliente proprietário do pedido.
- `PaymentStatusChanged` para o cliente e a operação autorizada.

Os grupos/conexões devem ser autorizados no servidor, por cliente e/ou unidade. Não permitir que um usuário entre em grupo SignalR informando livremente o ID de outra unidade.

## 12. Pagamento e integração futura

Implementar uma abstração, por exemplo:

```csharp
public interface IPaymentGateway
{
    Task<PaymentCreationResult> CreatePaymentAsync(
        PaymentCreationRequest request,
        CancellationToken cancellationToken);

    Task<PaymentStatusResult> GetPaymentStatusAsync(
        string externalPaymentId,
        CancellationToken cancellationToken);
}
```

Implementações previstas:

- `FakePaymentGateway`: ambiente de desenvolvimento/homologação, com respostas controladas para aprovado, recusado e pendente.
- `MercadoPagoPaymentGateway` (futuro): integração real por checkout/API, seguindo a documentação oficial vigente do provedor.

Requisitos de segurança:

- Não armazenar número de cartão, CVV ou outros dados sensíveis de cartão.
- Não confiar em status enviado pelo navegador.
- Validar autenticidade das notificações conforme documentação do provedor.
- Tratar eventos repetidos de forma idempotente.
- Registrar logs técnicos sem expor segredos ou dados financeiros sensíveis.
- Separar status do pedido e status do pagamento.

## 13. Segurança, privacidade e auditoria

- Implementar autenticação segura e expiração/renovação de tokens conforme estratégia adotada.
- Aplicar autorização baseada em roles e vínculo com unidades.
- Proteger endpoints de administração e webhooks.
- Validar e normalizar dados recebidos; limitar tamanho de uploads e tipos de arquivo.
- Usar HTTPS em produção.
- Configurar CORS para origens permitidas.
- Aplicar rate limiting a login, recuperação de senha e endpoints sensíveis.
- Registrar trilha de auditoria para alterações de preço, disponibilidade, promoções, permissões e status de pedidos.
- Coletar apenas dados pessoais necessários para execução do pedido e atendimento.
- Documentar política de retenção, correção e exclusão de dados conforme obrigações legais aplicáveis.

## 14. Testes e critérios de aceite do MVP

### 14.1 Testes prioritários

- Funcionário da Unidade A não consegue consultar pedidos da Unidade B.
- Administrador consegue visualizar dados consolidados e filtrar por unidade.
- Catálogo da unidade exibe somente produtos ativos e disponíveis nela.
- Um produto pode ter preços diferentes em unidades diferentes.
- Um pedido não pode misturar itens de unidades diferentes.
- Trocar a unidade no carrinho exige confirmação e recarrega preços/disponibilidade.
- Endereço fora da área de entrega impede checkout de entrega.
- Tamanho limita a quantidade de sabores selecionáveis.
- Preço de pizza com múltiplos sabores segue a regra configurada.
- Promoções expiradas ou fora do escopo são rejeitadas no backend.
- Alterar o preço do catálogo não altera pedidos anteriores.
- Pagamento simulado aprovado permite avançar o pedido; recusado não permite iniciar a produção para pagamento antecipado.
- Webhook repetido não duplica confirmação.
- Atualizações de status aparecem no acompanhamento e painel operacional.

### 14.2 Critérios de aceite funcionais

O MVP será considerado funcional quando:

1. O administrador cadastrar pelo menos duas unidades e configurar diferenças entre elas.
2. O cliente escolher uma unidade e visualizar seu cardápio e preços.
3. O cliente montar e enviar um pedido com pizza personalizada, produtos comuns e/ou combo.
4. O backend recalcular e validar todos os valores no checkout.
5. O pagamento simulado permitir testar sucesso e falha.
6. A unidade correta receber o pedido e conseguir atualizar seus status.
7. O cliente acompanhar seu pedido sem acessar dados de outros clientes.
8. Os funcionários ficarem limitados às unidades autorizadas.
9. O administrador conseguir consultar os pedidos de todas as unidades.

## 15. Estratégia de entrega

### Fase 0 — Fundação

- Criar repositório e estrutura da solução.
- Configurar Angular, API, SQL Server, EF Core, Swagger e ambientes.
- Criar migrations iniciais, autenticação e autorização.
- Criar seed de dados para duas unidades de demonstração.

### Fase 1 — Operação básica e catálogo

- CRUD de unidades, horários e áreas de entrega.
- CRUD de categorias, produtos, sabores, tamanhos e adicionais.
- Associação e configuração por unidade.
- Loja virtual e seleção de unidade.

### Fase 2 — Compra e pedidos

- Personalização de pizzas.
- Combos e promoções básicas.
- Carrinho, cotação e checkout.
- Pedidos, status e histórico.

### Fase 3 — Pagamentos e tempo real

- Fake Payment Gateway.
- Fluxos de pagamento e falha.
- SignalR para painel e cliente.
- Testes de integração e autorização entre unidades.

### Fase 4 — Estabilização

- Testes ponta a ponta.
- Refinamento de UX e acessibilidade.
- Logs, tratamento de erros e documentação.
- Docker Compose e instruções de execução/deploy.

## 16. Decisões pendentes para validação com o cliente real

As escolhas abaixo podem ser representadas por configurações e não devem bloquear a fundação técnica:

- Nome, logotipo e identidade visual da pizzaria.
- Quantidade inicial e dados reais das unidades.
- Se todos os produtos terão o mesmo preço em todas as unidades ou se haverá preços locais.
- Política de preço para pizzas com mais de um sabor (adotada no projeto: maior preço entre sabores).
- Limites de sabores por tamanho.
- Formas de pagamento aceitas em cada unidade.
- Política de cancelamento e estorno.
- Taxas e regiões de entrega.
- Se as promoções serão globais ou poderão ter regras diferentes por unidade.
- Gateway real escolhido para produção.

## 17. Orientação final de implementação

A prioridade é entregar um fluxo vertical completo e utilizável: selecionar unidade, consultar cardápio, montar carrinho, validar checkout, criar pedido, simular pagamento, receber o pedido na operação e acompanhar status. Só depois de esse caminho estar consistente devem ser aprofundados relatórios, personalizações e recursos fora do MVP.

A existência de múltiplas unidades não deve transformar o projeto em uma plataforma multiempresa. O conceito central é **uma empresa, várias unidades operacionais, um catálogo administrado centralmente e pedidos sempre vinculados a uma unidade**.
