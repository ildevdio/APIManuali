import { describe, it, expect } from 'vitest';
import { api, criarProduto, criarUsuario, dadosUnicos, ID_INEXISTENTE } from '../helpers/api.js';
import { cacheProdutos } from '../../src/utils/cache.js';

const idsDe = (res) => res.body.map((p) => p.id ?? p.identificadorProduto);

function marcador() {
  return dadosUnicos('busca').username.replace(/_/g, '');
}

describe('Busca e catálogo — filtros, paginação e cache', () => {
  it('busca por nome é parcial e ignora maiúsculas/minúsculas', async () => {
    const tag = marcador();
    const criado = await criarProduto({ nome: `Vaso ${tag} Grande` });

    const res = await api.get(`/api/products/search?nome=${tag.toUpperCase()}`);

    expect(res.status).toBe(200);
    expect(idsDe(res)).toEqual([criado.body.id]);
  });

  it('pagina no banco e informa o total no header', async () => {
    const categoria = marcador();
    const esperados = [];
    for (const n of [1, 2, 3]) {
      esperados.push((await criarProduto({ nome: `Item ${categoria} ${n}`, categoria })).body.id);
    }
    esperados.sort();

    const p1 = await api.get(`/api/products?categoria=${categoria}&limite=2&pagina=1`);
    const p2 = await api.get(`/api/products?categoria=${categoria}&limite=2&pagina=2`);

    expect(p1.status).toBe(200);
    expect(p1.body).toHaveLength(2);
    expect(p2.body).toHaveLength(1);
    expect(p1.headers['x-total-count']).toBe('3');
    expect([...idsDe(p1), ...idsDe(p2)].sort()).toEqual(esperados);
  });

  it('sem limite mantém o contrato antigo: array completo e sem header de total', async () => {
    const categoria = marcador();
    await criarProduto({ categoria });

    const res = await api.get(`/api/products?categoria=${categoria}`);

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    expect(res.headers['x-total-count']).toBeUndefined();
  });

  it('parâmetros de paginação inválidos retornam 400', async () => {
    expect((await api.get('/api/products?limite=0')).status).toBe(400);
    expect((await api.get('/api/products?pagina=abc&limite=5')).status).toBe(400);
  });

  it('filtro ativo=true/false funciona (antes retornava 400)', async () => {
    const categoria = marcador();
    const ativo = await criarProduto({ categoria, ativo: true });
    const inativo = await criarProduto({ categoria, ativo: false });

    const soAtivos = await api.get(`/api/products?categoria=${categoria}&ativo=true`);
    const soInativos = await api.get(`/api/products?categoria=${categoria}&ativo=false`);

    expect(soAtivos.status).toBe(200);
    expect(idsDe(soAtivos)).toEqual([ativo.body.id]);
    expect(idsDe(soInativos)).toEqual([inativo.body.id]);
  });

  it('as rotas de busca unificadas devolvem o mesmo produto', async () => {
    const tag = marcador();
    const criado = await criarProduto({ nome: `Prato ${tag}` });
    const id = criado.body.id;

    const rotas = [
      `/api/products/search?nome=${tag}`,
      `/api/v1/products/search?nome=${tag}`,
      `/api/v1/products?busca=${tag}`,
      `/api/v1/produtos?busca=${tag}`
    ];

    for (const rota of rotas) {
      const res = await api.get(rota);
      expect(res.status, rota).toBe(200);
      expect(idsDe(res), rota).toEqual([id]);
    }
  });

  it('busca por termo também encontra pela descrição', async () => {
    const tag = marcador();
    const criado = await criarProduto({ descricao: `Feito com barro ${tag}` });

    const res = await api.get(`/api/v1/produtos?busca=${tag}`);

    expect(idsDe(res)).toEqual([criado.body.id]);
  });

  it('artesaoId fora do formato UUID retorna lista vazia, não 500', async () => {
    const res = await api.get('/api/v1/produtos?artesaoId=abc');

    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });

  it('cache é invalidado em criar, atualizar e deletar', async () => {
    const tag = marcador();
    const consulta = () => api.get(`/api/products/search?nome=${tag}`);

    expect(idsDe(await consulta())).toEqual([]);
    expect(idsDe(await consulta())).toEqual([]); // agora vem do cache

    const criado = await criarProduto({ nome: `Cesta ${tag}` });
    expect(idsDe(await consulta())).toEqual([criado.body.id]);

    await api.put(`/api/products/${criado.body.id}`).send({ nome: 'Outro nome', preco: 10, estoque: 1, ativo: true });
    expect(idsDe(await consulta())).toEqual([]);

    await api.put(`/api/products/${criado.body.id}`).send({ nome: `Cesta ${tag}`, preco: 10, estoque: 1, ativo: true });
    expect(idsDe(await consulta())).toEqual([criado.body.id]);

    await api.delete(`/api/products/${criado.body.id}`);
    expect(idsDe(await consulta())).toEqual([]);
  });

  it('GET /:id reflete atualização logo após o PUT', async () => {
    const criado = await criarProduto({ estoque: 5 });
    const id = criado.body.id;

    expect((await api.get(`/api/products/${id}`)).body.estoque).toBe(5);
    await api.put(`/api/products/${id}`).send({ nome: 'Atualizado', preco: 10, estoque: 8, ativo: true });

    expect((await api.get(`/api/products/${id}`)).body.estoque).toBe(8);
  });

  it('requisições idênticas e simultâneas geram uma única consulta ao banco', async () => {
    const tag = marcador();
    await criarProduto({ nome: `Luminária ${tag}` });
    cacheProdutos.resetarStats();

    const respostas = await Promise.all(
      Array.from({ length: 20 }, () => api.get(`/api/products/search?nome=${tag}`))
    );

    expect(respostas.every((r) => r.status === 200 && r.body.length === 1)).toBe(true);
    const { misses, hits, deduplicados } = cacheProdutos.stats();
    expect(misses).toBe(1);
    expect(hits + deduplicados).toBe(19);
  });

  it('carrinho com vários itens lista nome e subtotal de cada um (sem N+1)', async () => {
    const usuario = await criarUsuario();
    const p1 = await criarProduto({ nome: 'Carrinho A', preco: 10 });
    const p2 = await criarProduto({ nome: 'Carrinho B', preco: 20 });
    const q = `usuarioId=${usuario.body.id}`;

    await api.post(`/api/carrinho/itens?${q}`).send({ idProduto: p1.body.id, quantidade: 2 });
    await api.post(`/api/carrinho/itens?${q}`).send({ idProduto: p2.body.id, quantidade: 1 });
    const res = await api.get(`/api/carrinho/itens?${q}`);

    expect(res.status).toBe(200);
    expect(res.body.itens.map((i) => [i.nome, i.subtotal]).sort()).toEqual([['Carrinho A', 20], ['Carrinho B', 20]]);
    expect(res.body.total).toBe(40);
  });

  it('produto inexistente continua retornando 404', async () => {
    expect((await api.get(`/api/products/${ID_INEXISTENTE}`)).status).toBe(404);
  });
});
