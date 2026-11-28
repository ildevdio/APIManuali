import os from 'os';
import path from 'path';
import { Worker } from 'worker_threads';
import { fileURLToPath } from 'url';
import { gerarRelatorioRecomendacoes, recomendarParaProduto } from './scoring.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const WORKER_FILE = path.join(__dirname, 'scoring-worker.js');

function chunk(array, size) {
  const out = [];
  for (let i = 0; i < array.length; i += size) out.push(array.slice(i, i + size));
  return out;
}

export function gerarRelatorioSequencial(produtos, limitePorProduto = 4) {
  return gerarRelatorioRecomendacoes(produtos, limitePorProduto);
}

function rodarWorker(workerData) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(WORKER_FILE, { workerData });
    worker.on('message', resolve);
    worker.on('error', reject);
    worker.on('exit', code => {
      if (code !== 0) reject(new Error(`Worker finalizou com código ${code}`));
    });
  });
}

export async function gerarRelatorioParalelo(produtos, limitePorProduto = 4, workersDesejados) {
  const ativos = produtos.filter(p => p && p.ativo !== false);
  const cpu = Math.max(1, os.cpus().length);
  const workers = Math.max(1, Math.min(workersDesejados || cpu, ativos.length || 1, cpu));

  if (workers === 1 || ativos.length <= 1) {
    return { ...gerarRelatorioSequencial(ativos, limitePorProduto), workers: 1 };
  }

  const tamanhoChunk = Math.ceil(ativos.length / workers);
  const partes = chunk(ativos, tamanhoChunk);
  const resultados = await Promise.all(partes.map(parte => rodarWorker({
    produtos: parte,
    catalogo: ativos,
    limitePorProduto,
  })));

  return {
    totalProdutos: ativos.length,
    limitePorProduto,
    workers,
    itens: resultados.flat(),
  };
}

export function resumirRelatorio(relatorio) {
  return {
    totalProdutos: relatorio.totalProdutos,
    limitePorProduto: relatorio.limitePorProduto,
    workers: relatorio.workers || 1,
    totalItens: relatorio.itens.length,
    amostra: relatorio.itens.slice(0, 2).map(i => ({
      produtoId: i.produtoId,
      recomendacoes: i.recomendacoes.slice(0, 2).map(r => ({ id: r.id, score: r.score })),
    })),
  };
}
