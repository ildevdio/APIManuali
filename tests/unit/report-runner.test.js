import { describe, it, expect } from 'vitest';
import {
  gerarRelatorioSequencial,
  gerarRelatorioParalelo,
  gerarRelatorioAdaptativo,
} from '../../src/distributed/shared/report-runner.js';
import { carregarCatalogoPadrao, expandirCatalogo } from '../../src/distributed/shared/catalogo.js';

describe('Relatório de recomendações — sequencial x paralelo', () => {
  const produtos = expandirCatalogo(carregarCatalogoPadrao(), 4);

  it('gera recomendações não vazias e sem recomendar o próprio produto', () => {
    const rel = gerarRelatorioSequencial(produtos, 4);
    expect(rel.itens.length).toBe(rel.totalProdutos);
    for (const item of rel.itens) {
      expect(item.recomendacoes.length).toBe(4);
      expect(item.recomendacoes.map(r => r.id)).not.toContain(item.produtoId);
    }
  });

  it('ignora produtos inativos', () => {
    const rel = gerarRelatorioSequencial(produtos, 4);
    const ids = rel.itens.flatMap(i => [i.produtoId, ...i.recomendacoes.map(r => r.id)]);
    expect(ids.some(id => id.startsWith('ART-024'))).toBe(false);
  });

  it('paralelo produz exatamente o mesmo relatório que o sequencial', async () => {
    const seq = gerarRelatorioSequencial(produtos, 4);
    const par = await gerarRelatorioParalelo(produtos, 4, 3);
    expect(par.modoExecutado).toBe('paralelo');
    expect(par.workers).toBeGreaterThan(1);
    expect(par.itens).toEqual(seq.itens);
  });

  it('adaptativo respeita o limiar e o forcarParalelo', async () => {
    const pequeno = await gerarRelatorioAdaptativo(produtos, 4, { limiar: 1000 });
    expect(pequeno.modoExecutado).toBe('sequencial (abaixo do limiar)');

    const forcado = await gerarRelatorioAdaptativo(produtos, 4, { limiar: 1000, forcarParalelo: true, workers: 2 });
    expect(forcado.modoExecutado).toBe('paralelo');
  });
});
