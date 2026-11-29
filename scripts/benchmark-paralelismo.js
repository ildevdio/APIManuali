// Benchmark do trecho paralelo (Parte 2 — FCCPD).
//
// O que mede: tempo de geração do relatório de recomendações em lote (ms) e
// throughput (produtos/s), no modo sequencial (1 thread) e paralelo
// (worker_threads), variando o TAMANHO DO CATÁLOGO e o NÚMERO DE WORKERS.
// Como: performance.now() em volta da chamada, mesma entrada para todos os
// modos, warmup descartado, N repetições por célula da matriz. Cada célula
// (tamanho x workers) roda em um PROCESSO NODE NOVO: medir tudo no mesmo
// processo contaminava as células (workers criados logo após o sequencial
// ficavam ~1,8x mais lentos). Também confere que o relatório paralelo é
// idêntico ao sequencial.
//
// Uso: npm run benchmark:paralelismo
// Env opcionais: BENCH_FATORES="1,5,10,20,40" BENCH_WORKERS="2,4,6,8,12"
//                BENCH_REPETICOES=5 BENCH_WARMUP=1 BENCH_LIMITE=4
import fs from 'fs';
import { execFileSync } from 'child_process';
import os from 'os';
import path from 'path';
import { performance } from 'perf_hooks';
import { fileURLToPath } from 'url';
import { gerarRelatorioSequencial, gerarRelatorioParalelo } from '../src/distributed/shared/report-runner.js';
import { carregarCatalogoPadrao, expandirCatalogo } from '../src/distributed/shared/catalogo.js';
import { stats, ambiente } from './lib/estatistica.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const OUT_DIR = path.resolve(__dirname, '../docs/benchmarks');

const lista = (v, padrao) => (v ? v.split(',').map(Number).filter(Boolean) : padrao);
const cpus = os.cpus().length;
const FATORES = lista(process.env.BENCH_FATORES, [1, 5, 10, 20, 40]);
const WORKERS = lista(process.env.BENCH_WORKERS, [2, 4, 6, 8, 12]).filter(w => w <= cpus);
const REPETICOES = Number(process.env.BENCH_REPETICOES || 5);
const WARMUP = Number(process.env.BENCH_WARMUP || 1);
const LIMITE = Number(process.env.BENCH_LIMITE || 4);

async function medir(fn) {
  for (let i = 0; i < WARMUP; i++) await fn();
  const tempos = [];
  for (let i = 0; i < REPETICOES; i++) {
    const t0 = performance.now();
    await fn();
    tempos.push(performance.now() - t0);
  }
  return stats(tempos);
}

function md(res) {
  const { ambiente: a, configuracao: c, matriz, destaque } = res;
  const l = [];
  l.push('# Benchmark — paralelismo do relatório de recomendações');
  l.push('');
  l.push(`Gerado por \`npm run benchmark:paralelismo\` em ${a.data}.`);
  l.push('');
  l.push('## Ambiente e configuração');
  l.push('');
  l.push('| Item | Valor |');
  l.push('|---|---|');
  l.push(`| CPU | ${a.cpu} (${a.cpusLogicas} threads lógicas) |`);
  l.push(`| RAM | ${a.ramTotalGb} GB |`);
  l.push(`| SO / Node | ${a.plataforma} / ${a.node} |`);
  l.push(`| Catálogo base | ${c.produtosBase} produtos de artesanato (src/data/catalogo-artesanato.json), replicado pelos fatores ${c.fatores.join(', ')} |`);
  l.push(`| Workers testados | ${c.workers.join(', ')} |`);
  l.push(`| Repetições por célula | ${c.repeticoes} medidas + ${c.warmup} de aquecimento (descartada); cada célula em processo Node novo |`);
  l.push(`| Recomendações por produto | ${c.limitePorProduto} |`);
  l.push('');
  l.push(`## Destaque (${destaque.produtos} produtos)`);
  l.push('');
  l.push('| Modo | Média (ms) | Mediana (ms) | p95 (ms) | Desvio (ms) | Throughput (prod/s) | Speedup |');
  l.push('|---|---:|---:|---:|---:|---:|---:|');
  for (const linha of destaque.linhas) {
    l.push(`| ${linha.modo} | ${linha.meanMs} | ${linha.medianMs} | ${linha.p95Ms} | ${linha.stdDevMs} | ${linha.throughput} | ${linha.speedup}x |`);
  }
  l.push('');
  l.push('## Matriz completa — speedup (tempo sequencial ÷ tempo paralelo)');
  l.push('');
  l.push(`| Produtos | Sequencial (ms) | ${c.workers.map(w => `${w} workers`).join(' | ')} | Resultado idêntico |`);
  l.push(`|---:|---:|${c.workers.map(() => '---:').join('|')}|:---:|`);
  for (const m of matriz) {
    const cel = c.workers.map(w => {
      const p = m.paralelo.find(x => x.workers === w);
      return `${p.speedup}x <sub>(${p.meanMs} ms)</sub>`;
    });
    l.push(`| ${m.produtos} | ${m.sequencial.meanMs} | ${cel.join(' | ')} | ${m.identico ? 'sim' : '**NÃO**'} |`);
  }
  l.push('');
  l.push('Speedup < 1 significa que o paralelo foi **mais lento** que o sequencial.');
  l.push('');
  return l.join('\n');
}

