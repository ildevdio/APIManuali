import fs from 'fs';
import path from 'path';
import { registrarUsoDados } from '../utils/iaLogger.js';

const DATA_DIR = path.resolve(process.cwd(), 'src', 'data');
const PRODUTOS_FILE = path.join(DATA_DIR, 'produtos-ia.json');
const VENDAS_FILE = path.join(DATA_DIR, 'vendas-semanais-ia.json');

function lerJson(file, label) {
  const raw = fs.readFileSync(file, 'utf8');
  const data = JSON.parse(raw);
  if (!Array.isArray(data)) throw new Error(`Formato inválido: esperado array em ${label}`);
  return data;
}

function normalizarProduto(p) {
  return {
    id: String(p.id ?? p.product_id ?? ''),
    nome: p.nome ?? p.name ?? '',
    categoria: p.categoria ?? p.category ?? '',
    unidade: p.unidade ?? p.unit ?? '',
    ativo: p.ativo !== false,
  };
}

function carregarProdutos() {
  return lerJson(PRODUTOS_FILE, 'produtos-ia.json').map(normalizarProduto);
}

function carregarVendas() {
  return lerJson(VENDAS_FILE, 'vendas-semanais-ia.json').map(v => ({
    week_id: Number(v.week_id),
    product_id: String(v.product_id),
    units_sold: Number(v.units_sold),
    units_returned: Number(v.units_returned),
    stock_end: Number(v.stock_end),
  }));
}

function logSeguro(payload) {
  try {
    registrarUsoDados(payload);
  } catch {
    // Logging não deve quebrar o fluxo principal do módulo de IA.
  }
}

export function buscarProdutoPorIdIA(id, origem = 'desconhecido') {
  const parametros = { id: String(id ?? '') };
  try {
    const produtos = carregarProdutos();
    const produto = produtos.find(p => p.id === String(id)) || null;
    logSeguro({
      funcao: 'buscarProdutoPorIdIA',
      origem,
      parametros,
      quantidadeRetornada: produto ? 1 : 0,
      sucesso: true,
    });
    return produto;
  } catch (erro) {
    logSeguro({ funcao: 'buscarProdutoPorIdIA', origem, parametros, quantidadeRetornada: 0, sucesso: false, erro: erro.message });
    throw erro;
  }
}

export function listarProdutosAtivosIA(origem = 'desconhecido') {
  try {
    const ativos = carregarProdutos().filter(p => p.ativo === true);
    logSeguro({ funcao: 'listarProdutosAtivosIA', origem, parametros: {}, quantidadeRetornada: ativos.length, sucesso: true });
    return ativos;
  } catch (erro) {
    logSeguro({ funcao: 'listarProdutosAtivosIA', origem, parametros: {}, quantidadeRetornada: 0, sucesso: false, erro: erro.message });
    throw erro;
  }
}

export function buscarProdutosPorCategoriaIA(categoria, origem = 'desconhecido') {
  const parametros = { categoria: String(categoria ?? '') };
  try {
    const termo = String(categoria ?? '').trim().toLowerCase();
    const produtos = carregarProdutos();
    const encontrados = termo
      ? produtos.filter(p => p.ativo === true && String(p.categoria || '').toLowerCase().includes(termo))
      : [];
    logSeguro({ funcao: 'buscarProdutosPorCategoriaIA', origem, parametros, quantidadeRetornada: encontrados.length, sucesso: true });
    return encontrados;
  } catch (erro) {
    logSeguro({ funcao: 'buscarProdutosPorCategoriaIA', origem, parametros, quantidadeRetornada: 0, sucesso: false, erro: erro.message });
    throw erro;
  }
}

export function buscarVendasSemanaisPorProdutoIA(productId, origem = 'desconhecido') {
  const parametros = { product_id: String(productId ?? '') };
  try {
    const id = String(productId ?? '');
    const vendas = carregarVendas().filter(v => v.product_id === id);
    logSeguro({ funcao: 'buscarVendasSemanaisPorProdutoIA', origem, parametros, quantidadeRetornada: vendas.length, sucesso: true });
    return vendas;
  } catch (erro) {
    logSeguro({ funcao: 'buscarVendasSemanaisPorProdutoIA', origem, parametros, quantidadeRetornada: 0, sucesso: false, erro: erro.message });
    throw erro;
  }
}
