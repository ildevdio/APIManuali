# Projeto Integrador — Parte 2 (Unidade 2)
## Arquitetura distribuída e desempenho do marketplace da economia criativa e do artesanato de Pernambuco (Manuali/Origem)

Resumo: o **Serviço de Recomendações** roda em um processo separado da **API principal** e se comunica com ela por **HTTP/REST + JSON**. Dentro do serviço, o relatório de recomendações em lote é calculado em paralelo com **`worker_threads`**. Com 920 produtos, o paralelo chega a **4,21x** mais rápido que o sequencial. Com catálogo pequeno (23 produtos) ele é **até 15x mais lento**, por isso o serviço só paraleliza acima de 100 produtos. O salto de rede entre os serviços custa **~2,7 ms**, menos de 1% do tempo de um relatório.

Tudo é reproduzível com os comandos da [seção 5](#5-como-reproduzir).

---

## 1) Arquitetura distribuída

### 1.1 Diagrama

```mermaid
flowchart LR
    C["Cliente<br/>front · Swagger · curl"] -- "HTTP/REST" --> API

    subgraph P1["Processo 1 · API principal · Express :3001"]
        API["Rotas Express<br/>auth · produtos · carrinho · pedidos<br/>/api/recomendacoes/distribuido/*"]
        SQ["serialQueue (Parte 1)<br/>checkout e estoque serializados"]
        CL["recomendacao-client.js<br/>timeout · x-request-id<br/>erros 503 / 502 / 504"]
        API --> SQ
        API --> CL
    end

    DB[("PostgreSQL<br/>Prisma")]
    API -- "lê produtos ativos" --> DB
    SQ --> DB

    CL <== "HTTP POST JSON<br/>pedido: produtos, limite, workers<br/>resposta: relatório, duração, modoExecutado" ==> SV

    subgraph P2["Processo 2 · Serviço de Recomendações · Express :3002"]
        SV["server.js<br/>GET /health<br/>POST /relatorio/sequencial<br/>POST /relatorio/paralelo"]
        RR["report-runner.js<br/>paraleliza se ≥ 100 produtos"]
        CAT[("catálogo próprio<br/>artesanato PE")]
        W["worker_threads<br/>worker 1 · worker 2 · … · worker N"]
        SV --> RR
        SV -. "sem produtos do banco" .-> CAT
        RR -- "fatias de produtos" --> W
    end
```

### 1.2 Módulos/serviços e responsabilidades

| Módulo / serviço | Responsabilidade | Onde está |
|---|---|---|
| **API principal** (processo 1) | Porta de entrada HTTP. Dona dos dados (Prisma/PostgreSQL), da autenticação e das regras transacionais (produtos, carrinho, pedidos, checkout). Orquestra o pedido de relatório: lê os produtos ativos no banco e os envia ao serviço. | `src/index.js`, `src/app.js`, `src/routes/*`, `src/services/*` |
| **Cliente HTTP de recomendações** | Único ponto da API que fala com o serviço remoto. Define URL, timeout e cabeçalhos de rastreio (`x-origem`, `x-request-id`). Converte falhas de rede em erros claros: 503 (fora do ar), 504 (timeout) e 502 (erro remoto). | `src/distributed/recomendacao-client.js` |
| **Serviço de Recomendações** (processo 2) | Processamento CPU-bound e somente leitura: calcula, para cada produto, os N mais similares do catálogo. Expõe API HTTP própria e não acessa o banco. | `src/distributed/recomendacao-service/server.js` |
| **Motor de scoring** | Função pura de similaridade: categoria (45%), sobreposição de palavras de nome/descrição (35%), proximidade de preço (15%) e estoque (5%). | `src/distributed/shared/scoring.js` |
| **Runner sequencial/paralelo** | Executa o relatório em 1 thread ou divide os produtos em fatias para `worker_threads`. Escolhe o modo pelo tamanho do catálogo. | `src/distributed/shared/report-runner.js`, `scoring-worker.js` |
| **Fila serial (Parte 1)** | Serializa operações críticas (checkout por usuário, estoque) para manter a consistência sob concorrência. Continua dentro da API principal. | `src/utils/serialQueue.js` (usada em `PedidoService`, `compat.js` e outros) |

### 1.3 Comunicação entre os serviços

- **Protocolo:** HTTP/1.1 REST com corpo JSON. A API usa `fetch` nativo do Node com timeout de 30 s (`RECOMENDACAO_SERVICE_TIMEOUT_MS`).
- **Fluxo de um relatório:** cliente → `POST /api/recomendacoes/distribuido/relatorio/paralelo` (API principal) → a API lê os produtos ativos no PostgreSQL → `POST http://localhost:3002/relatorio/paralelo` com `{ produtos, limitePorProduto, workers }` → o serviço calcula e responde → a API devolve ao cliente com os metadados `origem`, `destino`, `fonteSolicitada` e `requestId`.
- **Rastreabilidade:** cada chamada leva um `x-request-id`. Os dois processos registram em log JSON o mesmo ID: a API registra `chamada.recomendacao-service` e o serviço registra `request` com `origem: api-principal`.
- **Fallback de dados:** se o banco estiver vazio ou fora do ar, ou se o cliente pedir `{"fonte":"catalogo"}`, a API não envia produtos e o serviço usa o próprio catálogo de artesanato (23 peças ativas de Caruaru, Bezerros, Pesqueira, Glória do Goitá, Olinda etc.).
- **Falha do serviço:** a API responde **503** com mensagem clara, e as demais rotas (produtos, checkout) continuam funcionando. Isso está comprovado em teste automatizado e na demonstração.

### 1.4 Por que separar assim (e só isso)

| Decisão | Justificativa |
|---|---|
| **Recomendações em processo próprio** | É uma carga **CPU-bound**: o relatório faz *n²* comparações. Rodar isso no processo da API faria o checkout disputar CPU e event loop com o cálculo. A [seção 3.3 C](#c-o-serviço-continua-respondendo-durante-um-relatório) mostra que um relatório sequencial deixa o processo **7,3 s sem responder**. Separado, um relatório pesado nunca atrasa um pedido. |
| **Serviço sem acesso ao banco** | A API principal continua sendo a única dona dos dados e das regras. O serviço é *stateless*, recebe tudo por HTTP e pode ganhar mais CPU ou mais réplicas sem mexer em credenciais, migrações ou transações. |
| **Falha isolada** | Se o serviço cair, só a funcionalidade de recomendação degrada (503). Vender continua possível. |
| **Checkout, estoque e auth NÃO foram separados** | Precisam de consistência forte (transação + fila serial da Parte 1). Separá-los exigiria transação distribuída ou saga, um risco desproporcional para o período, como o próprio PI alerta. Além disso, cada salto de rede custa ~2,7 ms ([seção 3.3 A](#a-quanto-custa-o-salto-de-rede)), o que é relevante para operações pequenas e frequentes como CRUD. |
| **HTTP/REST em vez de fila** | O relatório é uma consulta pedido–resposta: o cliente espera o resultado. HTTP é simples, depurável (Swagger, curl, logs) e suficiente. A fila da Parte 1 continua onde faz sentido: serializar escritas concorrentes. |

---

## 2) Paralelismo com ganho

### 2.1 Tarefa paralelizada

O **relatório de recomendações em lote** é uma tarefa real do produto. Para cada produto ativo do marketplace, o sistema ranqueia todos os outros pela similaridade e guarda os 4 melhores. Para *n* produtos são *n·(n−1)* comparações, todas **independentes entre si**. Por isso o problema é ideal para paralelismo de dados: cada worker processa uma fatia dos produtos-base contra o catálogo inteiro, sem estado compartilhado nem locks.

### 2.2 Onde está o trecho paralelo

| O quê | Arquivo |
|---|---|
| Divisão em fatias + `Promise.all` de `worker_threads` (**trecho paralelo**) | [`src/distributed/shared/report-runner.js`](src/distributed/shared/report-runner.js), função `gerarRelatorioParalelo` |
| Código executado em cada worker | [`src/distributed/shared/scoring-worker.js`](src/distributed/shared/scoring-worker.js) |
| Versão sequencial (antes) | `gerarRelatorioSequencial` no mesmo arquivo, que chama `gerarRelatorioRecomendacoes` de [`scoring.js`](src/distributed/shared/scoring.js) |
| Escolha adaptativa (sequencial abaixo de 100 produtos) | `gerarRelatorioAdaptativo`, limiar em `PARALELO_MIN_PRODUTOS` |
| Exposição via HTTP | `POST /relatorio/sequencial` e `POST /relatorio/paralelo` em [`server.js`](src/distributed/recomendacao-service/server.js) |

**Corretude:** o relatório paralelo é **idêntico** ao sequencial (comparação do JSON completo) em todas as células do benchmark e em teste automatizado (`tests/unit/report-runner.test.js`, `tests/api/distribuido.test.js`).

### 2.3 Antes × depois (920 produtos)

| Modo | Média (ms) | Mediana (ms) | p95 (ms) | Throughput (produtos/s) | Speedup |
|---|---:|---:|---:|---:|---:|
| **Antes** — sequencial (1 thread) | 6924,5 | 6900,1 | 7043,9 | 132,9 | 1,00x |
| Depois — paralelo, 4 workers | 2801,6 | 2891,3 | 2975,2 | 328,4 | 2,47x |
| Depois — paralelo, 6 workers | 2092,6 | — | — | 439,6 | 3,31x |
| **Depois** — paralelo, 12 workers | **1644,3** | 1596,2 | 1793,9 | **559,5** | **4,21x** |

A latência caiu **76%** e o throughput subiu **4,2x**. Pela API principal, com 460 produtos, o relatório vai de **1720 ms** para **473 ms** (3,64x, [seção 3.3 B](#b-relatório-ponta-a-ponta-pela-api-principal)).

![Speedup por número de workers](docs/benchmarks/grafico-speedup.svg)

---

## 3) Avaliação de desempenho

### 3.1 Metodologia

| Item | Como foi feito |
|---|---|
| **O que foi medido** | (1) Latência de geração do relatório (ms) e throughput (produtos/s), sequencial × paralelo. (2) Latência ponta a ponta (mediana, p95, p99) e throughput (req/s) por HTTP, direto no serviço × via API principal. (3) Latência do `/health` do serviço enquanto um relatório roda. |
| **Ferramentas** | Scripts Node versionados: [`scripts/benchmark-paralelismo.js`](scripts/benchmark-paralelismo.js) (matriz) e [`scripts/benchmark-http.js`](scripts/benchmark-http.js) (HTTP, com gerador de carga próprio sobre `fetch` e N clientes simultâneos). Tempo medido com `performance.now()`. |
| **Volume de dados** | Catálogo de 24 peças de artesanato pernambucano (23 ativas), replicado de forma determinística por 1, 5, 10, 20 e 40, o que dá **23, 115, 230, 460 e 920 produtos** (de 506 a 845 mil comparações). Mesma entrada para todos os modos. |
| **Variáveis** | Tamanho do catálogo × número de workers (1 = sequencial, 2, 4, 6, 8, 12). HTTP: 1 e 4 clientes simultâneos. |
| **Repetições** | Matriz: 1 aquecimento descartado + 5 medidas por célula, **cada célula em um processo Node novo** (ver 3.4). HTTP: aquecimento de 20 requisições + 500 requisições de `/health` com 10 clientes, e 8 relatórios por cenário. |
| **Ambiente** | AMD Ryzen 5 5600X (6 núcleos físicos / 12 threads lógicas), 16 GB RAM, Windows 11 (10.0.26200), Node v24.22.1. API, serviço e gerador de carga em processos separados na mesma máquina (sem latência de rede física). |
| **Resultados brutos** | [`docs/benchmarks/resultado-paralelismo.md`](docs/benchmarks/resultado-paralelismo.md) / `.json`, [`docs/benchmarks/resultado-http.md`](docs/benchmarks/resultado-http.md) / `.json`, [`docs/benchmarks/resultado-smt.md`](docs/benchmarks/resultado-smt.md) |

### 3.2 Matriz: speedup por tamanho do catálogo e número de workers

Speedup = tempo sequencial ÷ tempo paralelo. Valores abaixo de 1,00x significam que o paralelo foi mais lento.

| Produtos | Sequencial (ms) | 2 workers | 4 workers | 6 workers | 8 workers | 12 workers |
|---:|---:|---:|---:|---:|---:|---:|
| 23 | 4,2 | 0,13x | 0,12x | 0,11x | 0,09x | **0,07x** |
| 115 | 103,2 | 1,17x | **1,51x** | 1,46x | 1,10x | 0,90x |
| 230 | 431,0 | 1,72x | 2,17x | **2,54x** | 2,15x | 2,07x |
| 460 | 1731,6 | 1,30x | 2,64x | **3,70x** | 3,39x | 3,36x |
| 920 | 6924,5 | 1,17x | 2,47x | 3,31x | 4,13x | **4,21x** |

### 3.3 Arquitetura distribuída medida por HTTP

#### A) Quanto custa o salto de rede

`GET /health`, 500 requisições, 10 clientes simultâneos:

| Caminho | Mediana | p95 | p99 | Throughput |
|---|---:|---:|---:|---:|
| Cliente → Serviço (direto) | 2,19 ms | 3,61 ms | 6,39 ms | 4162 req/s |
| Cliente → API principal → Serviço | 4,90 ms | 7,72 ms | 11,32 ms | 1865 req/s |
| **Custo do salto extra** | **+2,71 ms** | | | −55% |

#### B) Relatório ponta a ponta pela API principal

460 produtos, 8 relatórios por cenário:

| Endpoint | Clientes simultâneos | Mediana | p95 | Throughput | Cálculo no serviço | Fila + rede + JSON |
|---|---:|---:|---:|---:|---:|---:|
| sequencial | 1 | 1720 ms | 1775 ms | 0,58 rel/s | 1717 ms | 2,9 ms |
| paralelo (12 workers) | 1 | **473 ms** | 573 ms | **2,03 rel/s** | 470 ms | 3,3 ms |
| sequencial | 4 | 7071 ms | 7281 ms | 0,55 rel/s | 1753 ms | **5319 ms** |
| paralelo (12 workers) | 4 | **2028 ms** | 2476 ms | **1,86 rel/s** | 2025 ms | 3,5 ms |

#### C) O serviço continua respondendo durante um relatório?

Um relatório de 920 produtos roda enquanto um cliente consulta `GET /health` a cada 25 ms:

| Modo do relatório | Duração | Sondas respondidas | /health mediana | /health máx |
|---|---:|---:|---:|---:|
| sequencial | 7320 ms | **1** | 7292 ms | **7292 ms** |
| paralelo | 1661 ms | **51** | 1,19 ms | **33 ms** |

![Responsividade do serviço](docs/benchmarks/grafico-responsividade.svg)

### 3.4 Interpretação: onde houve ganho, onde não houve e por quê

**Onde houve ganho**

1. **Catálogos a partir de ~200 produtos: ganho de 2,5x a 4,2x.** A tarefa é CPU-bound e independente por produto. O custo fixo de iniciar os workers (~30 ms) fica pequeno perto de segundos de cálculo, e o ganho cresce com o volume (920 produtos: 4,21x).
2. **O ganho para nos núcleos físicos.** Com 460 produtos, o melhor resultado é com **6 workers (3,70x)**, exatamente o número de núcleos físicos. 8 e 12 workers não ajudam: as threads lógicas extras (SMT) dividem as unidades de execução do mesmo núcleo. Com 920 produtos, 12 workers ainda ganham um pouco (4,21x contra 3,31x com 6), mas a eficiência por worker cai de 55% para 35%. O speedup não é linear por três motivos: (a) Lei de Amdahl, porque criar workers, copiar o catálogo para cada um (*structured clone*) e juntar resultados é trabalho serial; (b) SMT; (c) a CPU reduz o *boost* com vários núcleos carregados.
3. **O paralelismo também melhora a arquitetura, não só a latência** (3.3 C). No modo sequencial, o cálculo ocupa o event loop: o serviço passou **7,3 s sem responder** ao `/health`, e só 1 sonda foi atendida. No paralelo, o cálculo sai da thread principal, o `/health` responde em 1,2 ms (mediana) e 51 sondas são atendidas. Num servidor real, isso evita *health checks* falhando e requisições enfileiradas. É também o motivo de o cálculo **não** ficar no processo da API principal.
4. **Sob concorrência, o sequencial enfileira** (3.3 B, 4 clientes). O cálculo leva os mesmos 1,7 s, mas cada requisição espera **5,3 s na fila** pelo event loop ocupado. O paralelo mantém a fila praticamente zerada e entrega **3,4x mais relatórios por segundo** (1,86 contra 0,55).

**Onde não houve ganho**

5. **Catálogo pequeno (23 produtos): o paralelo é 7,6x a 15x mais lento** (4 ms contra 32–63 ms). Cada worker é um isolate V8 novo, que custa dezenas de ms para iniciar, mais do que o trabalho inteiro. Por isso o serviço tem um **modo adaptativo**: abaixo de **100 produtos** (`PARALELO_MIN_PRODUTOS`) roda sequencial e informa `"modoExecutado": "sequencial (abaixo do limiar)"`. O limiar saiu da própria matriz: com 115 produtos o ganho já é pequeno (1,17–1,51x), e com 12 workers fica em torno de 1x (0,90x nesta execução, 1,06x numa reexecução), ou seja, sem ganho real.
6. **Workers demais em catálogo médio pioram.** Com 115 produtos, 12 workers (~1x: 0,90x nesta execução, 1,06x numa reexecução) são piores que 4 (1,51x; 1,57x na reexecução): o overhead cresce com o número de workers e o trabalho por worker encolhe. Nesse tamanho as diferenças de ±0,15x ficam dentro da variação entre execuções, então a conclusão vale pela tendência, não pelo valor exato.
7. **Concorrência + paralelismo não somam além da CPU.** Com 4 clientes × 12 workers (48 threads em 12 threads lógicas), o throughput ficou em 1,86 rel/s, até um pouco abaixo dos 2,03 rel/s com 1 cliente. A CPU já estava saturada, e mais threads só aumentam a troca de contexto. Para escalar além disso é preciso **mais máquinas ou réplicas do serviço**, e a separação em processo próprio, *stateless* e sem banco permite justamente isso.
8. **Achado de metodologia: SMT e escalonamento do Windows** ([`resultado-smt.md`](docs/benchmarks/resultado-smt.md)). Na primeira versão do benchmark, todas as células rodavam no mesmo processo, e os cenários com 2 workers davam só ~1,05x. Investigando, vimos que, após algumas execuções no mesmo processo, o Windows passa a colocar os workers em **threads irmãs do mesmo núcleo físico**, e o tempo sobe ~75% (900 → 1600 ms). Restringindo a afinidade a 1 thread por núcleo físico (`start /affinity 555`), o efeito some. Por isso cada célula da matriz roda em **processo novo**. Mesmo assim, a coluna de 2 workers ainda oscila (1,17x–1,72x), porque com poucas threads o efeito aparece já dentro das 6 execuções da célula. Com 4 ou mais workers as threads se espalham e o resultado é estável.

**O que isso diz sobre a arquitetura**

9. **O custo da distribuição é baixo onde distribuímos e alto onde não distribuímos.** O salto HTTP extra custa ~2,7 ms. No relatório (470–1720 ms), isso fica **entre 0,2% e 0,7%** do tempo total (3.3 B, coluna "fila + rede + JSON" com 1 cliente). Já numa chamada leve como `/health`, o salto **dobra a latência** e reduz o throughput em 55% (3.3 A). Esse é o argumento quantitativo para separar só o módulo pesado e deixar CRUD e checkout na API principal.

**Limitações**

10. Tudo rodou em uma máquina só: o salto de rede medido é *loopback*. Em rede real há alguns ms a mais por chamada, o que reforça o item 9. Quando os produtos vêm do banco, o payload HTTP cresce ~250 bytes por produto (~230 KB para 920), e com catálogos muito maiores a serialização JSON e a cópia para os workers passariam a pesar. Os próximos passos seriam um *pool* de workers reutilizáveis (elimina os ~30 ms de criação) e pré-tokenizar o catálogo uma vez por fatia.

---

## 4) Evidência de que a comunicação funciona

1. **Demonstração automatizada:** `npm run demo:distribuido` sobe os dois processos, faz 8 chamadas reais pela API principal (incluindo derrubar o serviço) e grava:
   - [`docs/evidencias/demo-distribuido.md`](docs/evidencias/demo-distribuido.md): requisições, status e respostas JSON, com PIDs diferentes para cada processo;
   - [`docs/evidencias/log-api-principal.txt`](docs/evidencias/log-api-principal.txt) e [`docs/evidencias/log-recomendacao-service.txt`](docs/evidencias/log-recomendacao-service.txt): os logs dos dois lados, correlacionáveis pelo `requestId`.
2. **Teste automatizado:** [`tests/api/distribuido.test.js`](tests/api/distribuido.test.js) sobe o serviço como servidor HTTP real numa porta própria e verifica: health remoto; relatório com produtos do banco enviados pela API; paralelo igual ao sequencial; modo adaptativo; e **503 com o serviço fora do ar, com `/api/products` ainda respondendo 200**.
3. **Swagger:** os 3 endpoints `/api/recomendacoes/distribuido/*` estão documentados em `/api-docs`.

Trecho dos logs (mesmo `requestId` nos dois processos):

```text
api-principal         {"msg":"chamada.recomendacao-service","method":"POST","url":"http://localhost:3102/relatorio/paralelo","requestId":"…","status":200,"duracaoMs":…}
recomendacao-service  {"msg":"request","method":"POST","path":"/relatorio/paralelo","status":200,"origem":"api-principal","requestId":"…","duracaoMs":…}
```

---

## 5) Como reproduzir

Pré-requisitos: Node ≥ 20, `npm install`, PostgreSQL configurado no `.env` (ver `.env.example`).

```bash
# Subir os dois serviços (dois terminais)
npm start                      # API principal       :3001
npm run start:recomendacao     # Serviço de recomend. :3002

# Evidência de comunicação (sobe/derruba os processos sozinho)
npm run demo:distribuido

# Benchmarks (~6 min) + gráficos
npm run benchmark:paralelismo  # matriz tamanho × workers
npm run benchmark:http         # salto de rede, ponta a ponta, responsividade
npm run benchmark:graficos     # gera docs/benchmarks/*.svg
# ou tudo: npm run benchmark

# Testes da parte distribuída
npx vitest run tests/api/distribuido.test.js tests/unit/report-runner.test.js
```

Exemplo manual com os serviços no ar:

```bash
curl http://localhost:3001/api/recomendacoes/distribuido/health
curl -X POST http://localhost:3001/api/recomendacoes/distribuido/relatorio/paralelo \
     -H "Content-Type: application/json" -d '{"fonte":"catalogo","fatorExpansao":20}'
```