// Mede uma célula isolada (chamado pelo processo orquestrador).
async function medirCelula(fator, workers) {
  const produtos = expandirCatalogo(carregarCatalogoPadrao(), fator);
  const r = workers === 1
    ? await medir(() => gerarRelatorioSequencial(produtos, LIMITE))
    : await medir(() => gerarRelatorioParalelo(produtos, LIMITE, workers));
  process.stdout.write(JSON.stringify(r));
}

function celula(fator, workers) {
  const out = execFileSync(process.execPath, [__filename, '--celula', String(fator), String(workers)], { encoding: 'utf8', maxBuffer: 1 << 20 });
  return JSON.parse(out);
}

async function main() {
  const base = carregarCatalogoPadrao();
  const matriz = [];

  for (const fator of FATORES) {
    const produtos = expandirCatalogo(base, fator);
    const ativos = produtos.filter(p => p.ativo !== false).length;
    process.stdout.write(`
${ativos} produtos: sequencial...`);
    const seq = celula(fator, 1);
    const linha = { fator, produtos: ativos, sequencial: { ...seq, throughput: Number((ativos / (seq.meanMs / 1000)).toFixed(1)) }, paralelo: [], identico: true };

    // Corretude: relatório paralelo deve ser idêntico ao sequencial (fora da medição).
    const seqItens = JSON.stringify(gerarRelatorioSequencial(produtos, LIMITE).itens);
    for (const w of WORKERS) {
      if (JSON.stringify((await gerarRelatorioParalelo(produtos, LIMITE, w)).itens) !== seqItens) linha.identico = false;
    }

    for (const w of WORKERS) {
      process.stdout.write(` ${w}w...`);
      const par = celula(fator, w);
      linha.paralelo.push({
        workers: w,
        ...par,
        throughput: Number((ativos / (par.meanMs / 1000)).toFixed(1)),
        speedup: Number((seq.meanMs / par.meanMs).toFixed(2)),
        eficiencia: Number((seq.meanMs / par.meanMs / w).toFixed(2)),
      });
    }
    matriz.push(linha);
  }

  const maior = matriz[matriz.length - 1];
  const melhor = maior.paralelo.reduce((a, b) => (b.speedup > a.speedup ? b : a));
  const destaqueWorkers = [...new Set([4, melhor.workers])].filter(w => maior.paralelo.some(p => p.workers === w));
  const destaque = {
    produtos: maior.produtos,
    linhas: [
      { modo: 'Sequencial (1 thread)', ...maior.sequencial, speedup: 1 },
      ...destaqueWorkers.map(w => {
        const p = maior.paralelo.find(x => x.workers === w);
        return { modo: `Paralelo (${w} workers)${w === melhor.workers ? ' — melhor' : ''}`, ...p };
      }),
    ],
  };

  const resultado = {
    ambiente: await ambiente(),
    configuracao: { produtosBase: base.length, fatores: FATORES, workers: WORKERS, repeticoes: REPETICOES, warmup: WARMUP, limitePorProduto: LIMITE },
    matriz,
    destaque,
  };

  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.writeFileSync(path.join(OUT_DIR, 'resultado-paralelismo.json'), JSON.stringify(resultado, null, 2));
  const texto = md(resultado);
  fs.writeFileSync(path.join(OUT_DIR, 'resultado-paralelismo.md'), texto);
  console.log('\n\n' + texto);
  console.log('Arquivos: docs/benchmarks/resultado-paralelismo.{json,md}');
}

const idx = process.argv.indexOf('--celula');
const execucao = idx > 0
  ? medirCelula(Number(process.argv[idx + 1]), Number(process.argv[idx + 2]))
  : main();
execucao.catch(err => {
  console.error(err);
  process.exit(1);
});
