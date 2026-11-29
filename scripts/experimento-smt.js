// Experimento complementar do benchmark (Parte 2): explica por que 2 workers
// às vezes quase não ganham do sequencial nesta máquina (Ryzen 5 5600X:
// 6 núcleos físicos, 12 threads lógicas com SMT).
//
// Roda o relatório de 460 produtos com N workers 7 vezes seguidas no MESMO
// processo e imprime o tempo de cada execução. Compare (PowerShell, Windows):
//
//   cmd /c "start /wait /b /affinity FFF node scripts/experimento-smt.js 2"   (12 threads lógicas)
//   cmd /c "start /wait /b /affinity 555 node scripts/experimento-smt.js 2"   (1 thread por núcleo físico)
//
// Com FFF os tempos saltam de ~900 ms para ~1600 ms a partir da 4ª execução: o
// Windows passa a colocar os dois workers em threads irmãs do MESMO núcleo
// físico (SMT), que dividem as unidades de execução. Com 555 isso não acontece.
import { Worker } from 'worker_threads';
import { fileURLToPath } from 'url';
import { carregarCatalogoPadrao, expandirCatalogo } from '../src/distributed/shared/catalogo.js';

const WORKER = fileURLToPath(new URL('../src/distributed/shared/scoring-worker.js', import.meta.url));
const ativos = expandirCatalogo(carregarCatalogoPadrao(), 20).filter(p => p.ativo);
const n = Number(process.argv[2] || 2);
const execucoes = Number(process.argv[3] || 7);

async function rodada() {
  const tamanho = Math.ceil(ativos.length / n);
  const t0 = performance.now();
  await Promise.all(Array.from({ length: n }, (_, i) => new Promise((resolve, reject) => {
    const w = new Worker(WORKER, { workerData: { produtos: ativos.slice(i * tamanho, (i + 1) * tamanho), catalogo: ativos, limitePorProduto: 4 } });
    w.once('message', resolve);
    w.once('error', reject);
  })));
  return Math.round(performance.now() - t0);
}

const tempos = [];
for (let i = 0; i < execucoes; i++) tempos.push(await rodada());
console.log(`${ativos.length} produtos, ${n} workers, ms por execução: ${tempos.join(' ')}`);
