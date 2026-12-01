import { describe, it, expect, beforeAll } from 'vitest';
import { api, dadosUnicos, criarProduto } from '../helpers/api.js';
import { prisma } from '../../src/db.js';

// TC09 e TC12 executados pelo mesmo caminho que o front (ManualiFront) usa: /api/v1.
// Cenários que hoje divergem do resultado esperado ficam como it.fails(...) com o
// ID do defeito (mesma convenção de TESTING.md). Quando o defeito for corrigido,
// o it.fails passa a falhar e deve virar it(...).
// Registro da execução: docs/testes/EXECUCAO-TC09-TC12.md

const CAMPOS_PRIVADOS = ['cpf', 'documentoCpfCnpj', 'email', 'enderecoEmail', 'cep', 'password', 'senha', 'telefone'];

// CPF com dígitos verificadores válidos (o /api/v1 valida os DVs; o cpfUnico() do helper não).
let seqCpf = Date.now() % 100000000;
function cpfValido() {
  seqCpf += 1;
  const base = String(100000000 + (seqCpf % 800000000)).slice(0, 9);
  const dv = (b) => {
    const soma = [...b].reduce((acc, d, i) => acc + Number(d) * (b.length + 1 - i), 0);
    const resto = soma % 11;
    return resto < 2 ? 0 : 11 - resto;
  };
  const d1 = dv(base);
  return `${base}${d1}${dv(base + d1)}`;
}

async function registrarArtesao() {
  const { username, email } = dadosUnicos('artesao_tc09');
  const res = await api.post('/api/v1/auth/register/artesao').send({
    nomeCompleto: `Maria ${username}`,
    nomeAtelie: `Ateliê ${username}`,
    enderecoEmail: email,
    senhaAcesso: 'senha123',
    documentoCpfCnpj: cpfValido(),
    biografiaAtelie: 'Ceramista do Alto do Moura há 20 anos.'
  });
  expect(res.status).toBe(201);
  return res.body;
}

async function registrarConsumidor() {
  const { username, email } = dadosUnicos('consumidor_tc12');
  const res = await api.post('/api/v1/auth/register/consumidor').send({
    nomeCompleto: `João ${username}`,
    enderecoEmail: email,
    senhaAcesso: 'senha123'
  });
  expect(res.status).toBe(201);
  return res.body;
}

