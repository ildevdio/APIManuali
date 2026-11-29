import express from 'express';
import { performance } from 'perf_hooks';
import productService from '../services/ProductService.js';
import recomendacaoService from '../services/RecomendacaoService.js';
import iaRecomendacaoService from '../services/IARecomendacaoService.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { validate } from '../middleware/validate.js';
import {
  recomendacaoServiceHealth,
  gerarRelatorioSequencialDistribuido,
  gerarRelatorioParaleloDistribuido,
  getRecomendacaoServiceBaseUrl,
} from '../distributed/recomendacao-client.js';

const router = express.Router();

// GET: /api/recomendacoes/relacionados/:id
router.get('/relacionados/:id', asyncHandler(async (req, res) => {
  const produtoId = req.params.id;
  const limite = req.query.limite ? parseInt(req.query.limite, 10) : 4;
  const relacionados = await recomendacaoService.produtosRelacionados(produtoId, limite);
  res.json(relacionados);
}));

// GET: /api/recomendacoes/mais-avaliados
router.get('/mais-avaliados', asyncHandler(async (req, res) => {
  const limite = req.query.limite ? parseInt(req.query.limite, 10) : 5;
  const maisAvaliados = await recomendacaoService.maisAvaliados(limite);
  res.json(maisAvaliados);
}));

// GET: /api/recomendacoes/destaque
router.get('/destaque', asyncHandler(async (req, res) => {
  const limite = req.query.limite ? parseInt(req.query.limite, 10) : 8;
  const destaque = await recomendacaoService.emDestaque(limite);
  res.json(destaque);
}));

// GET: /api/recomendacoes/ia/produto/:id?limite=4
router.get('/ia/produto/:id', asyncHandler(async (req, res) => {
  const limite = req.query.limite ? parseInt(req.query.limite, 10) : 4;
  const resultado = await iaRecomendacaoService.recomendarPorProduto(
    req.params.id,
    limite,
    'rota:GET /api/recomendacoes/ia/produto/:id'
  );
  res.json(resultado);
}));

// POST: /api/recomendacoes/ia/busca
router.post('/ia/busca', validate({
  body: {
    consulta: { type: 'string', required: true, min: 1 },
    limite: { type: 'positiveInteger', required: false },
  }
}), asyncHandler(async (req, res) => {
  const { consulta, limite } = req.body || {};
  const resultado = await iaRecomendacaoService.buscarPorTexto(
    consulta,
    limite || 4,
    'rota:POST /api/recomendacoes/ia/busca'
  );
  res.json(resultado);
}));

// ---- Arquitetura distribuída (Parte 2) ----
// A API principal é dona dos dados (Prisma/PostgreSQL). Ela lê os produtos
// ativos do banco e os envia ao Serviço de Recomendações (processo separado)
// via HTTP/REST; o serviço só processa. Se o banco estiver vazio/indisponível,
// ou se o cliente pedir { "fonte": "catalogo" }, o serviço usa o próprio catálogo.
async function montarPayload(body = {}) {
  const payload = {
    limitePorProduto: body.limitePorProduto,
    workers: body.workers,
    fatorExpansao: body.fatorExpansao,
    forcarParalelo: body.forcarParalelo,
    incluirItens: body.incluirItens,
  };
  if (body.fonte === 'catalogo') return { payload, fonteSolicitada: 'catalogo' };
  try {
    const produtos = (await productService.listar())
      .filter(p => p.ativo)
      .map(({ id, nome, descricao, categoria, preco, estoque, ativo }) => ({ id, nome, descricao, categoria, preco, estoque, ativo }));
    if (produtos.length > 1) return { payload: { ...payload, produtos }, fonteSolicitada: 'banco' };
    return { payload, fonteSolicitada: 'catalogo (banco sem produtos suficientes)' };
  } catch {
    return { payload, fonteSolicitada: 'catalogo (banco indisponível)' };
  }
}

function envelope(resultado, fonteSolicitada) {
  return {
    origem: 'api-principal',
    destino: getRecomendacaoServiceBaseUrl(),
    comunicacao: 'HTTP/REST (JSON)',
    fonteSolicitada,
    ...resultado,
  };
}

// GET: /api/recomendacoes/distribuido/health
router.get('/distribuido/health', asyncHandler(async (_req, res) => {
  const inicio = performance.now();
  const health = await recomendacaoServiceHealth();
  res.json({
    origem: 'api-principal',
    destino: getRecomendacaoServiceBaseUrl(),
    comunicacao: 'HTTP/REST (JSON)',
    latenciaMs: Number((performance.now() - inicio).toFixed(2)),
    servico: health,
  });
}));

// POST: /api/recomendacoes/distribuido/relatorio/sequencial
router.post('/distribuido/relatorio/sequencial', asyncHandler(async (req, res) => {
  const { payload, fonteSolicitada } = await montarPayload(req.body);
  res.json(envelope(await gerarRelatorioSequencialDistribuido(payload), fonteSolicitada));
}));

// POST: /api/recomendacoes/distribuido/relatorio/paralelo
router.post('/distribuido/relatorio/paralelo', asyncHandler(async (req, res) => {
  const { payload, fonteSolicitada } = await montarPayload(req.body);
  res.json(envelope(await gerarRelatorioParaleloDistribuido(payload), fonteSolicitada));
}));

export default router;
