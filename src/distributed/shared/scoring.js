export function normalizarTexto(texto = '') {
  return String(texto)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(t => t.length > 2);
}

export function jaccardTokens(aTokens, bTokens) {
  if (!aTokens.length || !bTokens.length) return 0;
  const a = new Set(aTokens);
  const b = new Set(bTokens);
  let inter = 0;
  for (const t of a) if (b.has(t)) inter++;
  const union = a.size + b.size - inter;
  return union === 0 ? 0 : inter / union;
}

function mesmoProduto(a, b) {
  return a === b || (a?.id != null && a.id === b?.id);
}

export function scoreSimilaridade(base, candidato) {
  if (!base || !candidato || mesmoProduto(base, candidato)) return -1;

  const catBase = String(base.categoria || '').toLowerCase().trim();
  const catCand = String(candidato.categoria || '').toLowerCase().trim();
  const mesmaCategoria = catBase && catCand && catBase === catCand ? 1 : 0;

  const tokensBase = [
    ...normalizarTexto(base.nome),
    ...normalizarTexto(base.descricao),
    ...normalizarTexto(base.categoria),
  ];
  const tokensCand = [
    ...normalizarTexto(candidato.nome),
    ...normalizarTexto(candidato.descricao),
    ...normalizarTexto(candidato.categoria),
  ];
  const textoScore = jaccardTokens(tokensBase, tokensCand);

  const precoBase = Number(base.preco) || 0;
  const precoCand = Number(candidato.preco) || 0;
  const denom = Math.max(precoBase, precoCand, 1);
  const proximidadePreco = 1 - Math.min(Math.abs(precoBase - precoCand) / denom, 1);

  const estoqueScore = Math.min(Number(candidato.estoque || 0) / 20, 1);

  // Peso: categoria domina, depois texto, preço e disponibilidade.
  const score = (mesmaCategoria * 0.45) + (textoScore * 0.35) + (proximidadePreco * 0.15) + (estoqueScore * 0.05);
  return Number(score.toFixed(6));
}

export function recomendarParaProduto(base, catalogo, limite = 4) {
  const recomendacoes = [];
  for (const candidato of catalogo) {
    if (!candidato || mesmoProduto(base, candidato)) continue;
    if (candidato.ativo === false) continue;
    const score = scoreSimilaridade(base, candidato);
    recomendacoes.push({
      id: candidato.id,
      nome: candidato.nome,
      categoria: candidato.categoria || '',
      preco: Number(candidato.preco),
      estoque: Number(candidato.estoque ?? 0),
      score,
    });
  }

  recomendacoes.sort((a, b) => b.score - a.score || a.preco - b.preco || String(a.id).localeCompare(String(b.id)));
  return recomendacoes.slice(0, Math.max(1, limite));
}

export function gerarRelatorioRecomendacoes(produtos, limitePorProduto = 4) {
  const ativos = produtos.filter(p => p && p.ativo !== false);
  const itens = [];
  for (const produto of ativos) {
    const recomendacoes = recomendarParaProduto(produto, ativos, limitePorProduto);
    itens.push({
      produtoId: produto.id,
      produtoNome: produto.nome,
      categoria: produto.categoria || '',
      totalCandidatos: Math.max(0, ativos.length - 1),
      recomendacoes,
    });
  }
  return {
    totalProdutos: ativos.length,
    limitePorProduto,
    itens,
  };
}
