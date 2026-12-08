# Prompt para Claude Code — Sistema de Pedidos e Gestão para Pizzaria

> **Como utilizar:** coloque o arquivo `Documentacao_Tecnica_Pizzaria.md` na raiz do repositório (ou anexe-o ao contexto do Claude) e cole este prompt no Claude Code. A documentação técnica é a fonte principal de requisitos e regras de negócio.

---

## Papel e objetivo

Atue como engenheiro de software sênior, arquiteto de soluções e desenvolvedor full-stack. Implemente neste repositório um sistema web de pedidos e gestão para uma pizzaria, seguindo integralmente a documentação `Documentacao_Tecnica_Pizzaria.md`.

O sistema será desenvolvido sob encomenda para **uma única empresa que pode possuir várias unidades físicas**. Não é SaaS, marketplace ou plataforma multi-tenant. Deve existir uma única administração central e cada pedido deve estar vinculado a exatamente uma unidade.

O objetivo é construir um MVP executável, testável, organizado e evolutivo, não apenas telas demonstrativas ou CRUDs desconectados.

## 1. Antes de programar

1. Inspecione o repositório e identifique o que já existe. Preserve código útil e convenções existentes.
2. Leia a documentação técnica inteira antes de propor alterações.
3. Verifique as versões estáveis e compatíveis das ferramentas disponíveis no ambiente. Use versões suportadas de Angular, Node.js, .NET e SQL Server/EF Core; não use versões preview ou dependências abandonadas sem justificativa.
4. Apresente um plano curto com arquitetura, estrutura de diretórios, entidades principais e ordem de implementação.
5. Se o repositório estiver vazio, crie a solução do zero. Se já houver estrutura, adapte sem apagar trabalho existente.
6. Registre decisões relevantes em `README.md` ou `docs/decisions/`.

Não pare apenas no planejamento: após apresentar o plano, comece a implementar. Só solicite esclarecimento quando existir uma ambiguidade que impeça uma decisão segura. Para detalhes não definidos, adote a alternativa mais simples que respeite a documentação e registre a decisão.

## 2. Stack e arquitetura obrigatórias

### Backend

- C# com ASP.NET Core Web API.
- Entity Framework Core para persistência e migrations.
- SQL Server como banco de dados.
- Swagger/OpenAPI para documentação da API.
- SignalR para atualizações de pedidos em tempo real.
- Autenticação segura com JWT e/ou ASP.NET Core Identity, conforme a versão e arquitetura escolhidas.
- Validação de entrada e tratamento centralizado de erros.

### Frontend

- Angular com TypeScript.
- Interface responsiva, com prioridade à experiência do cliente em dispositivos móveis.
- Separar claramente as áreas de loja, administração e operação da cozinha/atendimento.
- Organizar o frontend por funcionalidades, evitando componentes gigantes e duplicação de chamadas HTTP.

### Arquitetura

