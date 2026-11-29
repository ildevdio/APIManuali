import os from 'os';
import path from 'path';
import { Worker } from 'worker_threads';
import { fileURLToPath } from 'url';
import { gerarRelatorioRecomendacoes } from './scoring.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const WORKER_FILE = path.join(__dirname, 'scoring-worker.js');

// Abaixo deste tamanho de catálogo o custo de criar workers e copiar dados
// supera o ganho, então o modo adaptativo roda sequencial. O valor padrão vem
// da matriz do benchmark (docs/benchmarks/resultado-paralelismo.md).
export const LIMIAR_PARALELO_PADRAO = Number(process.env.PARALELO_MIN_PRODUTOS || 100);

function chunk(array, size) {
  const out = [];
  for (let i = 0; i < array.length; i += size) out.push(array.slice(i, i + size));
  return out;
}

export function gerarRelatorioSequencial(produtos, limitePorProduto = 4) {
  return { ...gerarRelatorioRecomendacoes(produtos, limitePorProduto), workers: 1, modoExecutado: 'sequencial' };
}

function rodarWorker(workerData) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(WORKER_FILE, { workerData });
    worker.once('message', resolve);
    worker.once('error', reject);
    worker.once('exit', code => {
      if (code !== 0) reject(new Error(`Worker finalizou com código ${code}`));
    });
  });
}

// TRECHO PARALELO: divide os produtos ativos em N fatias e calcula as
// recomendações de cada fatia em um worker_thread (um núcleo de CPU cada).
// Cada worker recebe o catálogo completo (os candidatos) e só a sua fatia
// de produtos-base; os resultados são concatenados na ordem original.
export async function gerarRelatorioParalelo(produtos, limitePorProduto = 4, workersDesejados) {
  const ativos = produtos.filter(p => p && p.ativo !== false);
  const cpu = Math.max(1, os.cpus().length);
  const workers = Math.max(1, Math.min(workersDesejados || cpu, ativos.length || 1, cpu));

  if (workers === 1 || ativos.length <= 1) {
    return gerarRelatorioSequencial(ativos, limitePorProduto);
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
    workers: partes.length,
    modoExecutado: 'paralelo',
    itens: resultados.flat(),
  };
}

// Modo usado pelo serviço: paraleliza só quando o catálogo é grande o
// suficiente para compensar o overhead dos workers.
export async function gerarRelatorioAdaptativo(produtos, limitePorProduto = 4, { workers, limiar = LIMIAR_PARALELO_PADRAO, forcarParalelo = false } = {}) {
  const ativos = produtos.filter(p => p && p.ativo !== false);
  if (!forcarParalelo && ativos.length < limiar) {
    return { ...gerarRelatorioSequencial(ativos, limitePorProduto), modoExecutado: 'sequencial (abaixo do limiar)', limiar };
  }
  return { ...(await gerarRelatorioParalelo(ativos, limitePorProduto, workers)), limiar };
}

export function resumirRelatorio(relatorio) {
  return {
    totalProdutos: relatorio.totalProdutos,
    limitePorProduto: relatorio.limitePorProduto,
    workers: relatorio.workers || 1,
    modoExecutado: relatorio.modoExecutado,
    totalItens: relatorio.itens.length,
    amostra: relatorio.itens.slice(0, 2).map(i => ({
      produto: i.produtoNome,
      recomendacoes: i.recomendacoes.slice(0, 3).map(r => ({ id: r.id, nome: r.nome, score: r.score })),
    })),
  };
}
