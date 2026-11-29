# Experimento SMT — por que 2 workers às vezes quase não ganham

Comando: `scripts/experimento-smt.js` (460 produtos, 7 execuções seguidas no mesmo processo), executado no Windows com afinidade de CPU controlada.
Máquina: AMD Ryzen 5 5600X — 6 núcleos físicos / 12 threads lógicas (SMT), Node v24.22.1, Windows 11.

| Workers | Afinidade | ms por execução (1ª → 7ª) |
|---:|---|---|
| 2 | `FFF` (12 threads lógicas) | 903 910 939 **1460 1584 1572 1618** |
| 2 | `555` (1 thread por núcleo físico) | 899 891 886 921 916 915 907 |
| 4 | `FFF` (12 threads lógicas) | 551 579 626 565 521 **781 791** |
| 4 | `555` (1 thread por núcleo físico) | 568 529 535 545 513 544 535 |

Quando o processo pode usar as 12 threads lógicas, a partir de algumas execuções o escalonador do Windows coloca workers em threads irmãs do mesmo núcleo físico. Elas dividem as unidades de execução e o tempo sobe ~75%. Restringindo a uma thread lógica por núcleo físico, o tempo fica estável.
