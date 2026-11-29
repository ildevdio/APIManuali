// Worker do trecho paralelo: executa em outra thread (outro núcleo de CPU)
// a mesma função usada no modo sequencial, só que para uma fatia dos produtos.
import { parentPort, workerData } from 'worker_threads';
import { recomendarParaProduto } from './scoring.js';

const { produtos, catalogo, limitePorProduto } = workerData;
const itens = produtos.map(produto => ({
  produtoId: produto.id,
  produtoNome: produto.nome,
  categoria: produto.categoria || '',
  totalCandidatos: Math.max(0, catalogo.length - 1),
  recomendacoes: recomendarParaProduto(produto, catalogo, limitePorProduto),
}));

parentPort.postMessage(itens);
