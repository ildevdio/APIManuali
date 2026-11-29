// Parte 2 (FCCPD): comprova que a comunicação API principal -> Serviço de
// Recomendações acontece de fato por HTTP, com o serviço rodando como um
// servidor real numa porta própria (não é mock).
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { api, criarProduto } from '../helpers/api.js';
import { createRecomendacaoServiceApp } from '../../src/distributed/recomendacao-service/server.js';

let servico;
let urlAnterior;

function iniciarServico() {
  return new Promise((resolve) => {
    const server = createRecomendacaoServiceApp().listen(0, '127.0.0.1', () => resolve(server));
  });
}

function pararServico(server) {
  return new Promise((resolve) => {
    server.closeAllConnections?.();
    server.close(() => resolve());
  });
}

describe('Arquitetura distribuída — API principal ↔ Serviço de Recomendações', () => {
  beforeAll(async () => {
    process.env.RECOMENDACAO_LOG = 'off';
    urlAnterior = process.env.RECOMENDACAO_SERVICE_URL;
    servico = await iniciarServico();
    process.env.RECOMENDACAO_SERVICE_URL = `http://127.0.0.1:${servico.address().port}`;
    // Garante ao menos dois produtos ativos no banco para o fluxo "banco".
    await criarProduto({ categoria: 'ceramica', nome: 'Boneco de barro teste distribuído' });
    await criarProduto({ categoria: 'ceramica', nome: 'Moringa de barro teste distribuído' });
  });

  afterAll(async () => {
    if (servico?.listening) await pararServico(servico);
    if (urlAnterior === undefined) delete process.env.RECOMENDACAO_SERVICE_URL;
    else process.env.RECOMENDACAO_SERVICE_URL = urlAnterior;
  });

  it('GET /distribuido/health atravessa a rede e devolve o health do serviço', async () => {
    const res = await api.get('/api/recomendacoes/distribuido/health');

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      origem: 'api-principal',
      destino: process.env.RECOMENDACAO_SERVICE_URL,
      servico: { status: 'ok', servico: 'recomendacao-service' },
    });
  });

  it('relatório paralelo usa os produtos do banco enviados pela API principal', async () => {
    const res = await api.post('/api/recomendacoes/distribuido/relatorio/paralelo').send({ forcarParalelo: true });

    expect(res.status).toBe(200);
    expect(res.body.fonteSolicitada).toBe('banco');
    expect(res.body.fonteDados).toBe('api-principal');
    expect(res.body.modoExecutado).toBe('paralelo');
    expect(res.body.totalItens).toBe(res.body.totalProdutos);
    expect(res.body.amostra[0].recomendacoes.length).toBeGreaterThan(0);
  });

  it('relatório com catálogo do serviço: paralelo e sequencial geram o mesmo resultado', async () => {
    const corpo = { fonte: 'catalogo', fatorExpansao: 3, incluirItens: true };
    const seq = await api.post('/api/recomendacoes/distribuido/relatorio/sequencial').send(corpo);
    const par = await api.post('/api/recomendacoes/distribuido/relatorio/paralelo').send({ ...corpo, forcarParalelo: true, workers: 2 });

    expect(seq.status).toBe(200);
    expect(par.status).toBe(200);
    expect(seq.body.fonteDados).toBe('catalogo-servico');
    expect(par.body.modoExecutado).toBe('paralelo');
    expect(par.body.relatorio).toEqual(seq.body.relatorio);
  });

  it('abaixo do limiar o modo adaptativo roda sequencial', async () => {
    const res = await api.post('/api/recomendacoes/distribuido/relatorio/paralelo').send({ fonte: 'catalogo' });

    expect(res.status).toBe(200);
    expect(res.body.modoExecutado).toBe('sequencial (abaixo do limiar)');
  });

  it('com o serviço fora do ar a API responde 503 e o restante continua funcionando', async () => {
    await pararServico(servico);

    const res = await api.get('/api/recomendacoes/distribuido/health');
    expect(res.status).toBe(503);
    expect(res.body.erro).toMatch(/indisponível/);

    const produtos = await api.get('/api/products');
    expect(produtos.status).toBe(200);
  });
});
