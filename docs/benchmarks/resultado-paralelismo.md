# Benchmark — paralelismo do relatório de recomendações

Gerado por `npm run benchmark:paralelismo` em 2026-11-29T21:11:14.338Z.

## Ambiente e configuração

| Item | Valor |
|---|---|
| CPU | AMD Ryzen 5 5600X 6-Core Processor (12 threads lógicas) |
| RAM | 15.89 GB |
| SO / Node | win32 10.0.26200 / v24.22.1 |
| Catálogo base | 24 produtos de artesanato (src/data/catalogo-artesanato.json), replicado pelos fatores 1, 5, 10, 20, 40 |
| Workers testados | 2, 4, 6, 8, 12 |
| Repetições por célula | 5 medidas + 1 de aquecimento (descartada); cada célula em processo Node novo |
| Recomendações por produto | 4 |

## Destaque (920 produtos)

| Modo | Média (ms) | Mediana (ms) | p95 (ms) | Desvio (ms) | Throughput (prod/s) | Speedup |
|---|---:|---:|---:|---:|---:|---:|
| Sequencial (1 thread) | 6924.52 | 6900.06 | 7043.85 | 77.52 | 132.9 | 1x |
| Paralelo (4 workers) | 2801.62 | 2891.33 | 2975.22 | 163.78 | 328.4 | 2.47x |
| Paralelo (12 workers) — melhor | 1644.25 | 1596.17 | 1793.93 | 91.07 | 559.5 | 4.21x |

## Matriz completa — speedup (tempo sequencial ÷ tempo paralelo)

| Produtos | Sequencial (ms) | 2 workers | 4 workers | 6 workers | 8 workers | 12 workers | Resultado idêntico |
|---:|---:|---:|---:|---:|---:|---:|:---:|
| 23 | 4.16 | 0.13x <sub>(31.65 ms)</sub> | 0.12x <sub>(34.14 ms)</sub> | 0.11x <sub>(37.69 ms)</sub> | 0.09x <sub>(47.22 ms)</sub> | 0.07x <sub>(63.49 ms)</sub> | sim |
| 115 | 103.17 | 1.17x <sub>(88.04 ms)</sub> | 1.51x <sub>(68.52 ms)</sub> | 1.46x <sub>(70.49 ms)</sub> | 1.1x <sub>(93.43 ms)</sub> | 0.9x <sub>(114.69 ms)</sub> | sim |
| 230 | 430.99 | 1.72x <sub>(250.97 ms)</sub> | 2.17x <sub>(198.47 ms)</sub> | 2.54x <sub>(169.6 ms)</sub> | 2.15x <sub>(200.76 ms)</sub> | 2.07x <sub>(208.49 ms)</sub> | sim |
| 460 | 1731.55 | 1.3x <sub>(1336.83 ms)</sub> | 2.64x <sub>(655.31 ms)</sub> | 3.7x <sub>(467.94 ms)</sub> | 3.39x <sub>(511.32 ms)</sub> | 3.36x <sub>(515.28 ms)</sub> | sim |
| 920 | 6924.52 | 1.17x <sub>(5912.26 ms)</sub> | 2.47x <sub>(2801.62 ms)</sub> | 3.31x <sub>(2092.64 ms)</sub> | 4.13x <sub>(1675.59 ms)</sub> | 4.21x <sub>(1644.25 ms)</sub> | sim |

Speedup < 1 significa que o paralelo foi **mais lento** que o sequencial.
