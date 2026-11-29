// Cliente HTTP usado pela API principal para falar com o Serviço de
// Recomendações. Concentra URL, timeout, cabeçalhos de rastreio e a tradução
// de falhas de rede em erros HTTP claros (503/502/504) para quem chamou.
import { randomUUID } from 'node:crypto';
import { HttpError } from '../utils/errors.js';

// Lidos a cada chamada (e não no import) para permitir trocar via env em testes/demo.
export function getRecomendacaoServiceBaseUrl() {
  return (process.env.RECOMENDACAO_SERVICE_URL || 'http://localhost:3002').replace(/\/$/, '');
}

function timeoutMs() {
  return Number(process.env.RECOMENDACAO_SERVICE_TIMEOUT_MS || 30000);
}

function log(extra) {
  if (process.env.RECOMENDACAO_LOG === 'off') return;
  console.log(JSON.stringify({ ts: new Date().toISOString(), servico: 'api-principal', pid: process.pid, msg: 'chamada.recomendacao-service', ...extra }));
}

async function fetchJson(caminho, options = {}) {
  const url = `${getRecomendacaoServiceBaseUrl()}${caminho}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs());
  const requestId = randomUUID();
  const inicio = performance.now();
  const method = options.method || 'GET';
  let res;
  try {
    res = await fetch(url, {
      ...options,
      headers: { 'x-origem': 'api-principal', 'x-request-id': requestId, ...(options.headers || {}) },
      signal: controller.signal,
    });
  } catch (err) {
    log({ method, url, requestId, erro: err.name === 'AbortError' ? 'timeout' : (err.cause?.code || err.message) });
    if (err.name === 'AbortError') {
      throw new HttpError(`Serviço de recomendações não respondeu em ${timeoutMs()} ms (${url}).`, 504);
    }
    // ECONNREFUSED / DNS / conexão resetada: o serviço está fora do ar.
    throw new HttpError(`Serviço de recomendações indisponível (${url}). As demais funcionalidades da API seguem operando.`, 503);
  } finally {
    clearTimeout(timer);
  }

  const data = await res.json().catch(() => null);
  log({ method, url, requestId, status: res.status, duracaoMs: Number((performance.now() - inicio).toFixed(2)) });
  if (!res.ok) {
    const msg = data?.erro || `Serviço de recomendações respondeu HTTP ${res.status}.`;
    throw new HttpError(msg, res.status >= 500 ? 502 : res.status);
  }
  return { ...data, requestId };
}

export async function recomendacaoServiceHealth() {
  return fetchJson('/health');
}

function post(caminho, payload) {
  return fetchJson(caminho, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export async function gerarRelatorioSequencialDistribuido(payload = {}) {
  return post('/relatorio/sequencial', payload);
}

export async function gerarRelatorioParaleloDistribuido(payload = {}) {
  return post('/relatorio/paralelo', payload);
}
