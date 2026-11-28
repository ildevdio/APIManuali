import fs from 'fs';
import os from 'os';
import path from 'path';
import { performance } from 'perf_hooks';
import { fileURLToPath } from 'url';
import { gerarRelatorioSequencial, gerarRelatorioParalelo } from '../src/distributed/shared/report-runner.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_FILE = path.resolve(__dirname, '../src/data/produtos-ia.json');

function carregarCatalogo() {
  return JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
}

function expandirCatalogo(base, fator = 40) {
  const out = [];
  for (let i = 0; i < fator; i++) {
    for (const p of base) {
      out.push({
        ...p,
        id: `${p.id}-r${i + 1}`,
        nome: `${p.nome} [lote ${i + 1}]`,
        ativo: p.ativo !== false,
      });
    }
  }
  return out;
}

function stats(valores) {
  const sorted = [...valores].sort((a, b) => a - b);
  const sum = sorted.reduce((a, b) => a + b, 0);
  const mean = sum / sorted.length;
  const median = sorted.length % 2
    ? sorted[(sorted.length - 1) / 2]
    : (sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2;
  const variance = sorted.reduce((acc, v) => acc + (v - mean) ** 2, 0) / sorted.length;
  return {
    runs: sorted.length,
    meanMs: Number(mean.toFixed(2)),
    medianMs: Number(median.toFixed(2)),
    minMs: Number(sorted[0].toFixed(2)),
    maxMs: Number(sorted[sorted.length - 1].toFixed(2)),
    stdDevMs: Number(Math.sqrt(variance).toFixed(2)),
  };
}

async function medir(fn, repeticoes) {
  const tempos = [];
  let ultimoResultado;
  for (let i = 0; i < repeticoes; i++) {
    const inicio = performance.now();
    ultimoResultado = await fn();
    tempos.push(performance.now() - inicio);
  }
  return { tempos, ultimoResultado };
}

function tabelaMarkdown(resultado) {
  const { ambiente, configuracao, sequencial, paralelo, comparacao } = resultado;
  const linhas = [];
  linhas.push(`# Benchmark - Paralelismo (Parte 2)`);
  linhas.push('');
  linhas.push(`## Ambiente`);
  linhas.push('');
  linhas.push(`| Item | Valor |`);
  linhas.push(`|---|---|`);
  linhas.push(`| Data | ${ambiente.data} |`);
  linhas.push(`| Node | ${ambiente.node} |`);
  linhas.push(`| Plataforma | ${ambiente.plataforma} |`);
  linhas.push(`| Arquitetura | ${ambiente.arquitetura} |`);
  linhas.push(`| CPUs | ${ambiente.cpus} |`);
  linhas.push(`| RAM total (GB) | ${ambiente.ramTotalGb} |`);
  linhas.push('');
  linhas.push(`## Configuração`);
  linhas.push('');
  linhas.push(`| Parâmetro | Valor |`);
  linhas.push(`|---|---|`);
  linhas.push(`| Produtos base | ${configuracao.produtosBase} |`);
  linhas.push(`| Fator de expansão | ${configuracao.fatorExpansao} |`);
  linhas.push(`| Produtos no benchmark | ${configuracao.produtosTotal} |`);
  linhas.push(`| Limite por produto | ${configuracao.limitePorProduto} |`);
  linhas.push(`| Repetições medidas | ${configuracao.repeticoes} |`);
  linhas.push(`| Warmup | ${configuracao.warmup} |`);
  linhas.push(`| Workers (paralelo) | ${configuracao.workers} |`);
  linhas.push('');
  linhas.push(`## Resultados`);
  linhas.push('');
  linhas.push(`| Modo | Média (ms) | Mediana (ms) | Mín (ms) | Máx (ms) | Desvio padrão (ms) | Throughput (prod/s) |`);
  linhas.push(`|---|---:|---:|---:|---:|---:|---:|`);
  linhas.push(`| Sequencial | ${sequencial.meanMs} | ${sequencial.medianMs} | ${sequencial.minMs} | ${sequencial.maxMs} | ${sequencial.stdDevMs} | ${sequencial.throughputProdutosPorSegundo} |`);
  linhas.push(`| Paralelo (${configuracao.workers} workers) | ${paralelo.meanMs} | ${paralelo.medianMs} | ${paralelo.minMs} | ${paralelo.maxMs} | ${paralelo.stdDevMs} | ${paralelo.throughputProdutosPorSegundo} |`);
  linhas.push('');
  linhas.push(`## Comparação`);
  linhas.push('');
  linhas.push(`| Métrica | Valor |`);
  linhas.push(`|---|---:|`);
  linhas.push(`| Speedup (seq/par) | ${comparacao.speedup}x |`);
  linhas.push(`| Redução de latência média | ${comparacao.reducaoLatenciaPercentual}% |`);
  linhas.push(`| Ganho de throughput | ${comparacao.ganhoThroughputPercentual}% |`);
  linhas.push('');
  linhas.push(`## Observações`);
  linhas.push('');
  linhas.push(`- O que foi medido: latência por execução do relatório de recomendações em lote e throughput (produtos processados/segundo).`);
  linhas.push(`- Como foi medido: script Node.js (\`scripts/benchmark-paralelismo.js\`), usando \`performance.now()\`, com warmup e repetições. O modo sequencial processa produtos em loop único; o paralelo distribui chunks em \`worker_threads\`.`);
  linhas.push(`- Mesma entrada para ambos os modos: catálogo mockado expandido deterministicamente para ${configuracao.produtosTotal} produtos.`);
  linhas.push(`- A corretude foi verificada comparando total de itens gerados: sequencial=${sequencial.totalItens}, paralelo=${paralelo.totalItens}.`);
  return linhas.join('\n');
}

async function main() {
  const repeticoes = Number(process.env.BENCH_REPETICOES || 7);
  const warmup = Number(process.env.BENCH_WARMUP || 2);
  const fatorExpansao = Number(process.env.BENCH_FATOR || 40);
  const limitePorProduto = Number(process.env.BENCH_LIMITE || 4);
  const workers = Number(process.env.BENCH_WORKERS || Math.max(1, Math.min(os.cpus().length, 4)));

  const base = carregarCatalogo();
  const produtos = expandirCatalogo(base, fatorExpansao);

  for (let i = 0; i < warmup; i++) {
    gerarRelatorioSequencial(produtos, limitePorProduto);
    await gerarRelatorioParalelo(produtos, limitePorProduto, workers);
  }

  const seq = await medir(() => gerarRelatorioSequencial(produtos, limitePorProduto), repeticoes);
  const par = await medir(() => gerarRelatorioParalelo(produtos, limitePorProduto, workers), repeticoes);

  const seqStats = stats(seq.tempos);
  const parStats = stats(par.tempos);

  const throughputSeq = Number((produtos.length / (seqStats.meanMs / 1000)).toFixed(2));
  const throughputPar = Number((produtos.length / (parStats.meanMs / 1000)).toFixed(2));
  const speedup = Number((seqStats.meanMs / parStats.meanMs).toFixed(2));
  const reducaoLatencia = Number((((seqStats.meanMs - parStats.meanMs) / seqStats.meanMs) * 100).toFixed(2));
  const ganhoThroughput = Number((((throughputPar - throughputSeq) / throughputSeq) * 100).toFixed(2));

  const resultado = {
    ambiente: {
      data: new Date().toISOString(),
      node: process.version,
      plataforma: `${process.platform} ${os.release()}`,
      arquitetura: process.arch,
      cpus: os.cpus().length,
      ramTotalGb: Number((os.totalmem() / 1024 / 1024 / 1024).toFixed(2)),
    },
    configuracao: {
      produtosBase: base.length,
      fatorExpansao,
      produtosTotal: produtos.length,
      limitePorProduto,
      repeticoes,
      warmup,
      workers,
    },
    sequencial: {
      ...seqStats,
      throughputProdutosPorSegundo: throughputSeq,
      totalItens: seq.ultimoResultado.itens.length,
    },
    paralelo: {
      ...parStats,
      throughputProdutosPorSegundo: throughputPar,
      totalItens: par.ultimoResultado.itens.length,
    },
    comparacao: {
      speedup,
      reducaoLatenciaPercentual: reducaoLatencia,
      ganhoThroughputPercentual: ganhoThroughput,
    },
  };

  const md = tabelaMarkdown(resultado);
  const outDir = path.resolve(__dirname, 'benchmarks');
  fs.mkdirSync(outDir, { recursive: true });
  const jsonPath = path.join(outDir, 'resultado-paralelismo.json');
  const mdPath = path.join(outDir, 'resultado-paralelismo.md');
  fs.writeFileSync(jsonPath, JSON.stringify(resultado, null, 2));
  fs.writeFileSync(mdPath, md);

  console.log(md);
  console.log(`\nArquivos gerados:\n- ${jsonPath}\n- ${mdPath}`);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
