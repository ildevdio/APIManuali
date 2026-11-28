const BASE_URL = (process.env.RECOMENDACAO_SERVICE_URL || 'http://localhost:3002').replace(/\/$/, '');
const TIMEOUT_MS = Number(process.env.RECOMENDACAO_SERVICE_TIMEOUT_MS || 15000);

async function fetchJson(url, options = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, { ...options, signal: controller.signal });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      const msg = data?.erro || data?.message || `Erro HTTP ${res.status} ao chamar serviço de recomendações`;
      const err = new Error(msg);
      err.status = res.status;
      err.data = data;
      throw err;
    }
    return data;
  } catch (err) {
    if (err.name === 'AbortError') {
      throw new Error(`Timeout ao chamar serviço de recomendações em ${url}`);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export async function recomendacaoServiceHealth() {
  return fetchJson(`${BASE_URL}/health`);
}

export async function gerarRelatorioSequencialDistribuido(payload = {}) {
  return fetchJson(`${BASE_URL}/relatorio/sequencial`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export async function gerarRelatorioParaleloDistribuido(payload = {}) {
  return fetchJson(`${BASE_URL}/relatorio/paralelo`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export function getRecomendacaoServiceBaseUrl() {
  return BASE_URL;
}