Utilize um **monólito modular** com separação de responsabilidades. Estrutura de referência:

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
/docs
```

Responsabilidades:

- `Domain`: entidades, enums, invariantes e regras de negócio centrais.
- `Application`: casos de uso, DTOs, contratos, validações e orquestração.
- `Infrastructure`: EF Core, banco, gateway de pagamento e integrações externas.
- `Api`: endpoints, autenticação, autorização, SignalR e configuração HTTP.
- `frontend`: aplicação Angular.

Não implemente microserviços. Não crie abstrações genéricas sem necessidade. Evite lógica de negócio em controllers e componentes Angular.

## 3. Regra estrutural mais importante: uma empresa, várias unidades

Implemente corretamente o conceito abaixo:

- Existe uma única empresa no sistema.
- Essa empresa pode ter várias unidades, por exemplo, `Unidade Centro` e `Unidade Filial`.
- O administrador/proprietário tem visão global de todas as unidades.
- Funcionários podem ser vinculados a uma ou mais unidades.
- Cada unidade possui dados operacionais próprios: endereço, horários, modalidades, áreas de entrega, taxas, pedido mínimo, tempo estimado, disponibilidade e configurações de atendimento.
- O catálogo de categorias, produtos, sabores e adicionais é administrado centralmente.
- Um produto só aparece no cardápio de uma unidade quando estiver associado e ativo nela.
- Preços e disponibilidade podem variar por unidade.
- Combos e promoções podem valer para todas as unidades ou apenas para algumas.
- Todo pedido deve possuir `StoreUnitId` obrigatório.
- O mesmo pedido nunca pode misturar itens de unidades diferentes.
- Todas as consultas e alterações devem validar o escopo da unidade no backend. Não confie apenas nos filtros da interface.

Crie dados iniciais demonstrativos para duas unidades, sem usar endereço ou contato real.

## 4. Funcionalidades a implementar

### 4.1 Autenticação e autorização

Implemente cadastro/login de clientes e login de funcionários. Preveja perfis como `Customer`, `OwnerAdmin`, `UnitManager`, `Attendant` e `Kitchen` (o perfil de entregador pode ficar preparado, se não for necessário no primeiro fluxo).

O administrador global pode acessar todas as unidades. Os demais funcionários só podem acessar as unidades vinculadas em `UserStoreUnit`. O cliente só pode consultar seus próprios pedidos e dados.

Aplique autorização no backend em todos os endpoints protegidos. Inclua testes que comprovem que um usuário da Unidade A não consegue acessar recursos da Unidade B.

### 4.2 Unidades e configurações

Implemente CRUD de unidades, horários de funcionamento, modalidades de entrega/retirada e áreas de entrega.

Cada unidade deve poder configurar taxa de entrega, pedido mínimo, tempo estimado, status de aceitação de pedidos e formas de pagamento habilitadas.

No painel, o administrador deve poder alternar entre visão consolidada e filtro por unidade. Funcionários devem ver somente as unidades autorizadas.

### 4.3 Cardápio e produtos

Implemente categorias, produtos, sabores de pizza, tamanhos, adicionais e associações por unidade.

Use catálogo central com tabelas de associação/configuração por unidade. Não duplique todo o cadastro do produto para cada unidade.

A aplicação deve permitir:

- cadastrar, editar e inativar categorias e produtos;
- associar produtos a unidades;
- definir preço e disponibilidade por unidade;
- cadastrar sabores e ingredientes;
- cadastrar tamanhos e limite máximo de sabores;
- definir preço de cada sabor por tamanho e unidade;
- cadastrar adicionais e definir disponibilidade/preço local;
- exibir ao cliente somente itens disponíveis para a unidade selecionada.

### 4.4 Personalização de pizzas

O cliente deve escolher tamanho, sabores e adicionais. O número máximo de sabores será determinado pelo tamanho.

Implemente inicialmente a regra de preço **maior preço entre os sabores selecionados** para a combinação tamanho/unidade. Centralize essa lógica em um serviço de domínio/aplicação, com testes unitários. Não calcule preços definitivos no Angular.

### 4.5 Combos e promoções

Permita criar combos compostos por produtos e, quando aplicável, uma opção de pizza configurável. O combo poderá ter preço próprio e escopo por unidade.

Permita promoções simples por percentual ou valor fixo, com validade, condições básicas e escopo global ou por unidade. Revalide todas as promoções no backend durante a cotação e o checkout.

Não implemente uma engine genérica de regras promocionais complexa no MVP. Prefira regras explícitas, validadas e testáveis.

### 4.6 Loja, unidade e carrinho

O fluxo de compra deve começar pela escolha entre entrega e retirada e pela seleção da unidade.

Para retirada, o cliente escolhe uma unidade que ofereça retirada. Para entrega, informa o endereço e o backend identifica as unidades cujas áreas de entrega atendem esse endereço. Se houver mais de uma opção, o cliente escolhe entre as elegíveis. Se nenhuma atender, informe claramente que não há entrega disponível.

O carrinho fica preso a uma unidade. Ao trocar a unidade, solicite confirmação e limpe o carrinho; depois, recarregue cardápio, preços e disponibilidade.

Não implemente cálculo geográfico avançado ou integração com mapas no MVP. Utilize bairro e/ou faixa de CEP de forma clara e extensível.

### 4.7 Checkout e pedidos

Implemente carrinho e cotação no backend. Antes de criar o pedido, revalide:

- unidade ativa e aceitando pedidos;
- horário de funcionamento;
- modalidade habilitada;
- endereço dentro da área de entrega, quando aplicável;
- disponibilidade de produtos, sabores e adicionais;
- preços vigentes;
- quantidades e limites;
- promoções e cupons;
- taxas e pedido mínimo.

O pedido deve preservar snapshot de nomes e valores no momento da compra. Alterações futuras no cardápio não podem modificar pedidos existentes.

Registre histórico de mudanças de status, com data e usuário responsável. Implemente os status da documentação e uma máquina de transições válida; não permita mudanças arbitrárias.

### 4.8 Pagamento

Crie uma abstração `IPaymentGateway` (ou nome equivalente), com implementação `FakePaymentGateway` para desenvolvimento. O fake deve permitir simular pagamento aprovado, recusado e pendente.

Prepare o desenho para uma futura integração com Mercado Pago ou outro gateway, mas **não invente endpoints ou contratos de API do provedor**. Quando a integração real for iniciada, consulte a documentação oficial vigente.

Requisitos:

- separar o status de pagamento do status do pedido;
- registrar provedor, método, valor, identificador externo e status;
- criar endpoint preparado para webhooks;
- validar autenticidade de webhooks na integração real;
- tratar notificações repetidas de forma idempotente;
- nunca confiar na aprovação informada pelo frontend;
- nunca armazenar número de cartão, CVV ou dados equivalentes.

Para pagamento na entrega/retirada, permita pedido recebido com pagamento pendente quando a unidade habilitar essa opção.

### 4.9 Acompanhamento e SignalR

Implemente SignalR para que:

- a unidade receba novos pedidos;
- o painel receba atualizações de status;
- o cliente receba atualizações somente dos próprios pedidos.

A autorização de grupos SignalR deve ser feita no servidor. Inclua fallback via API REST/polling quando a conexão em tempo real cair.

### 4.10 Painel administrativo e operacional

Crie telas funcionais, não apenas protótipos, para:

- dashboard com filtro por unidade;
- gerenciamento de unidades;
- categorias e produtos;
- sabores, tamanhos e adicionais;
- combos e promoções;
- usuários e vínculos com unidades;
- configurações de horário, entrega e pagamento;
- fila/Kanban de pedidos com filtros por unidade, data e status;
- detalhe do pedido e histórico de status.

Use confirmação para ações destrutivas ou alterações que afetem disponibilidade/preços. Exiba feedback claro de sucesso e erro.

## 5. Modelo de dados e integridade

Use a documentação técnica como referência para as entidades. No mínimo, avalie e implemente:

- `BusinessSettings`
- `StoreUnit`
- `StoreHours`
- `DeliveryArea`
- `User`, `Role` e `UserStoreUnit`
- `CustomerAddress`
- `Category`
- `Product` e `UnitProduct`
- `PizzaFlavor`, `PizzaSize` e `UnitFlavorPrice`
- `Addon`, `UnitAddon` e `ProductAddon`
- `Combo`, `ComboItem` e `UnitCombo`
- `Promotion` e suas associações de escopo
- `Order`, `OrderItem`, `OrderItemFlavor`, `OrderItemAddon`
- `OrderStatusHistory`
- `Payment` e `PaymentWebhookEvent`

Use `decimal` para dinheiro. Defina precisão e escala explicitamente. Configure chaves estrangeiras, índices, constraints e relacionamentos. Use migrations versionadas. Evite exclusão física de cadastros que tenham histórico comercial.

Se precisar ajustar a modelagem, explique a decisão e mantenha todos os requisitos de negócio preservados.

## 6. Padrões de qualidade

- Código legível, nomes consistentes e responsabilidades bem separadas.
- DTOs explícitos; não exponha entidades do EF Core diretamente nos endpoints.
- Validação de entrada em todos os casos de uso relevantes.
- Paginação e filtros nos endpoints de listagem administrativa.
- Tratamento global de exceções com respostas consistentes (por exemplo, Problem Details).
- Logs estruturados, sem segredos ou dados sensíveis.
- Configurações por ambiente; não comitar segredos.
- CORS restrito às origens necessárias.
- Rate limiting para autenticação e rotas sensíveis quando apropriado.
- Testes unitários das regras de negócio e integração dos fluxos críticos.
- Comentários apenas quando agregarem contexto; prefira código claro.
- Não deixar botões sem ação, links quebrados, dados mockados permanentes ou telas que aparentem funcionar sem integração.

## 7. Estratégia de implementação

Implemente em fatias verticais. Ao terminar cada fase, execute build, testes e corrija erros antes de seguir.

### Fase 0 — Fundação

- Estruturar solução backend e frontend.
- Configurar banco e conexão por ambiente.
- Configurar migrations, Swagger, autenticação e tratamento global de erros.
- Criar seed com duas unidades e usuários de demonstração, documentando credenciais somente para ambiente local.

### Fase 1 — Unidades e cardápio

- CRUD de unidades e configurações operacionais.
- CRUD de categorias, produtos, sabores, tamanhos e adicionais.
- Associação e preço/disponibilidade por unidade.
- Loja com seleção de unidade e consulta de cardápio.

### Fase 2 — Carrinho, combos e checkout

- Personalização de pizza e preço no backend.
- Combos e promoções básicas.
- Carrinho vinculado à unidade.
- Cotação e validação de checkout.

### Fase 3 — Pedido e pagamento simulado

- Criação de pedido e snapshots.
- Máquina de status e histórico.
- `FakePaymentGateway` com aprovado/recusado/pendente.
- Painel operacional para a unidade.

### Fase 4 — Tempo real, segurança e estabilização

- SignalR com autorização por unidade/cliente.
- Acompanhamento de pedidos pelo cliente.
- Testes de isolamento por unidade.
- Testes de checkout, preços, sabores e promoções.
- Refinamento de interface e documentação de execução.

Não avance deixando a solução sem build ou testes. Se o contexto ou limite da sessão impedir a conclusão integral, deixe a aplicação em estado compilável, informe precisamente o que foi concluído, o que falta e os comandos para continuar.

## 8. Testes obrigatórios de aceitação

Crie e execute testes que comprovem pelo menos os seguintes cenários:

1. Administrador consegue consultar as duas unidades.
2. Funcionário da Unidade Centro não acessa pedidos da filial.
3. Um produto pode estar disponível na matriz e indisponível na filial.
4. O mesmo produto pode ter preços diferentes por unidade.
5. O catálogo apresentado depende da unidade selecionada.
6. O carrinho não permite misturar unidades.
7. Trocar a unidade limpa o carrinho somente após confirmação.
8. Endereço fora da área de entrega bloqueia checkout de entrega.
9. O limite de sabores do tamanho é respeitado.
10. Pizza de dois sabores utiliza a regra do maior preço.
11. Promoção expirada ou não aplicável é rejeitada no backend.
12. Preço alterado depois da compra não altera o snapshot do pedido.
13. Pagamento simulado aprovado permite seguir o fluxo online.
14. Pagamento simulado recusado não libera produção para pagamento antecipado.
15. Pagamento na entrega pode deixar pagamento pendente sem bloquear a preparação, se habilitado.
16. Reprocessar o mesmo webhook/evento não duplica atualização.
17. O cliente não consulta pedidos de outro cliente.
18. Atualização de status é refletida no painel e acompanhamento do cliente.

## 9. Entregáveis esperados

Ao final, o repositório deve conter:

- Código-fonte backend e frontend.
- Migrations e seed demonstrativo.
- Testes unitários e de integração dos fluxos críticos.
- `README.md` com pré-requisitos, configuração, comandos, variáveis de ambiente e execução local.
- `.env.example` ou arquivos equivalentes sem segredos reais.
- `docker-compose.yml` para dependências locais, se viável.
- Documentação dos endpoints via Swagger/OpenAPI.
- Resumo das decisões arquiteturais.
- Lista objetiva de funcionalidades concluídas e pendentes.

## 10. Como conduzir a execução

Trabalhe diretamente no repositório. Não responda apenas com exemplos de código ou instruções genéricas: crie e edite os arquivos necessários, execute comandos e valide o resultado.

Antes de adicionar uma biblioteca, avalie se a funcionalidade pode ser resolvida com a stack existente. Não introduza bibliotecas de UI ou arquitetura sem necessidade.

Não remova funcionalidades existentes sem explicar o motivo. Não substitua o backend real por arrays em memória. Dados demonstrativos devem vir de seed no banco.

Mantenha a documentação técnica sincronizada com decisões que alterem requisitos. Ao final de cada fase, informe arquivos relevantes, comandos executados, resultados dos testes e pendências.

**Comece inspecionando o repositório e lendo `Documentacao_Tecnica_Pizzaria.md`. Em seguida, apresente o plano e inicie a Fase 0.**
