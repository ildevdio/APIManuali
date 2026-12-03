# Manuali API — Node.js

API REST em Node.js para gerenciamento de usuários, artesãos, produtos, pedidos e administradores.

## Deploy

| Item | URL |
|---|---|
| API | https://manuali-api.onrender.com |
| Swagger | https://manuali-api.onrender.com/api-docs |
| Health check | https://manuali-api.onrender.com/health |
| Frontend (ManualiFront) | https://manuali-front.vercel.app |

> O Render publica a partir do fork `GazeT3/APIManuali` (branch `master`). Depois de cada merge na `master` deste repositório, abra o fork e clique em **Sync fork → Update branch** para disparar o novo deploy.

A API roda no [Render](https://render.com) com um PostgreSQL gerenciado pelo próprio Render. Tudo está descrito em [`render.yaml`](./render.yaml) (Blueprint):

1. No Render, **New > Blueprint** e selecione este repositório. O Render cria o serviço web `manuali-api` e o banco `manuali-db`.
2. `DATABASE_URL` vem do banco automaticamente e `JWT_SECRET` é gerado pelo Render; não é preciso digitar credenciais.
3. Build: `npm ci` (o `postinstall` roda `prisma generate`).
4. Start: `npm run start:prod`, que aplica as migrations (`prisma migrate deploy`), roda o seed (idempotente: só cria o que falta) e sobe a API.
5. Depois que a API estiver no ar, use a URL dela + `/api/v1` como `NEXT_PUBLIC_API_URL` no deploy do frontend na Vercel.

Limitações do plano gratuito: o serviço "dorme" após ~15 min sem acesso (a primeira requisição depois disso leva ~1 min), e o PostgreSQL free do Render expira 30 dias após a criação. Para apresentar, abra o `/health` alguns minutos antes. Os endpoints de IA com LLM e o serviço distribuído de recomendações (porta 3002) não são publicados: a IA usa o fallback local.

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

- Node.js 20.9+ e npm
- PostgreSQL rodando localmente (usuário `postgres`)

### Passo a passo (máquina recém-clonada)

```powershell
npm install
Copy-Item .env.example .env
```

Edite o `.env` e troque `SUA_SENHA` em `DATABASE_URL` pela senha do usuário `postgres`. O banco `manuali` não precisa existir: o Prisma o cria.

```powershell
npm run db:migrate
npm run db:seed
npm run dev
```

O `.env` é carregado automaticamente (`dotenv`). A API fica em `http://localhost:3001`, com Swagger em `http://localhost:3001/api-docs` e health check em `http://localhost:3001/health`. Para subir o frontend, veja o README do `ManualiFront`.

Contas criadas pelo seed (senha `123456`): `adm@manuali.dev`, `artesao@manuali.dev` e `consumidor@manuali.dev`.

### Scripts

| Script | Comando | Descrição |
|--------|---------|-----------|
| `dev` | `node --watch src/index.js` | Desenvolvimento, com recarga automática |
| `start` | `node src/index.js` | Inicia sem recarga |
| `start:prod` | `prisma migrate deploy && node prisma/seed.js && node src/index.js` | Usado no Render: migrations + seed + API |
| `db:migrate` | `prisma migrate deploy` | Cria o banco (se preciso) e aplica as migrations |
| `db:seed` | `node prisma/seed.js` | Dados de demonstração (idempotente) |
| `test` | `vitest run` | Executa a suíte uma vez |
| `test:watch` | `vitest` | Executa em modo watch |
| `test:coverage` | `vitest run --coverage` | Executa com cobertura |
| `test:ci` | `vitest run --coverage` | Cobertura + JUnit (usado no CI) |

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
| `DATABASE_URL` | — | Conexão PostgreSQL (obrigatória) |
| `PORT` | `3001` | Porta do servidor |
| `JWT_SECRET` | valor de desenvolvimento | Segredo dos tokens JWT do frontend |
| `DB_POOL_SIZE` | `10` | Conexões do Prisma |
| `CACHE_TTL_MS` | `15000` | TTL do cache de produtos (`0` desliga) |

A lista completa, com as variáveis de IA e do serviço de recomendações, está em [`.env.example`](./.env.example).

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

# Projeto Integrador — Parte 2 (Unidade 2) — FCCPD
## Arquitetura distribuída e desempenho

📄 **Relatório completo:** [RELATORIO-PARTE2-FCCPD.md](RELATORIO-PARTE2-FCCPD.md) (diagrama, justificativa, trecho paralelo, metodologia, resultados e interpretação).

```mermaid
flowchart LR
    C[Cliente] -- HTTP/REST --> API["API principal :3001<br/>auth · produtos · carrinho · pedidos<br/>serialQueue (Parte 1)"]
    API -- Prisma --> DB[(PostgreSQL)]
    API == "HTTP POST JSON + x-request-id" ==> REC["Serviço de Recomendações :3002<br/>(processo separado, sem banco)"]
    REC -- fatias --> W["worker_threads 1..N"]
```

| | Onde |
|---|---|
| Comunicação entre serviços (HTTP/REST) | `src/distributed/recomendacao-client.js` → `src/distributed/recomendacao-service/server.js`; rotas em `src/routes/recomendacoes.js` (`/api/recomendacoes/distribuido/*`) |
| Trecho paralelo (`worker_threads`) | `gerarRelatorioParalelo` em `src/distributed/shared/report-runner.js` + `src/distributed/shared/scoring-worker.js` |
| Benchmarks | `scripts/benchmark-paralelismo.js`, `scripts/benchmark-http.js` → resultados em `docs/benchmarks/` |
| Evidência de comunicação | `npm run demo:distribuido` → `docs/evidencias/`; teste `tests/api/distribuido.test.js` |

**Resultados principais** (Ryzen 5 5600X, 6 núcleos / 12 threads, Node 24):

| Cenário | Sequencial | Paralelo | Ganho |
|---|---:|---:|---:|
| Relatório, 920 produtos | 6925 ms | 1644 ms (12 workers) | **4,21x** |
| Relatório via API principal, 460 produtos | 1720 ms | 473 ms | **3,64x** |
| Throughput com 4 clientes simultâneos | 0,55 rel/s | 1,86 rel/s | **3,4x** |
| `/health` do serviço durante relatório de 920 produtos (pior caso) | 7292 ms (travado) | 33 ms | — |
| Relatório, 23 produtos (sem ganho → modo adaptativo usa sequencial) | 4 ms | 32–63 ms | 0,07–0,13x |
| Custo do salto de rede API → serviço | — | — | +2,7 ms |

![Speedup](docs/benchmarks/grafico-speedup.svg)

```bash
npm start                    # API principal :3001
npm run start:recomendacao   # Serviço de recomendações :3002
npm run demo:distribuido     # evidência de comunicação (sobe e derruba os processos)
npm run benchmark            # matriz de paralelismo + HTTP + gráficos (~6 min)
```
