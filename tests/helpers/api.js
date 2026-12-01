import request from 'supertest';
import { randomInt } from 'node:crypto';
import app from '../../src/app.js';
import admService from '../../src/services/AdmService.js';

// App real (sem abrir porta) — mesma configuração usada em produção.
export const api = request(app);

export const CEP_VALIDO = '12345-678';

// UUID válido que nunca é gerado pelo randomUUID dos models.
export const ID_INEXISTENTE = '00000000-0000-4000-8000-000000000000';

let sequencia = 0;

// Gera dados únicos para evitar colisão com o estado em memória dos services.
export function dadosUnicos(prefixo = 'teste') {
  sequencia += 1;
  // Parte aleatória: os workers do Vitest rodam em paralelo contra o mesmo banco.
  const sufixo = `${Date.now()}_${sequencia}_${randomInt(36 ** 4).toString(36)}`;
  return {
    username: `${prefixo}_${sufixo}`,
    email: `${prefixo}_${sufixo}@example.com`
  };
}

// CPF com dígitos verificadores válidos (o validador confere os DVs).
// Base aleatória para não colidir entre workers paralelos nem com CPFs já gravados.
function digitoCpf(base) {
  const soma = [...base].reduce((acc, d, i) => acc + Number(d) * (base.length + 1 - i), 0);
  const resto = soma % 11;
  return resto < 2 ? 0 : 11 - resto;
}
export function cpfUnico() {
  const base = String(randomInt(100000000, 999999999));
  const d1 = digitoCpf(base);
  return `${base}${d1}${digitoCpf(base + d1)}`;
}

export async function criarUsuario(overrides = {}) {
  const { username, email } = dadosUnicos('usuario');
  return api.post('/api/usuarios').send({
    username,
    password: 'senha123',
    email,
    cep: CEP_VALIDO,
    ...overrides
  });
}

export async function criarArtesao(overrides = {}) {
  const { username, email } = dadosUnicos('artesao');
  return api.post('/api/artesaos').send({
    username,
    password: 'senha123',
    email,
    cep: CEP_VALIDO,
    cpf: cpfUnico(),
    ...overrides
  });
}

// Token de /api/auth/login para o artesão (dono do perfil).
export async function tokenArtesao(username, password = 'senha123') {
  const res = await api.post('/api/auth/login').send({ username, password, tipo: 'artesao' });
  return res.body.token;
}

// Cria um administrador e devolve o token dele.
export async function tokenAdm() {
  const { username, email } = dadosUnicos('adm');
  await admService.criar({ username, password: 'senha123', email });
  const res = await api.post('/api/auth/login').send({ username, password: 'senha123', tipo: 'adm' });
  return res.body.token;
}

export async function criarAdm(overrides = {}) {
  const { username, email } = dadosUnicos('admin');
  return api.post('/api/adms').send({
    username,
    password: 'senha123',
    email,
    ...overrides
  });
}

export async function criarProduto(overrides = {}) {
  const { username } = dadosUnicos('produto');
  return api.post('/api/products').send({
    nome: `Produto ${username}`,
    descricao: 'Produto de teste',
    preco: 29.9,
    estoque: 10,
    ativo: true,
    categoria: 'ceramica',
    fotos: ['https://example.com/foto.jpg'],
    historia: 'História de teste',
    ...overrides
  });
}

// O estoque é devolvido de forma assíncrona ao deletar um pedido; aguarda
// até o valor esperado aparecer para evitar teste instável.
export async function aguardarEstoque(produtoId, estoqueEsperado, tentativas = 20) {
  let ultimoEstoque;
  for (let i = 0; i < tentativas; i += 1) {
    const res = await api.get(`/api/products/${produtoId}`);
    ultimoEstoque = res.body.estoque;
    if (ultimoEstoque === estoqueEsperado) {
      return ultimoEstoque;
    }
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  return ultimoEstoque;
}