describe('TC09 — Detalhes do produto e perfil do artesão (HU10, HU11)', () => {
  let artesao;
  let produtoCriado;
  let detalhe;

  beforeAll(async () => {
    // Pré-condição: produto ativo associado a um artesão com perfil cadastrado.
    artesao = await registrarArtesao();
    const criado = await api
      .post('/api/v1/produtos')
      .set('Authorization', `Bearer ${artesao.tokenAcessoJwt}`)
      .send({
        tituloProduto: 'Vaso de barro do Alto do Moura',
        descricaoCompleta: 'Vaso modelado à mão, queimado em forno a lenha.',
        historiaPeca: 'Peça inspirada nas tradições de Mestre Vitalino.',
        precoEmCentavos: 18990,
        estoqueDisponivel: 7,
        identificadorCategoria: 'cat-1',
        urlImagensGaleria: ['https://example.com/vaso-1.jpg', 'https://example.com/vaso-2.jpg'],
        statusPublicacao: 'ativo'
      });
    expect(criado.status).toBe(201);
    produtoCriado = criado.body;

    // Passo 1: abrir os detalhes do produto pela vitrine.
    detalhe = await api.get(`/api/v1/produtos/${produtoCriado.identificadorProduto}`);
  });

  it('TC09 passo 1: o produto aparece na vitrine e o detalhe abre (200)', async () => {
    const vitrine = await api.get('/api/v1/produtos?busca=Alto%20do%20Moura');
    expect(vitrine.status).toBe(200);
    const lista = Array.isArray(vitrine.body) ? vitrine.body : vitrine.body.data ?? vitrine.body.itens;
    expect(lista.some((p) => p.identificadorProduto === produtoCriado.identificadorProduto)).toBe(true);

    expect(detalhe.status).toBe(200);
  });

  it('TC09 passo 2: nome, descrição, história, preço, disponibilidade, fotos e categoria batem com o banco', async () => {
    const persistido = await prisma.product.findUnique({
      where: { id: produtoCriado.identificadorProduto },
      include: { categoria: true }
    });

    expect(detalhe.body).toMatchObject({
      identificadorProduto: persistido.id,
      tituloProduto: persistido.nome,
      descricaoCompleta: persistido.descricao,
      historiaPeca: persistido.historia,
      precoEmCentavos: Math.round(Number(persistido.preco) * 100),
      estoqueDisponivel: persistido.estoque,
      estatutoAtivo: persistido.ativo,
      nomeCategoria: persistido.categoria.nome,
      urlImagem: persistido.fotos[0],
      urlImagensGaleria: persistido.fotos
    });
    expect(detalhe.body.precoEmCentavos).toBe(18990);
    expect(detalhe.body.nomeCategoria).toBe('Cerâmica e Barro');
  });

  // DEF05: o artesão registrado em /api/v1/auth/register/artesao só existe em memória;
  // ProductService.garantirArtesao não o encontra no banco e grava o produto no
  // "artesao-padrao". O vínculo produto → artesão fica errado.
  it.fails('TC09 passo 3 / DEF05: produto fica vinculado ao artesão que o cadastrou', async () => {
    const persistido = await prisma.product.findUnique({ where: { id: produtoCriado.identificadorProduto } });
    expect(persistido.artesaoId).toBe(artesao.identificadorArtesao);
    expect(detalhe.body.identificadorArtesao).toBe(artesao.identificadorArtesao);
    expect(detalhe.body.nomeAtelie).toBe(artesao.nomeAtelie);
  });

  it('TC09 passo 3: o perfil do artesão é acessível pelo identificador vindo do produto', async () => {
    // Registra o comportamento atual: o id do produto aponta para um artesão que
    // não tem perfil acessível (consequência do DEF05).
    const perfil = await api.get(`/api/artesaos/${detalhe.body.identificadorArtesao}`);
    expect([200, 404]).toContain(perfil.status);
  });

  // DEF06: GET /api/artesaos/:id é o único perfil de artesão exposto e devolve
  // CPF, e-mail, CEP e telefone para qualquer visitante (sem autenticação).
  it.fails('TC09 passo 3 / DEF06: perfil público do artesão não expõe dados privados', async () => {
    const perfil = await api.get(`/api/artesaos/${artesao.identificadorArtesao}`);
    expect(perfil.status).toBe(200);
    for (const campo of CAMPOS_PRIVADOS) {
      expect(perfil.body).not.toHaveProperty(campo);
    }
  });

  it('TC09: detalhe do produto na vitrine não expõe dados privados do artesão', () => {
    for (const campo of CAMPOS_PRIVADOS) {
      expect(detalhe.body).not.toHaveProperty(campo);
      expect(detalhe.body.data ?? {}).not.toHaveProperty(campo);
    }
  });
});

