// Cache LRU com TTL e deduplicação de requisições concorrentes (single-flight).
export function createCache({ max = 500, ttlMs = 15000, agora = Date.now } = {}) {
  const itens = new Map();
  const pendentes = new Map();
  const contadores = { hits: 0, misses: 0, deduplicados: 0 };
  const habilitado = max > 0 && ttlMs > 0;
  let geracao = 0;

  function ler(chave) {
    const entrada = itens.get(chave);
    if (!entrada) return undefined;
    itens.delete(chave);
    if (entrada.expira <= agora()) return undefined;
    itens.set(chave, entrada);
    return entrada;
  }

  function gravar(chave, valor) {
    itens.delete(chave);
    itens.set(chave, { valor, expira: agora() + ttlMs });
    if (itens.size > max) itens.delete(itens.keys().next().value);
  }

  function obter(chave, carregar) {
    if (!habilitado) return Promise.resolve().then(carregar);

    const entrada = ler(chave);
    if (entrada) {
      contadores.hits += 1;
      return Promise.resolve(entrada.valor);
    }

    const emAndamento = pendentes.get(chave);
    if (emAndamento) {
      contadores.deduplicados += 1;
      return emAndamento;
    }

    contadores.misses += 1;
    const geracaoInicial = geracao;
    const promessa = Promise.resolve()
      .then(carregar)
      .then((valor) => {
        // Se houve invalidação durante a carga, o valor pode estar velho: não grava.
        if (geracaoInicial === geracao) gravar(chave, valor);
        return valor;
      })
      .finally(() => {
        if (pendentes.get(chave) === promessa) pendentes.delete(chave);
      });
    pendentes.set(chave, promessa);
    return promessa;
  }

  function invalidar() {
    geracao += 1;
    itens.clear();
    pendentes.clear();
  }

  function stats() {
    return { ...contadores, tamanho: itens.size };
  }

  function resetarStats() {
    contadores.hits = 0;
    contadores.misses = 0;
    contadores.deduplicados = 0;
  }

  return { obter, invalidar, stats, resetarStats };
}

function numeroEnv(nome, padrao) {
  const valor = process.env[nome];
  return valor === undefined || valor === '' || Number.isNaN(Number(valor)) ? padrao : Number(valor);
}

// CACHE_TTL_MS=0 desliga o cache.
export const cacheProdutos = createCache({
  max: numeroEnv('CACHE_MAX', 500),
  ttlMs: numeroEnv('CACHE_TTL_MS', 15000)
});
