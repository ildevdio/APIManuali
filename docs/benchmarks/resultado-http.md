# Benchmark — arquitetura distribuída (HTTP de ponta a ponta)

Gerado por `npm run benchmark:http` em 2026-11-29T21:14:25.244Z. Os dois serviços rodam como processos Node separados na mesma máquina (AMD Ryzen 5 5600X 6-Core Processor, 12 threads, 15.89 GB, win32 10.0.26200, Node v24.22.1); cliente de carga em um terceiro processo usando `fetch` com keep-alive.

## A) Custo do salto de rede — `/health` (500 requisições, 10 clientes simultâneos)

| Caminho | Mediana (ms) | p95 (ms) | p99 (ms) | Throughput (req/s) |
|---|---:|---:|---:|---:|
| Cliente → Serviço de Recomendações (direto) | 2.19 | 3.61 | 6.39 | 4161.77 |
| Cliente → API principal → Serviço (1 salto extra) | 4.9 | 7.72 | 11.32 | 1865.08 |
| **Overhead do salto (mediana)** | **+2.71 ms** | | | |

## B) Relatório via API principal (460 produtos, 8 requisições por cenário)

| Endpoint | Clientes simultâneos | Mediana (ms) | p95 (ms) | Throughput (relatórios/s) | Tempo de cálculo no serviço (ms) | Fila de espera + rede + JSON (ms) |
|---|---:|---:|---:|---:|---:|---:|
| sequencial | 1 | 1719.97 | 1774.74 | 0.58 | 1717.04 | 2.93 |
| paralelo (12 workers) | 1 | 472.85 | 573.48 | 2.03 | 469.54 | 3.31 |
| sequencial | 4 | 7071.43 | 7281.18 | 0.55 | 1752.57 | 5318.86 |
| paralelo (12 workers) | 4 | 2028.18 | 2475.8 | 1.86 | 2024.72 | 3.46 |

## C) Responsividade do serviço durante um relatório de 920 produtos

Enquanto o relatório roda, um cliente sonda `GET /health` do serviço a cada 25 ms.

| Modo do relatório | Duração do relatório (ms) | Sondas respondidas | /health mediana (ms) | /health p95 (ms) | /health máx (ms) |
|---|---:|---:|---:|---:|---:|
| sequencial | 7319.7 | 1 | 7292.33 | 7292.33 | 7292.33 |
| paralelo | 1660.9 | 51 | 1.19 | 2.78 | 33.31 |
