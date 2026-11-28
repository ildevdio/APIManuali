import { buscarProdutoPorIdIA, listarProdutosAtivosIA, buscarVendasSemanaisPorProdutoIA } from './IADataAccess.js';
import { BadRequestError, NotFoundError } from '../utils/errors.js';

function getConfig() {
  const baseURL = (process.env.AI_BASE_URL || process.env.OPENAI_BASE_URL || 'http://localhost:11434/v1').replace(/\/$/, '');
  const apiKey = process.env.AI_API_KEY || process.env.OPENAI_API_KEY || (baseURL.includes('11434') ? 'ollama' : '');
  const model = process.env.AI_MODEL || process.env.OPENAI_MODEL || 'llama3.2';
  return { apiKey, baseURL, model };
}

async function chamarIA(messages, { temperature = 0.4, maxTokens = 700 } = {}) {
  const { apiKey, baseURL, model } = getConfig();
  if (!apiKey) throw new BadRequestError('IA não configurada. Defina AI_API_KEY (ou OPENAI_API_KEY) no .env do backend.');
  const res = await fetch(`${baseURL}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${apiKey}` },
    body: JSON.stringify({ model, temperature, max_tokens: maxTokens, messages, response_format: { type: 'json_object' } }),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new BadRequestError(data?.error?.message || data?.erro || `Erro na IA (${res.status})`);
  const content = data?.choices?.[0]?.message?.content;
  if (!content) throw new BadRequestError('Resposta da IA vazia.');
  try { return JSON.parse(content); } catch { return { texto: content }; }
}

function resumirVendas(vendas) {
  if (!vendas.length) return { semanas: 0, mediaVendida: 0, totalVendido: 0, totalDevolvido: 0, estoqueFinal: 0 };
  const totalVendido = vendas.reduce((s, v) => s + Number(v.units_sold || 0), 0);
  const totalDevolvido = vendas.reduce((s, v) => s + Number(v.units_returned || 0), 0);
  const ultimo = vendas[vendas.length - 1];
  return {
    semanas: vendas.length,
    mediaVendida: Number((totalVendido / vendas.length).toFixed(2)),
    totalVendido,
    totalDevolvido,
    estoqueFinal: Number(ultimo?.stock_end ?? 0),
  };
}

function resumoProduto(p, origem) {
  const vendas = buscarVendasSemanaisPorProdutoIA(p.id, origem);
  return {
    id: p.id,
    nome: p.nome,
    categoria: p.categoria,
    unidade: p.unidade,
    ...resumirVendas(vendas),
  };
}

function scoreCandidato(base, cand) {
  let score = 0;
  if (base.categoria && cand.categoria === base.categoria) score += 5;
  const diffMedia = Math.abs(Number(base.mediaVendida) - Number(cand.mediaVendida));
  score += Math.max(0, 3 - diffMedia / 20);
  const diffEstoque = Math.abs(Number(base.estoqueFinal) - Number(cand.estoqueFinal));
  score += Math.max(0, 1 - diffEstoque / 200);
  return Number(score.toFixed(4));
}

function fallbackRecomendacoes(base, candidatos, limiteFinal) {
  return candidatos
    .map(c => ({ ...c, _score: scoreCandidato(base, c) }))
    .sort((a, b) => b._score - a._score || b.totalVendido - a.totalVendido)
    .slice(0, limiteFinal)
    .map(c => ({
      id: c.id, nome: c.nome, categoria: c.categoria, unidade: c.unidade,
      mediaVendida: c.mediaVendida, totalVendido: c.totalVendido, estoqueFinal: c.estoqueFinal,
      motivo: c.categoria === base.categoria
        ? `Mesma categoria (${base.categoria}) e perfil de vendas próximo ao produto base.`
        : `Perfil de vendas próximo ao produto base, útil como alternativa/complemento.`,
    }));
}

