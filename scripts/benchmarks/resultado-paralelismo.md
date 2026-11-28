# Benchmark - Paralelismo (Parte 2)

## Ambiente

| Item | Valor |
|---|---|
| Data | 2026-11-28T22:23:01.616Z |
| Node | v25.8.1 |
| Plataforma | win32 10.0.26200 |
| Arquitetura | x64 |
| CPUs | 8 |
| RAM total (GB) | 15.79 |

## Configuração

| Parâmetro | Valor |
|---|---|
| Produtos base | 12 |
| Fator de expansão | 40 |
| Produtos no benchmark | 480 |
| Limite por produto | 4 |
| Repetições medidas | 7 |
| Warmup | 2 |
| Workers (paralelo) | 4 |

## Resultados

| Modo | Média (ms) | Mediana (ms) | Mín (ms) | Máx (ms) | Desvio padrão (ms) | Throughput (prod/s) |
|---|---:|---:|---:|---:|---:|---:|
| Sequencial | 13615.62 | 13560.58 | 13110.58 | 14075.82 | 342.1 | 35.25 |
| Paralelo (4 workers) | 4733.37 | 4260.73 | 4027.6 | 5852.03 | 744.59 | 101.41 |

## Comparação

| Métrica | Valor |
|---|---:|
| Speedup (seq/par) | 2.88x |
| Redução de latência média | 65.24% |
| Ganho de throughput | 187.69% |

## Observações

- O que foi medido: latência por execução do relatório de recomendações em lote e throughput (produtos processados/segundo).
- Como foi medido: script Node.js (`scripts/benchmark-paralelismo.js`), usando `performance.now()`, com warmup e repetições. O modo sequencial processa produtos em loop único; o paralelo distribui chunks em `worker_threads`.
- Mesma entrada para ambos os modos: catálogo mockado expandido deterministicamente para 480 produtos.
- A corretude foi verificada comparando total de itens gerados: sequencial=480, paralelo=480.