// Gera os gráficos SVG do relatório a partir dos JSON dos benchmarks.
// Uso: npm run benchmark:graficos  (depois de benchmark:paralelismo e benchmark:http)
import fs from 'fs';
import path from 'path';
import { RAIZ } from './lib/processos.js';

const DIR = path.join(RAIZ, 'docs', 'benchmarks');
const CORES = ['#9aa5b1', '#6c8ebf', '#2a9d8f', '#e76f51', '#7b2cbf', '#264653'];
const FONTE = 'font-family="Segoe UI, Helvetica, Arial, sans-serif"';

function graficoSpeedup(res) {
  const W = 720, H = 440, m = { t: 56, r: 170, b: 56, l: 60 };
  const workers = [1, ...res.configuracao.workers];
  const maxX = Math.max(...workers);
  const maxY = Math.ceil(Math.max(...res.matriz.flatMap(l => l.paralelo.map(p => p.speedup)), 2));
  const x = w => m.l + ((w - 1) / (maxX - 1)) * (W - m.l - m.r);
  const y = s => H - m.b - (s / maxY) * (H - m.t - m.b);
  const s = [];
  s.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" ${FONTE}>`);
  s.push(`<rect width="${W}" height="${H}" fill="#ffffff"/>`);
  s.push(`<text x="${m.l}" y="26" font-size="16" font-weight="600" fill="#1f2933">Speedup do relatório de recomendações por número de workers</text>`);
  s.push(`<text x="${m.l}" y="44" font-size="12" fill="#52606d">Tempo sequencial ÷ tempo paralelo · ${res.ambiente.cpu} (${res.ambiente.cpusLogicas} threads)</text>`);
  for (let v = 0; v <= maxY; v++) {
    s.push(`<line x1="${m.l}" x2="${W - m.r}" y1="${y(v)}" y2="${y(v)}" stroke="${v === 1 ? '#c0392b' : '#e4e7eb'}" stroke-width="${v === 1 ? 1.5 : 1}" ${v === 1 ? 'stroke-dasharray="5 4"' : ''}/>`);
    s.push(`<text x="${m.l - 8}" y="${y(v) + 4}" font-size="11" text-anchor="end" fill="#52606d">${v}x</text>`);
  }
  s.push(`<text x="${x(2) + 6}" y="${y(1) + 16}" font-size="11" fill="#c0392b">abaixo da linha vermelha: paralelo mais lento que o sequencial</text>`);
  for (const w of workers) s.push(`<text x="${x(w)}" y="${H - m.b + 18}" font-size="11" text-anchor="middle" fill="#52606d">${w}</text>`);
  s.push(`<text x="${(m.l + W - m.r) / 2}" y="${H - 14}" font-size="12" text-anchor="middle" fill="#52606d">workers (1 = sequencial)</text>`);
  res.matriz.forEach((linha, i) => {
    const cor = CORES[i % CORES.length];
    const pts = [[1, 1], ...linha.paralelo.map(p => [p.workers, p.speedup])];
    s.push(`<polyline fill="none" stroke="${cor}" stroke-width="2.5" points="${pts.map(([a, b]) => `${x(a)},${y(b)}`).join(' ')}"/>`);
    for (const [a, b] of pts) s.push(`<circle cx="${x(a)}" cy="${y(b)}" r="3.5" fill="${cor}"/>`);
    const [ua, ub] = pts[pts.length - 1];
    s.push(`<text x="${x(ua) + 8}" y="${y(ub) + 4}" font-size="12" fill="${cor}" font-weight="600">${linha.produtos} produtos (${ub}x)</text>`);
  });
  s.push('</svg>');
  return s.join('\n');
}

function graficoResponsividade(res) {
  const W = 720, H = 270, m = { t: 56, r: 30, b: 20, l: 150 };
  const dados = res.responsividade;
  const max = Math.max(...dados.map(d => Math.max(d.healthMaxMs, d.duracaoRelatorioMs)));
  const x = v => m.l + (v / max) * (W - m.l - m.r);
  const s = [];
  s.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" ${FONTE}>`);
  s.push(`<rect width="${W}" height="${H}" fill="#ffffff"/>`);
  s.push(`<text x="20" y="26" font-size="16" font-weight="600" fill="#1f2933">Serviço responde a /health durante um relatório de ${dados[0].produtos} produtos?</text>`);
  s.push(`<text x="20" y="44" font-size="12" fill="#52606d">Pior latência de /health (barra escura) comparada à duração do relatório (barra clara), em ms</text>`);
  dados.forEach((d, i) => {
    const y0 = m.t + 20 + i * 100;
    s.push(`<text x="${m.l - 10}" y="${y0 + 18}" font-size="13" text-anchor="end" fill="#1f2933" font-weight="600">Relatório ${d.modo}</text>`);
    s.push(`<rect x="${m.l}" y="${y0}" width="${x(d.duracaoRelatorioMs) - m.l}" height="26" fill="#d9e2ec"/>`);
    s.push(`<text x="${x(d.duracaoRelatorioMs) - 6}" y="${y0 + 17}" font-size="11" text-anchor="end" fill="#334e68">relatório: ${d.duracaoRelatorioMs} ms</text>`);
    const cor = d.modo === 'sequencial' ? '#c0392b' : '#2a9d8f';
    const w = Math.max(2, x(d.healthMaxMs) - m.l);
    s.push(`<rect x="${m.l}" y="${y0 + 32}" width="${w}" height="26" fill="${cor}"/>`);
    const rotulo = `/health máx: ${d.healthMaxMs} ms (${d.sondas} ${d.sondas === 1 ? 'sonda respondida' : 'sondas respondidas'})`;
    s.push(w > 300
      ? `<text x="${m.l + w - 6}" y="${y0 + 49}" font-size="11" text-anchor="end" fill="#ffffff" font-weight="600">${rotulo}</text>`
      : `<text x="${m.l + w + 6}" y="${y0 + 49}" font-size="11" fill="${cor}" font-weight="600">${rotulo}</text>`);
  });
  s.push('</svg>');
  return s.join('\n');
}

const par = path.join(DIR, 'resultado-paralelismo.json');
const http = path.join(DIR, 'resultado-http.json');
if (fs.existsSync(par)) {
  fs.writeFileSync(path.join(DIR, 'grafico-speedup.svg'), graficoSpeedup(JSON.parse(fs.readFileSync(par, 'utf8'))));
  console.log('docs/benchmarks/grafico-speedup.svg');
}
if (fs.existsSync(http)) {
  fs.writeFileSync(path.join(DIR, 'grafico-responsividade.svg'), graficoResponsividade(JSON.parse(fs.readFileSync(http, 'utf8'))));
  console.log('docs/benchmarks/grafico-responsividade.svg');
}