class IARecomendacaoService {
  async recomendarPorProduto(produtoId, limite = 4, origem = 'ferramenta:IARecomendacaoService.recomendarPorProduto') {
    const produto = buscarProdutoPorIdIA(produtoId, origem);
    if (!produto) throw new NotFoundError(`Produto com Id ${produtoId} não foi encontrado.`);

    const base = resumoProduto(produto, origem);
    const todos = listarProdutosAtivosIA(origem).filter(p => p.id !== produto.id);
    const candidatos = todos.map(p => resumoProduto(p, origem));
    const limiteFinal = Math.max(1, Math.min(10, Number(limite) || 4));

    if (candidatos.length === 0) {
      return { produto: base, recomendacoes: [], justificativa: 'Não há outros produtos ativos no catálogo.', modelo: 'fallback-local' };
    }

    const { apiKey } = getConfig();
    if (!apiKey) {
      return { produto: base, recomendacoes: fallbackRecomendacoes(base, candidatos, limiteFinal), justificativa: 'Fallback local (sem IA configurada): recomendação por categoria e similaridade de vendas semanais.', modelo: 'fallback-local' };
    }

    try {
      const ia = await chamarIA([
        { role: 'system', content: 'Você é um assistente de marketplace. Recomende produtos com base no produto base e no histórico semanal agregado dos candidatos. Responda SOMENTE JSON: {"recomendacoes":[{"id":"...","motivo":"..."}],"justificativa":"..."}. Use apenas ids existentes nos candidatos.' },
        { role: 'user', content: JSON.stringify({ produto_base: base, candidatos: candidatos.slice(0, 40), limite: limiteFinal }) },
      ]);
      const ids = Array.isArray(ia?.recomendacoes) ? ia.recomendacoes : [];
      const porId = new Map(candidatos.map(c => [c.id, c]));
      const recomendacoes = [];
      for (const r of ids) {
        const c = porId.get(r?.id);
        if (!c) continue;
        recomendacoes.push({ id: c.id, nome: c.nome, categoria: c.categoria, unidade: c.unidade, mediaVendida: c.mediaVendida, totalVendido: c.totalVendido, estoqueFinal: c.estoqueFinal, motivo: String(r?.motivo || '').slice(0, 240) });
        if (recomendacoes.length >= limiteFinal) break;
      }
      return { produto: base, recomendacoes, justificativa: String(ia?.justificativa || '').slice(0, 500), modelo: getConfig().model };
    } catch (err) {
      return { produto: base, recomendacoes: fallbackRecomendacoes(base, candidatos, limiteFinal), justificativa: `Fallback local (IA indisponível: ${String(err?.message || err).slice(0, 120)}). Recomendação por categoria e similaridade de vendas semanais.`, modelo: 'fallback-local' };
    }
  }

  async buscarPorTexto(consulta, limite = 4, origem = 'ferramenta:IARecomendacaoService.buscarPorTexto') {
    const texto = String(consulta || '').trim();
    if (!texto) throw new BadRequestError('consulta é obrigatória.');

    const todos = listarProdutosAtivosIA(origem);
    const candidatos = todos.map(p => resumoProduto(p, origem));
    const limiteFinal = Math.max(1, Math.min(10, Number(limite) || 4));
    const { apiKey } = getConfig();

    if (!apiKey) {
      const q = texto.toLowerCase();
      const recomendacoes = candidatos
        .filter(c => [c.nome, c.categoria, c.id].some(v => String(v).toLowerCase().includes(q)))
        .slice(0, limiteFinal)
        .map(c => ({ id: c.id, nome: c.nome, categoria: c.categoria, unidade: c.unidade, mediaVendida: c.mediaVendida, totalVendido: c.totalVendido, estoqueFinal: c.estoqueFinal, motivo: `Corresponde à consulta "${texto}" por nome/categoria/id.` }));
      return { consulta: texto, recomendacoes, justificativa: 'Fallback local (sem IA configurada): busca textual simples no catálogo mockado.', modelo: 'fallback-local' };
    }

    try {
      const ia = await chamarIA([
        { role: 'system', content: 'Você é um assistente de marketplace. Dada a consulta e os candidatos com métricas de vendas, selecione os mais relevantes. Responda SOMENTE JSON: {"recomendacoes":[{"id":"...","motivo":"..."}],"justificativa":"..."}. Use apenas ids existentes.' },
        { role: 'user', content: JSON.stringify({ consulta: texto, candidatos: candidatos.slice(0, 60), limite: limiteFinal }) },
      ]);
      const ids = Array.isArray(ia?.recomendacoes) ? ia.recomendacoes : [];
      const porId = new Map(candidatos.map(c => [c.id, c]));
      const recomendacoes = [];
      for (const r of ids) {
        const c = porId.get(r?.id);
        if (!c) continue;
        recomendacoes.push({ id: c.id, nome: c.nome, categoria: c.categoria, unidade: c.unidade, mediaVendida: c.mediaVendida, totalVendido: c.totalVendido, estoqueFinal: c.estoqueFinal, motivo: String(r?.motivo || '').slice(0, 240) });
        if (recomendacoes.length >= limiteFinal) break;
      }
      return { consulta: texto, recomendacoes, justificativa: String(ia?.justificativa || '').slice(0, 500), modelo: getConfig().model };
    } catch (err) {
      const q = texto.toLowerCase();
      const recomendacoes = candidatos
        .filter(c => [c.nome, c.categoria, c.id].some(v => String(v).toLowerCase().includes(q)))
        .slice(0, limiteFinal)
        .map(c => ({ id: c.id, nome: c.nome, categoria: c.categoria, unidade: c.unidade, mediaVendida: c.mediaVendida, totalVendido: c.totalVendido, estoqueFinal: c.estoqueFinal, motivo: `Corresponde à consulta "${texto}" por nome/categoria/id.` }));
      return { consulta: texto, recomendacoes, justificativa: `Fallback local (IA indisponível: ${String(err?.message || err).slice(0, 120)}). Busca textual simples.`, modelo: 'fallback-local' };
    }
  }
}

export default new IARecomendacaoService();
