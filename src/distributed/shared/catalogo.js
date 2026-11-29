import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Catálogo próprio do serviço de recomendações (artesanato de Pernambuco).
// É usado quando a API principal não envia produtos do banco (banco vazio,
// fora do ar ou fonte "catalogo" pedida explicitamente) e pelos benchmarks.
// Fica separado de produtos-ia.json, que pertence à eletiva de IA.
export const CATALOGO_FILE = path.resolve(__dirname, '../../data/catalogo-artesanato.json');

export function carregarCatalogoPadrao() {
  const data = JSON.parse(fs.readFileSync(CATALOGO_FILE, 'utf8'));
  if (!Array.isArray(data)) throw new Error('Catálogo inválido: esperado array.');
  return data;
}

// Replica o catálogo de forma determinística para simular um marketplace maior
// (mesma entrada em todas as execuções => medições comparáveis).
export function expandirCatalogo(base, fator = 1) {
  const f = Math.max(1, Math.floor(Number(fator) || 1));
  if (f === 1) return base;
  const out = [];
  for (let i = 0; i < f; i++) {
    for (const p of base) {
      out.push({ ...p, id: `${p.id}-r${i + 1}`, nome: `${p.nome} (lote ${i + 1})` });
    }
  }
  return out;
}

// Mantém só os campos usados pelo scoring: reduz o payload HTTP e a cópia
// de dados para os workers.
export function projetarProduto(p) {
  return {
    id: p.id,
    nome: p.nome,
    descricao: p.descricao || '',
    categoria: p.categoria || '',
    preco: Number(p.preco) || 0,
    estoque: Number(p.estoque ?? 0),
    ativo: p.ativo !== false,
  };
}