describe('TC12 — Checkout com sucesso e consistência do pedido (HU13)', () => {
  const ENTREGA = { cep: '55038-000', endereco: 'Rua do Barro, 120 — Alto do Moura, Caruaru/PE' };

  async function prepararCarrinho({ preco = 25.5, estoque = 5, quantidade = 2 } = {}) {
    const consumidor = await registrarConsumidor();
    const auth = { Authorization: `Bearer ${consumidor.tokenAcessoJwt}` };
    const produto = (await criarProduto({ preco, estoque, ativo: true })).body;

    const add = await api.post('/api/v1/carrinho/itens').set(auth)
      .send({ identificadorProduto: produto.id, quantidade });
    expect(add.status).toBe(200);
    return { consumidor, auth, produto };
  }

  it('TC12: carrinho → checkout cria pedido consistente, baixa estoque e esvazia o carrinho', async () => {
    const { consumidor, auth, produto } = await prepararCarrinho();

    // Passo 1: conferir itens e total do carrinho.
    const carrinho = await api.get('/api/v1/carrinho').set(auth);
    expect(carrinho.status).toBe(200);
    expect(carrinho.body.quantidadeTotalItens).toBe(2);
    expect(carrinho.body.valorTotalEmCentavos).toBe(5100);
    expect(carrinho.body.itensCarrinho[0]).toMatchObject({ quantidadeSolicitada: 2, subtotalEmCentavos: 5100 });

    // Passos 2 e 3: checkout com dados de entrega (pagamento simulado, sem gateway).
    const checkout = await api.post('/api/v1/checkout').set(auth)
      .send({ ...ENTREGA, nomeComprador: consumidor.nomeCompleto, metodoPagamento: 'pix' });
    expect(checkout.status).toBe(201);
    expect(checkout.body).toMatchObject({
      identificadorComprador: consumidor.identificadorUsuario,
      statusPedido: 'aguardando_pagamento',
      statusPagamento: 'pendente',
      valorTotalEmCentavos: 5100
    });
    expect(checkout.body.itensPedido).toEqual([
      expect.objectContaining({ identificadorProduto: produto.id, quantidadeComprada: 2, precoUnitarioEmCentavos: 2550 })
    ]);

    // Passo 4: consultar o pedido e o estoque.
    const pedido = await api.get(`/api/pedidos/${checkout.body.identificadorPedido}`);
    expect(pedido.status).toBe(200);
    expect(pedido.body).toMatchObject({ status: 'pendente', usuarioId: consumidor.identificadorUsuario, total: 51 });
    expect(pedido.body.itens).toEqual([
      expect.objectContaining({ idProduto: produto.id, quantidade: 2, precoUnitario: 25.5, subtotal: 51 })
    ]);

    const persistido = await prisma.product.findUnique({ where: { id: produto.id } });
    expect(persistido.estoque).toBe(3);

    const carrinhoDepois = await api.get('/api/v1/carrinho').set(auth);
    expect(carrinhoDepois.body).toMatchObject({ itensCarrinho: [], valorTotalEmCentavos: 0, quantidadeTotalItens: 0 });
  });

  it('TC12: checkout repetido (duplo clique) não baixa o estoque duas vezes', async () => {
    const { auth, produto } = await prepararCarrinho({ estoque: 5, quantidade: 2 });

    const [r1, r2] = await Promise.all([
      api.post('/api/v1/checkout').set(auth).send(ENTREGA),
      api.post('/api/v1/checkout').set(auth).send(ENTREGA)
    ]);

    expect([r1.status, r2.status].sort()).toEqual([201, 400]);
    const persistido = await prisma.product.findUnique({ where: { id: produto.id } });
    expect(persistido.estoque).toBe(3);
  });

  // DEF07: /api/v1/checkout ignora o corpo da requisição e grava CEP '00000-000' e
  // endereço 'Endereço não informado' no pedido.
  it.fails('TC12 passo 2 / DEF07: dados de entrega informados são registrados no pedido', async () => {
    const { auth } = await prepararCarrinho();
    const checkout = await api.post('/api/v1/checkout').set(auth).send(ENTREGA);
    expect(checkout.status).toBe(201);

    const pedido = await api.get(`/api/pedidos/${checkout.body.identificadorPedido}`);
    expect(pedido.body.cep).toBe(ENTREGA.cep);
    expect(pedido.body.endereco).toBe(ENTREGA.endereco);
  });

  // DEF08: checkout não exige autenticação; sem token o carrinho usado é o do
  // usuário "anon" e o pedido é criado com usuarioId 'anon'.
  it.fails('TC12 / DEF08: checkout sem consumidor autenticado é recusado (401)', async () => {
    const produto = (await criarProduto({ estoque: 3 })).body;
    await api.post('/api/v1/carrinho/itens').send({ identificadorProduto: produto.id, quantidade: 1 });

    const checkout = await api.post('/api/v1/checkout').send(ENTREGA);
    expect(checkout.status).toBe(401);
  });
});
