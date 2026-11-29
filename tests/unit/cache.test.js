import { describe, it, expect } from 'vitest';
import { createCache } from '../../src/utils/cache.js';

const esperar = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

describe('cache — LRU, TTL e single-flight', () => {
  it('segunda leitura da mesma chave é hit e não chama o loader', async () => {
    const cache = createCache();
    let chamadas = 0;
    const carregar = async () => { chamadas += 1; return 'valor'; };

    expect(await cache.obter('a', carregar)).toBe('valor');
    expect(await cache.obter('a', carregar)).toBe('valor');

    expect(chamadas).toBe(1);
    expect(cache.stats()).toMatchObject({ hits: 1, misses: 1, deduplicados: 0 });
  });

  it('requisições concorrentes da mesma chave compartilham uma única carga', async () => {
    const cache = createCache();
    let chamadas = 0;
    const carregar = async () => { chamadas += 1; await esperar(20); return { n: chamadas }; };

    const resultados = await Promise.all(Array.from({ length: 20 }, () => cache.obter('a', carregar)));

    expect(chamadas).toBe(1);
    expect(resultados.every((r) => r.n === 1)).toBe(true);
    expect(cache.stats()).toMatchObject({ misses: 1, deduplicados: 19 });
  });

  it('chaves diferentes não se misturam', async () => {
    const cache = createCache();
    expect(await cache.obter('a', async () => 1)).toBe(1);
    expect(await cache.obter('b', async () => 2)).toBe(2);
    expect(await cache.obter('a', async () => 99)).toBe(1);
  });

  it('entrada expira após o TTL', async () => {
    let agora = 1000;
    const cache = createCache({ ttlMs: 100, agora: () => agora });
    let chamadas = 0;
    const carregar = async () => { chamadas += 1; return chamadas; };

    await cache.obter('a', carregar);
    agora += 99;
    await cache.obter('a', carregar);
    expect(chamadas).toBe(1);

    agora += 2;
    expect(await cache.obter('a', carregar)).toBe(2);
  });

  it('descarta a entrada menos recentemente usada ao passar do máximo', async () => {
    const cache = createCache({ max: 2 });
    await cache.obter('a', async () => 'a');
    await cache.obter('b', async () => 'b');
    await cache.obter('a', async () => 'a'); // "a" fica como mais recente
    await cache.obter('c', async () => 'c'); // expulsa "b"

    let recarregou = false;
    await cache.obter('a', async () => { recarregou = true; return 'a'; });
    expect(recarregou).toBe(false);

    await cache.obter('b', async () => { recarregou = true; return 'b'; });
    expect(recarregou).toBe(true);
  });

  it('erro do loader não é guardado e a chave pode ser tentada de novo', async () => {
    const cache = createCache();
    await expect(cache.obter('a', async () => { throw new Error('falhou'); })).rejects.toThrow('falhou');
    expect(await cache.obter('a', async () => 'ok')).toBe('ok');
  });

  it('invalidar limpa tudo e recarrega na próxima leitura', async () => {
    const cache = createCache();
    let versao = 1;
    await cache.obter('a', async () => versao);
    versao = 2;
    cache.invalidar();
    expect(await cache.obter('a', async () => versao)).toBe(2);
  });

  it('carga em andamento durante invalidar não grava valor velho', async () => {
    const cache = createCache();
    const lenta = cache.obter('a', async () => { await esperar(30); return 'velho'; });
    await esperar(5);
    cache.invalidar();
    expect(await lenta).toBe('velho');

    expect(await cache.obter('a', async () => 'novo')).toBe('novo');
  });

  it('ttlMs = 0 desliga o cache', async () => {
    const cache = createCache({ ttlMs: 0 });
    let chamadas = 0;
    await cache.obter('a', async () => { chamadas += 1; });
    await cache.obter('a', async () => { chamadas += 1; });
    expect(chamadas).toBe(2);
  });
});
