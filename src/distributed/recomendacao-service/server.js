import express from 'express';
import cors from 'cors';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { gerarRelatorioSequencial, gerarRelatorioParalelo, resumirRelatorio } from '../shared/report-runner.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_FILE = path.resolve(__dirname, '../../data/produtos-ia.json');

function carregarCatalogoPadrao() {
  const raw = fs.readFileSync(DATA_FILE, 'utf8');
  const data = JSON.parse(raw);
  if (!Array.isArray(data)) throw new Error('Catálogo inválido: esperado array.');
  return data;
}

function obterProdutos(req) {
  const body = req.body || {};
  if (Array.isArray(body.produtos) && body.produtos.length) return body.produtos;
  return carregarCatalogoPadrao();
}

function log(msg, extra = {}) {
  console.log(JSON.stringify({ ts: new Date().toISOString(), servico: 'recomendacao-service', msg, ...extra }));
}

export function createRecomendacaoServiceApp() {
  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '2mb' }));

  app.use((req, _res, next) => {
    log('request', { method: req.method, path: req.path });
    next();
  });

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', servico: 'recomendacao-service', pid: process.pid, timestamp: new Date().toISOString() });
  });

  app.post('/relatorio/sequencial', (req, res) => {
    const inicio = performance.now();
    const produtos = obterProdutos(req);
    const limite = Math.max(1, Math.min(20, Number(req.body?.limitePorProduto || 4)));
    const relatorio = gerarRelatorioSequencial(produtos, limite);
    const duracaoMs = Number((performance.now() - inicio).toFixed(2));
    log('relatorio.sequencial', { produtos: relatorio.totalProdutos, duracaoMs });
    res.json({ modo: 'sequencial', duracaoMs, ...resumirRelatorio(relatorio), relatorio });
  });

  app.post('/relatorio/paralelo', async (req, res) => {
    const inicio = performance.now();
    const produtos = obterProdutos(req);
    const limite = Math.max(1, Math.min(20, Number(req.body?.limitePorProduto || 4)));
    const workers = req.body?.workers ? Number(req.body.workers) : undefined;
    const relatorio = await gerarRelatorioParalelo(produtos, limite, workers);
    const duracaoMs = Number((performance.now() - inicio).toFixed(2));
    log('relatorio.paralelo', { produtos: relatorio.totalProdutos, workers: relatorio.workers, duracaoMs });
    res.json({ modo: 'paralelo', duracaoMs, ...resumirRelatorio(relatorio), relatorio });
  });

  app.use((err, _req, res, _next) => {
    log('erro', { erro: err.message });
    res.status(500).json({ erro: err.message });
  });

  return app;
}

const porta = Number(process.env.RECOMENDACAO_PORT || 3002);
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename)) {
  const app = createRecomendacaoServiceApp();
  app.listen(porta, () => {
    log('listen', { porta, url: `http://localhost:${porta}` });
  });
}
