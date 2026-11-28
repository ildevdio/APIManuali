# Manuali API — Node.js

API REST em Node.js para gerenciamento de usuários, artesãos, produtos, pedidos e administradores.

## Tecnologias

- [Node.js](https://nodejs.org/) (ES Modules)
- [Express](https://expressjs.com/)
- [Swagger UI](https://swagger.io/tools/swagger-ui/) — documentação interativa em `/api-docs`
- [bcryptjs](https://github.com/dcodeIO/bcrypt.js) — hash de senhas
- [cors](https://github.com/expressjs/cors)
- [node-fetch](https://github.com/node-fetch/node-fetch)
- [Vitest](https://vitest.dev/) + [Supertest](https://github.com/ladjs/supertest) — testes automatizados
- [GitHub Actions](https://github.com/features/actions) — pipeline de CI

## Estrutura

```
src/
├── index.js              # Entrada da aplicação (listen)
├── app.js                # Montagem do app Express (usada também nos testes)
├── swagger.yaml          # Especificação OpenAPI 3.0
├── models/               # Modelos de domínio (memória)
│   ├── Adm.js
│   ├── Artesao.js
│   ├── ItemPedido.js
│   ├── Pedido.js
│   ├── Product.js
│   ├── User.js
│   └── index.js
├── routes/               # Rotas da API
│   ├── index.js
│   ├── adms.js
│   ├── artesaos.js
│   ├── pedidos.js
│   ├── products.js
│   └── usuarios.js
├── services/             # Regras de negócio
│   ├── index.js
│   ├── AdmService.js
│   ├── ArtesaoService.js
│   ├── PedidoService.js
│   ├── ProductService.js
│   └── UsuarioService.js
├── middleware/           # Middlewares
│   └── errorHandler.js
└── utils/                # Utilitários
    ├── asyncHandler.js
    └── errors.js

tests/                    # Testes automatizados (Vitest + Supertest)
├── api/                  # Integração HTTP (casos TC01–TC15)
├── unit/                 # Unitários (validator, errors, services)
└── helpers/              # Helpers de API e massa de dados

.github/workflows/ci.yml  # Pipeline de CI (GitHub Actions)
```

## Recursos (Endpoints)

| Recurso | Base |
|---------|------|
| Usuários | `GET/POST /api/usuarios` |
| Buscar usuário | `GET /api/usuarios/search?username=` |
| Usuário por ID | `GET/PUT/DELETE /api/usuarios/:id` |
| Produtos | `GET/POST /api/products` |
| Buscar produtos | `GET /api/products/search?nome=` |
| Produto por ID | `GET/PUT/DELETE /api/products/:id` |
| Pedidos | `GET/POST /api/pedidos` |
| Pedido por ID | `GET/PUT/DELETE /api/pedidos/:id` |
| Artesãos | `GET/POST /api/artesaos` |
| Buscar artesão | `GET /api/artesaos/search?username=` |
| Artesão por ID | `GET/PUT/DELETE /api/artesaos/:id` |
| Administradores | `GET/POST /api/adms` |
| Buscar admin | `GET /api/adms/search?username=` |
| Admin por ID | `GET/PUT/DELETE /api/adms/:id` |
| Health check | `GET /health` |
| Swagger | `GET /api-docs` |

## Como rodar

### Pré-requisitos
Node.js 18+ (recomendado)

### Instalação

```bash
npm install
```

### Scripts

| Script | Comando | Descrição |
|--------|---------|-----------|
| `start` | `node src/index.js` | Inicia em produção |
| `dev` | `node --watch src/index.js` | Inicia em modo desenvolvimento com recarga automática |
| `test` | `vitest run` | Executa a suíte uma vez |
| `test:watch` | `vitest` | Executa em modo watch |
| `test:coverage` | `vitest run --coverage` | Executa com cobertura |
| `test:ci` | `vitest run --coverage` | Cobertura + JUnit (usado no CI) |

### Executar

```bash
# Produção
npm start

# Desenvolvimento
npm run dev
```

O servidor ficará disponível em: `http://localhost:3000`

Documentação interativa (Swagger): `http://localhost:3000/api-docs`

Health check: `http://localhost:3000/health`

## Testes

A suíte automatizada cobre os casos **TC01–TC15** do Relatório de Execução e
roda contra o app Express real (sem abrir porta), via Vitest + Supertest.

```bash
npm test              # execução única
npm run test:watch    # modo watch
npm run test:coverage # cobertura
npm run test:ci       # cobertura + relatório JUnit
```

O mapeamento caso a caso (TC → teste), o tratamento de defeitos conhecidos
(`expected-fail`) e o funcionamento do pipeline estão em
[`TESTING.md`](./TESTING.md).

## Variáveis de ambiente

| Variável | Padrão | Descrição |
|----------|--------|-----------|
| `PORT` | `3000` | Porta do servidor |

Exemplo:
```bash
PORT=4000 npm start
```

## Módulo de IA - Entrega AV2

Módulo de recomendação/busca inteligente baseado no dataset versionado `marketplace_weekly_52w.xlsx` (convertido para JSON no repositório). O módulo recebe uma entrada (ID de produto ou consulta textual), consulta os dados **apenas por funções de acesso** e devolve recomendações. Quando um provedor LLM OpenAI-compatible está configurado, a IA gera a justificativa; sem LLM, o módulo usa fallback local determinístico (categoria + similaridade de vendas semanais), garantindo repetibilidade.

### 1) Como instalar e rodar

Pré-requisitos: Node.js 20+.

```bash
npm install
npm run dev
```

Servidor padrão: `http://localhost:3001` (ou `PORT` definido no `.env`).  
Swagger: `http://localhost:3001/api-docs`.  
Health: `http://localhost:3001/health`.

> O módulo de IA funciona sem banco externo e sem chave de LLM: os dados estão mockados em `src/data/produtos-ia.json`, `src/data/semanas-ia.json` e `src/data/vendas-semanais-ia.json`, e o serviço usa fallback local quando a IA externa não está disponível.

### 2) Mini dicionário de dados

Arquivos: `src/data/produtos-ia.json` (12 registros), `src/data/semanas-ia.json` (52 semanas), `src/data/vendas-semanais-ia.json` (624 registros). Origem: planilha `marketplace_weekly_52w.xlsx` (ADS032, seed=20261030), versionada no repositório. Sem dados pessoais reais.

**Produtos (`produtos-ia.json`)**

| Campo | Tipo | Significado no negócio |
|---|---|---|
| `product_id` | string | Identificador único do produto no catálogo. Usado para buscar/recomendar item específico. |
| `name` | string | Nome comercial do produto exibido ao cliente. |
| `category` | string | Categoria do produto (mercearia, bebidas, limpeza). Usada para similaridade/recomendação. |
| `unit` | string | Unidade de venda/medida (ex.: un). |
| `ativo` | boolean | Indica se o produto está ativo no catálogo e pode ser recomendado. |

**Semanas (`semanas-ia.json`)**

| Campo | Tipo | Significado no negócio |
|---|---|---|
| `week_id` | number | Identificador da semana no histórico (1..52). |
| `week_start` | string | Data de início da semana (YYYY-MM-DD). |

**Vendas semanais (`vendas-semanais-ia.json`)**

| Campo | Tipo | Significado no negócio |
|---|---|---|
| `week_id` | number | Semana da observação de venda. |
| `product_id` | string | Produto vendido na semana. |
| `units_sold` | number | Unidades vendidas na semana. |
| `units_returned` | number | Unidades devolvidas na semana. |
| `stock_end` | number | Estoque final ao término da semana. |

**Caso difícil incluído:** `P99` (identificador inexistente) — o módulo deve tratar como "não encontrado" de forma controlada, com log e erro claro. Além disso, o dataset tem categorias com comportamentos de venda distintos, exigindo que a recomendação considere não só categoria, mas também métricas agregadas de vendas.

### 3) Funções de acesso

Arquivo: `src/services/IADataAccess.js`. O módulo de IA (`IARecomendacaoService`) chega aos dados **somente** por essas funções; rotas/ferramentas não abrem JSON diretamente.

| Função | Parâmetros | Retorno | Tratamento de não encontrado/erro | Valor ao cliente |
|---|---|---|---|---|
| `buscarProdutoPorIdIA(id, origem)` | `id`, `origem` | Produto normalizado ou `null` | Se ID não existe, retorna `null` e registra log com `quantidadeRetornada: 0`. Erros de leitura/parse geram log com `sucesso:false` e exceção clara. | Localiza o produto base para recomendação por item. |
| `listarProdutosAtivosIA(origem)` | `origem` | Array de produtos ativos (pode ser vazio) | Retorna `[]` quando não há ativos; erros são logados com `sucesso:false`. | Fornece candidatos do catálogo para recomendação/busca. |
| `buscarProdutosPorCategoriaIA(categoria, origem)` | `categoria`, `origem` | Array de produtos ativos da categoria (pode ser vazio) | Categoria vazia/sem match retorna `[]`; erros são logados com `sucesso:false`. | Permite filtrar candidatos por categoria. |
| `buscarVendasSemanaisPorProdutoIA(productId, origem)` | `productId`, `origem` | Array de vendas semanais do produto (pode ser vazio) | ID sem vendas retorna `[]`; erros são logados com `sucesso:false`. | Permite calcular média vendida, total, devoluções e estoque final para recomendação. |

**Experiência simples (dado alterado muda resposta):**
1. Chame `GET /api/recomendacoes/ia/produto/P01?limite=3` e observe as recomendações.
2. Edite `src/data/produtos-ia.json`, alterando a `category` de `P02` de `"mercearia"` para `"bebidas"`.
3. Chame o mesmo endpoint novamente: `P02` deixa de ser priorizado como "mesma categoria" no fallback local.
4. Revertar a alteração após o teste.

### 4) Como gerar o log com três chamadas repetíveis

O log é gravado em `logs/ia-uso-dados.jsonl` (uma linha JSON por chamada de função de acesso, sem apagar anteriores). Para começar limpo, apague o arquivo antes do teste.

#### Opção A - via API (professor pode repetir)

Com o servidor rodando (`npm run dev`):

```bash
# Limpar log (Linux/macOS/Git Bash)
rm -f logs/ia-uso-dados.jsonl

# 1) Produto existente (gera buscarProdutoPorIdIA + listarProdutosAtivosIA + buscarVendasSemanaisPorProdutoIA)
curl "http://localhost:3001/api/recomendacoes/ia/produto/P01?limite=3"

# 2) Outro produto existente (cenário diferente)
curl "http://localhost:3001/api/recomendacoes/ia/produto/P12?limite=3"

# 3) Caso difícil: identificador inexistente (tratamento claro de não encontrado)
curl "http://localhost:3001/api/recomendacoes/ia/produto/P99?limite=3"
```

PowerShell (alternativa):

```powershell
Remove-Item logs\ia-uso-dados.jsonl -ErrorAction SilentlyContinue
Invoke-RestMethod "http://localhost:3001/api/recomendacoes/ia/produto/P01?limite=3"
Invoke-RestMethod "http://localhost:3001/api/recomendacoes/ia/produto/P12?limite=3"
try { Invoke-RestMethod "http://localhost:3001/api/recomendacoes/ia/produto/P99?limite=3" } catch { $_.Exception.Message }
```

#### Opção B - sem subir servidor (repete o mesmo módulo/funções)

```bash
node --input-type=module -e "import fs from 'fs'; fs.rmSync('logs/ia-uso-dados.jsonl',{force:true}); import svc from './src/services/IARecomendacaoService.js'; const o='rota:GET /api/recomendacoes/ia/produto/:id'; console.log(await svc.recomendarPorProduto('P01',3,o)); console.log(await svc.recomendarPorProduto('P12',3,o)); try{await svc.recomendarPorProduto('P99',3,o)}catch(e){console.log(e.message)}"
```

### 5) Como ver o resumo

```bash
node scripts/ia-resumo-log.js
```

O script lê `logs/ia-uso-dados.jsonl` e mostra: total de chamadas, erros, chamadas por função, registros mais consultados por ID, registros nunca consultados por ID e respostas sugeridas para (a)(b)(c).

### 6) Respostas (a), (b), (c)

Gerar após executar as 3 chamadas acima (o resumo do script traz os valores reais do seu log). Exemplo esperado:

- **(a) Qual dado/função o módulo mais usa?** `buscarVendasSemanaisPorProdutoIA`/`buscarProdutoPorIdIA`/`listarProdutosAtivosIA` aparecem com maior frequência, pois a recomendação consulta o produto base, carrega candidatos ativos e agrega vendas semanais para calcular similaridade.
- **(b) Algum dado nunca foi usado - o que isso sugere?** IDs não consultados diretamente (ex.: P02-P11, dependendo do teste) indicam que os cenários focaram em P01, P12 e P99; os demais entraram como candidatos agregados, não como alvo direto por ID.
- **(c) Houve erro - por quê?** Não deve haver erro nas funções de acesso (`sucesso:true`). O caso `P99` é tratado de forma controlada: `buscarProdutoPorIdIA` retorna `quantidadeRetornada: 0` e o serviço responde com erro claro `Produto com Id P99 não foi encontrado.`

### 7) Declaração de uso de IA generativa

Foi utilizada IA generativa (assistente de codificação/modelo de linguagem) para apoiar a adaptação do módulo, conversão do dataset, estruturação do logger/resumo e redação desta documentação. O código, os dados mockados, os testes manuais e a validação do comportamento foram revisados pela equipe.

## Licença

MIT

---

# Projeto Integrador — Parte 2 (Unidade 2)
## Arquitetura distribuída e desempenho do marketplace da economia criativa e do artesanato de Pernambuco

## 1) Arquitetura distribuída

### Diagrama

```mermaid
flowchart LR
    U[Cliente / Front / Swagger] -->|HTTP REST| API[API Principal\nExpress :3001]
    API -->|HTTP REST /health\nPOST /relatorio/sequencial\nPOST /relatorio/paralelo| REC[Serviço de Recomendações\nExpress :3002]
    REC --> CAT[(Catálogo mockado\nprodutos-ia.json)]
    REC --> W1[worker_threads\nWorker 1]
    REC --> W2[Worker 2]
    REC --> WN[Worker N]
    API --> AUTH[Auth / Usuários]
    API --> PED[Pedidos / Checkout]
    API --> PROD[Produtos / Catálogo]
    PED --> Q[serialQueue\nParte 1 - consistência]
    PROD --> DB[(Prisma / Banco)]
```

### Módulos/serviços e responsabilidades

| Módulo/Serviço | Responsabilidade | Local no código |
|---|---|---|
| **API Principal** | Porta de entrada HTTP, autenticação, usuários, produtos, carrinho, pedidos, avaliações e compatibilidade de fronts. Orquestra chamadas ao serviço de recomendações. | `src/app.js`, `src/index.js`, `src/routes/*`, `src/services/*` |
| **Serviço de Recomendações** | Processamento de recomendações em lote e geração de relatório sequencial/paralelo. Expõe API HTTP própria. | `src/distributed/recomendacao-service/server.js` |
| **Cliente HTTP de Recomendações** | Encapsula comunicação HTTP/REST da API principal com o serviço de recomendações, timeout e tratamento de erro. | `src/distributed/recomendacao-client.js` |
| **Motor de Scoring/Relatório** | Lógica pura de similaridade (categoria, tokens, preço, estoque) e geração de relatório. | `src/distributed/shared/scoring.js` |
| **Runner Paralelo** | Executa relatório sequencial ou distribui chunks em `worker_threads`. | `src/distributed/shared/report-runner.js`, `src/distributed/shared/scoring-worker.js` |
| **Fila serial (Parte 1)** | Garante consistência em operações sensíveis de checkout/estoque/atualizações críticas no domínio transacional. | `src/utils/serialQueue.js`, usada em `PedidoService`, `AdmService`, `ArtesaoService`, `UsuarioService` |

### Comunicação entre módulos

- **Protocolo:** HTTP/REST.
- **Fluxo:** o cliente chama a API Principal (`:3001`); para relatório distribuído, a API Principal chama o Serviço de Recomendações (`:3002`) pelos endpoints `/health`, `/relatorio/sequencial` e `/relatorio/paralelo`.
- **Contrato:** JSON. A API principal envia `limitePorProduto` e opcionalmente `produtos`; o serviço responde com modo, duração, total, workers e resumo/relatório.
- **Evidência no código:** `src/routes/recomendacoes.js` usa `recomendacao-client.js`; `recomendacao-client.js` faz `fetch` HTTP para o serviço.

### Justificativa da separação

- **API Principal:** concentra regras de negócio transacionais e contratos já consumidos pelos fronts. Mudanças em recomendação não devem aumentar risco no checkout/autenticação.
- **Serviço de Recomendações:** tarefa read-heavy e compute-intensive (scoring de similaridade em lote). Pode escalar horizontalmente ou receber mais CPU sem impactar o fluxo de pedidos.
- **Fila serial (Parte 1):** checkout/estoque exige consistência sob concorrência; mantém-se no domínio transacional. Não foi movida para microsserviço para evitar complexidade desnecessária no período, conforme orientação do PI.
- **Escopo controlado:** a separação foi limitada ao que faz sentido (recomendações/relatórios), evitando distribuir todo o monólito.

## 2) Paralelismo com ganho

### Tarefa real paralelizada

Geração de **relatório de recomendações em lote**: para cada produto ativo, o sistema calcula os produtos mais similares no catálogo usando score por categoria, sobreposição de tokens (nome/descrição/categoria), proximidade de preço e disponibilidade de estoque.

### Onde está no código

- Lógica de scoring: `src/distributed/shared/scoring.js` (`scoreSimilaridade`, `recomendarParaProduto`, `gerarRelatorioRecomendacoes`)
- Execução sequencial: `src/distributed/shared/report-runner.js` (`gerarRelatorioSequencial`)
- Execução paralela com `worker_threads`: `src/distributed/shared/report-runner.js` (`gerarRelatorioParalelo`)
- Worker: `src/distributed/shared/scoring-worker.js`
- Serviço HTTP: `src/distributed/recomendacao-service/server.js`
- Benchmark: `scripts/benchmark-paralelismo.js`

### Comprovação antes x depois

Os números abaixo foram obtidos pelo script `npm run benchmark:paralelismo` (resultado salvo em `scripts/benchmarks/resultado-paralelismo.json` e `.md`).

| Modo | Média (ms) | Mediana (ms) | Mín (ms) | Máx (ms) | Desvio padrão (ms) | Throughput (prod/s) |
|---|---:|---:|---:|---:|---:|---:|
| Sequencial | 13615.62 | 13560.58 | 13110.58 | 14075.82 | 342.10 | 35.25 |
| Paralelo (4 workers) | 4733.37 | 4260.73 | 4027.60 | 5852.03 | 744.59 | 101.41 |

| Métrica | Valor |
|---|---:|
| Speedup (seq/par) | 2.88x |
| Redução de latência média | 65.24% |
| Ganho de throughput | 187.69% |
| Corretude (itens gerados) | sequencial=480, paralelo=480 |

## 3) Avaliação de desempenho

### Metodologia

- **O que foi medido:** latência por execução do relatório de recomendações em lote (ms) e throughput (produtos processados por segundo).
- **Como foi medido:** script Node.js `scripts/benchmark-paralelismo.js`, medindo com `performance.now()`.
- **Volume de dados:** catálogo base de 12 produtos (`src/data/produtos-ia.json`) expandido deterministicamente por fator 40, totalizando 480 produtos.
- **Repetições:** 2 execuções de warmup + 7 repetições medidas por modo.
- **Modos comparados:** sequencial (loop único na thread principal) vs paralelo (chunks distribuídos em 4 `worker_threads`, limitados pela CPU).
- **Ambiente da execução registrada:** Node v25.8.1, Windows 10.0.26200, x64, 8 CPUs, 15.79 GB RAM.
- **Reprodutibilidade:** `npm run benchmark:paralelismo`. Parâmetros opcionais via env: `BENCH_REPETICOES`, `BENCH_WARMUP`, `BENCH_FATOR`, `BENCH_LIMITE`, `BENCH_WORKERS`.

### Interpretação

- **Houve ganho claro com paralelismo:** o modo paralelo foi ~2.88x mais rápido na média, com redução de 65.24% na latência e aumento de 187.69% no throughput. Isso ocorre porque o cálculo de similaridade é CPU-bound e independente por produto, permitindo dividir o catálogo em chunks processados por workers.
- **O ganho não é linear com 4 workers:** speedup 2.88x em vez de 4x é esperado. Há overhead de criação/coordenação de workers, serialização/cópia de dados entre threads, tempo de agregação dos resultados e variação de escalonamento do SO.
- **Variabilidade maior no paralelo:** desvio padrão maior no paralelo (744.59 ms) indica influência de overhead de workers e concorrência do sistema; ainda assim, o pior caso paralelo (5852.03 ms) ficou bem abaixo do melhor caso sequencial (13110.58 ms).
- **Decisão de arquitetura relacionada:** faz sentido manter recomendações/relatórios em módulo separado e paralelizável, pois essa carga é diferente do checkout. O checkout continua protegido pela fila serial da Parte 1, onde consistência importa mais que paralelismo bruto.

## 4) Evidência de comunicação entre módulos

### Teste direto no serviço de recomendações (`:3002`)

```text
HEALTH {"status":"ok","servico":"recomendacao-service","pid":10000,"timestamp":"2026-11-28T22:23:25.169Z"}
RELATORIO {"modo":"paralelo","duracaoMs":242.23,"totalProdutos":12,"workers":8,"totalItens":12}
```

### Chamada da API principal (`:3001`) delegando ao serviço (`:3002`) via HTTP/REST

```text
STATUS 200
BODY {"origem":"api-principal","destino":"http://localhost:3002","comunicacao":"HTTP/REST","servico":{"status":"ok","servico":"recomendacao-service","pid":10000,"timestamp":"2026-11-28T22:23:37.687Z"}}
REL_STATUS 200
REL {"origem":"api-principal","destino":"http://localhost:3002","comunicacao":"HTTP/REST","modo":"paralelo","duracaoMs":223.42,"totalProdutos":12,"workers":8}
```

### Logs do serviço de recomendações (evidência de recebimento real)

```text
{"ts":"2026-11-28T22:23:16.337Z","servico":"recomendacao-service","msg":"listen","porta":3002,"url":"http://localhost:3002"}
{"ts":"2026-11-28T22:23:25.168Z","servico":"recomendacao-service","msg":"request","method":"GET","path":"/health"}
{"ts":"2026-11-28T22:23:25.257Z","servico":"recomendacao-service","msg":"request","method":"POST","path":"/relatorio/paralelo"}
{"ts":"2026-11-28T22:23:25.504Z","servico":"recomendacao-service","msg":"relatorio.paralelo","produtos":12,"workers":8,"duracaoMs":242.23}
{"ts":"2026-11-28T22:23:37.687Z","servico":"recomendacao-service","msg":"request","method":"GET","path":"/health"}
{"ts":"2026-11-28T22:23:37.748Z","servico":"recomendacao-service","msg":"request","method":"POST","path":"/relatorio/paralelo"}
{"ts":"2026-11-28T22:23:37.971Z","servico":"recomendacao-service","msg":"relatorio.paralelo","produtos":12,"workers":8,"duracaoMs":223.42}
```

## Como executar

```bash
# API principal
npm start

# Serviço de recomendações (outro terminal)
npm run start:recomendacao

# Benchmark sequencial x paralelo
npm run benchmark:paralelismo
```

Endpoints distribuídos (API principal, delega via HTTP):
- `GET /api/recomendacoes/distribuido/health`
- `POST /api/recomendacoes/distribuido/relatorio/sequencial`
- `POST /api/recomendacoes/distribuido/relatorio/paralelo`

