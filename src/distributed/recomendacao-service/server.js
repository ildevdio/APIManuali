import 'dotenv/config'; // carrega o .env (não sobrescreve variáveis já definidas, ex.: no Render)
// Serviço de Recomendações (processo separado, porta 3002 por padrão).
// Recebe da API principal, via HTTP/REST + JSON, a lista de produtos e
// devolve o relatório de recomendações em lote (sequencial ou paralelo).
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { performance } from 'perf_hooks';
import {
  gerarRelatorioSequencial,
  gerarRelatorioAdaptativo,
  resumirRelatorio,
  LIMIAR_PARALELO_PADRAO,
} from '../shared/report-runner.js';
import { carregarCatalogoPadrao, expandirCatalogo, projetarProduto } from '../shared/catalogo.js';

const __filename = fileURLToPath(import.meta.url);

function log(msg, extra = {}) {
  if (process.env.RECOMENDACAO_LOG === 'off') return;
  console.log(JSON.stringify({ ts: new Date().toISOString(), servico: 'recomendacao-service', pid: process.pid, msg, ...extra }));
}

// Produtos enviados pela API principal (vindos do banco) têm prioridade;
// sem eles, usa o catálogo próprio do serviço.
function obterProdutos(body = {}) {
  const enviados = Array.isArray(body.produtos) && body.produtos.length > 0;
  const base = enviados ? body.produtos : carregarCatalogoPadrao();
  // fatorExpansao simula um catálogo maior (demo/benchmark); limitado para evitar abuso.
  const fator = Math.min(Math.max(1, Number(body.fatorExpansao) || 1), 50);
  const produtos = expandirCatalogo(base.map(projetarProduto), fator);
  return { produtos, fonteDados: enviados ? 'api-principal' : 'catalogo-servico' };
}

function limiteDe(body = {}) {
  return Math.max(1, Math.min(20, Number(body.limitePorProduto) || 4));
}

export function createRecomendacaoServiceApp() {
  const app = express();
  app.use(express.json({ limit: '5mb' }));

  app.use((req, res, next) => {
    const inicio = performance.now();
    res.on('finish', () => {
      log('request', {
        method: req.method,
        path: req.path,
        status: res.statusCode,
        origem: req.get('x-origem') || 'externo',
        requestId: req.get('x-request-id') || undefined,
        duracaoMs: Number((performance.now() - inicio).toFixed(2)),
      });
    });
    next();
  });

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', servico: 'recomendacao-service', pid: process.pid, limiarParalelo: LIMIAR_PARALELO_PADRAO, timestamp: new Date().toISOString() });
  });

  app.post('/relatorio/sequencial', (req, res) => {
    const inicio = performance.now();
    const { produtos, fonteDados } = obterProdutos(req.body);
    const relatorio = gerarRelatorioSequencial(produtos, limiteDe(req.body));
    const duracaoMs = Number((performance.now() - inicio).toFixed(2));
    log('relatorio.sequencial', { produtos: relatorio.totalProdutos, fonteDados, duracaoMs });
    res.json({ modo: 'sequencial', fonteDados, duracaoMs, ...resumirRelatorio(relatorio), relatorio: req.body?.incluirItens ? relatorio.itens : undefined });
  });

  app.post('/relatorio/paralelo', async (req, res, next) => {
    try {
      const inicio = performance.now();
      const { produtos, fonteDados } = obterProdutos(req.body);
      const relatorio = await gerarRelatorioAdaptativo(produtos, limiteDe(req.body), {
        workers: req.body?.workers ? Number(req.body.workers) : undefined,
        forcarParalelo: req.body?.forcarParalelo === true,
      });
      const duracaoMs = Number((performance.now() - inicio).toFixed(2));
      log('relatorio.paralelo', { produtos: relatorio.totalProdutos, fonteDados, workers: relatorio.workers, modoExecutado: relatorio.modoExecutado, duracaoMs });
      res.json({ modo: 'paralelo', fonteDados, duracaoMs, limiar: relatorio.limiar, ...resumirRelatorio(relatorio), relatorio: req.body?.incluirItens ? relatorio.itens : undefined });
    } catch (err) {
      next(err);
    }
  });

  app.use((err, _req, res, _next) => {
    log('erro', { erro: err.message });
    res.status(500).json({ erro: err.message });
  });

  return app;
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename)) {
  const porta = Number(process.env.RECOMENDACAO_PORT || 3002);
  createRecomendacaoServiceApp().listen(porta, () => {
    log('listen', { porta, url: `http://localhost:${porta}` });
  });
}
