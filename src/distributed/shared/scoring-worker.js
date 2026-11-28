import { parentPort, workerData } from 'worker_threads';
import { recomendarParaProduto } from './scoring.js';

const { produtos, catalogo, limitePorProduto } = workerData;
const itens = produtos.map(produto => {
  const recomendacoes = recomendarParaProduto(produto, catalogo, limitePorProduto);
  return {
    produtoId: produto.id,
    produtoNome: produto.nome,
    categoria: produto.categoria || '',
    totalCandidatos: Math.max(0, catalogo.length - 1),
    recomendacoes,
  };
});

parentPort.postMessage(itens);
