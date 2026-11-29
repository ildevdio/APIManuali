// Benchmark da ARQUITETURA DISTRIBUÍDA (Parte 2 — FCCPD).
//
// Sobe a API principal e o Serviço de Recomendações como processos separados
// (iguais aos de produção) e mede, por HTTP real:
//   A) custo do salto de rede: /health direto no serviço x via API principal;
//   B) latência e throughput do relatório via API principal, sequencial x
//      paralelo, com 1 e com 4 clientes simultâneos (onde cai o overhead de rede/JSON);
//   C) responsividade do serviço: latência de /health ENQUANTO um relatório
//      grande roda (sequencial bloqueia o event loop; paralelo não).
//
// Uso: npm run benchmark:http   (requer o PostgreSQL do .env no ar)
// Env opcionais: BENCH_HTTP_HEALTH_REQS=500 BENCH_HTTP_REL_REQS=8 BENCH_HTTP_FATOR=20
import fs from 'fs';
import path from 'path';
import { performance } from 'perf_hooks';
import { RAIZ, subirProcesso, esperarPronto } from './lib/processos.js';
import { stats, ambiente } from './lib/estatistica.js';

const PORTA_API = 3201;
const PORTA_REC = 3202;
const API = `http://127.0.0.1:${PORTA_API}`;
const REC = `http://127.0.0.1:${PORTA_REC}`;
const OUT_DIR = path.join(RAIZ, 'docs', 'benchmarks');

const HEALTH_REQS = Number(process.env.BENCH_HTTP_HEALTH_REQS || 500);
const REL_REQS = Number(process.env.BENCH_HTTP_REL_REQS || 8);
const FATOR = Number(process.env.BENCH_HTTP_FATOR || 20);
const FATOR_BLOQUEIO = 40;

async function req(url, corpo) {
  const t0 = performance.now();
  const res = await fetch(url, corpo
    ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) }
    : undefined);
  const body = await res.json();
  if (!res.ok) throw new Error(`${url} -> HTTP ${res.status}: ${JSON.stringify(body)}`);
  return { ms: performance.now() - t0, body };
}

// Gerador de carga simples: `concorrencia` clientes disparando em loop até
// completar `total` requisições. Devolve latências e throughput (req/s).
async function carga(total, concorrencia, fn) {
  const latencias = [];
  const corpos = [];
  let proximo = 0;
  const t0 = performance.now();
  await Promise.all(Array.from({ length: concorrencia }, async () => {
    while (proximo < total) {
      proximo++;
      const r = await fn();
      latencias.push(r.ms);
      corpos.push(r.body);
    }
  }));
  const duracaoS = (performance.now() - t0) / 1000;
  return { ...stats(latencias), throughputReqS: Number((total / duracaoS).toFixed(2)), corpos };
}

async function aquecer() {
  for (let i = 0; i < 20; i++) {
    await req(`${REC}/health`);
    await req(`${API}/api/recomendacoes/distribuido/health`);
  }
  await req(`${API}/api/recomendacoes/distribuido/relatorio/sequencial`, { fonte: 'catalogo', fatorExpansao: FATOR });
  await req(`${API}/api/recomendacoes/distribuido/relatorio/paralelo`, { fonte: 'catalogo', fatorExpansao: FATOR, forcarParalelo: true });
}

// C) dispara um relatório grande e, ao mesmo tempo, sonda /health do serviço a cada 25 ms.
async function responsividade(modo) {
  const sondas = [];
  let rodando = true;
  const relatorio = req(`${API}/api/recomendacoes/distribuido/relatorio/${modo}`, { fonte: 'catalogo', fatorExpansao: FATOR_BLOQUEIO, forcarParalelo: true })
    .finally(() => { rodando = false; });
  await new Promise(r => setTimeout(r, 30)); // garante que o relatório já começou
  while (rodando) {
    const { ms } = await req(`${REC}/health`);
    sondas.push(ms);
    await new Promise(r => setTimeout(r, 25));
  }
  const rel = await relatorio;
  const s = stats(sondas);
  return { modo, duracaoRelatorioMs: Number(rel.ms.toFixed(1)), produtos: rel.body.totalProdutos, sondas: s.n, healthMedianaMs: s.medianMs, healthP95Ms: s.p95Ms, healthMaxMs: s.maxMs };
}

function semCorpos({ corpos, ...r }) { return r; }

function markdown(res) {
  const { ambiente: a, config: c, saltoRede: A, relatorio: B, responsividade: C } = res;
  const l = [];
  l.push('# Benchmark — arquitetura distribuída (HTTP de ponta a ponta)');
  l.push('');
  l.push(`Gerado por \`npm run benchmark:http\` em ${a.data}. Os dois serviços rodam como processos Node separados na mesma máquina (${a.cpu}, ${a.cpusLogicas} threads, ${a.ramTotalGb} GB, ${a.plataforma}, Node ${a.node}); cliente de carga em um terceiro processo usando \`fetch\` com keep-alive.`);
  l.push('');
  l.push(`## A) Custo do salto de rede — \`/health\` (${c.healthReqs} requisições, 10 clientes simultâneos)`);
  l.push('');
  l.push('| Caminho | Mediana (ms) | p95 (ms) | p99 (ms) | Throughput (req/s) |');
  l.push('|---|---:|---:|---:|---:|');
  l.push(`| Cliente → Serviço de Recomendações (direto) | ${A.direto.medianMs} | ${A.direto.p95Ms} | ${A.direto.p99Ms} | ${A.direto.throughputReqS} |`);
  l.push(`| Cliente → API principal → Serviço (1 salto extra) | ${A.viaApi.medianMs} | ${A.viaApi.p95Ms} | ${A.viaApi.p99Ms} | ${A.viaApi.throughputReqS} |`);
  l.push(`| **Overhead do salto (mediana)** | **+${A.overheadMedianaMs} ms** | | | |`);
  l.push('');
  l.push(`## B) Relatório via API principal (${B.produtos} produtos, ${c.relReqs} requisições por cenário)`);
  l.push('');
  l.push('| Endpoint | Clientes simultâneos | Mediana (ms) | p95 (ms) | Throughput (relatórios/s) | Tempo de cálculo no serviço (ms) | Fila de espera + rede + JSON (ms) |');
  l.push('|---|---:|---:|---:|---:|---:|---:|');
  for (const r of B.cenarios) {
    l.push(`| ${r.modo} | ${r.concorrencia} | ${r.medianMs} | ${r.p95Ms} | ${r.throughputReqS} | ${r.calculoMedianoMs} | ${r.overheadMedianoMs} |`);
  }
  l.push('');
  l.push(`## C) Responsividade do serviço durante um relatório de ${C[0].produtos} produtos`);
  l.push('');
  l.push('Enquanto o relatório roda, um cliente sonda `GET /health` do serviço a cada 25 ms.');
  l.push('');
  l.push('| Modo do relatório | Duração do relatório (ms) | Sondas respondidas | /health mediana (ms) | /health p95 (ms) | /health máx (ms) |');
  l.push('|---|---:|---:|---:|---:|---:|');
  for (const r of C) {
    l.push(`| ${r.modo} | ${r.duracaoRelatorioMs} | ${r.sondas} | ${r.healthMedianaMs} | ${r.healthP95Ms} | ${r.healthMaxMs} |`);
  }
  l.push('');
  return l.join('\n');
}

async function main() {
  const env = { RECOMENDACAO_LOG: 'off' };
  const rec = subirProcesso('rec', 'src/distributed/recomendacao-service/server.js', { ...env, RECOMENDACAO_PORT: String(PORTA_REC) });
  const api = subirProcesso('api', 'src/index.js', { ...env, PORT: String(PORTA_API), RECOMENDACAO_SERVICE_URL: REC });
  try {
    await Promise.all([esperarPronto(`${REC}/health`), esperarPronto(`${API}/health`)]);
    console.log('Processos prontos. Aquecendo...');
    await aquecer();

    console.log('A) salto de rede...');
    const direto = semCorpos(await carga(HEALTH_REQS, 10, () => req(`${REC}/health`)));
    const viaApi = semCorpos(await carga(HEALTH_REQS, 10, () => req(`${API}/api/recomendacoes/distribuido/health`)));
    const saltoRede = { direto, viaApi, overheadMedianaMs: Number((viaApi.medianMs - direto.medianMs).toFixed(2)) };

    console.log('B) relatório via API...');
    const cenarios = [];
    let produtos = 0;
    for (const concorrencia of [1, 4]) {
      for (const modo of ['sequencial', 'paralelo']) {
        const corpo = { fonte: 'catalogo', fatorExpansao: FATOR, forcarParalelo: true };
        const r = await carga(REL_REQS, concorrencia, () => req(`${API}/api/recomendacoes/distribuido/relatorio/${modo}`, corpo));
        produtos = r.corpos[0].totalProdutos;
        const calc = stats(r.corpos.map(b => b.duracaoMs));
        cenarios.push({
          modo: `${modo}${modo === 'paralelo' ? ` (${r.corpos[0].workers} workers)` : ''}`,
          concorrencia,
          ...semCorpos(r),
          calculoMedianoMs: calc.medianMs,
          overheadMedianoMs: Number((r.medianMs - calc.medianMs).toFixed(2)),
        });
        console.log(`   ${modo} c=${concorrencia}: mediana ${r.medianMs} ms, ${r.throughputReqS} rel/s`);
      }
    }

    console.log('C) responsividade...');
    const resp = [await responsividade('sequencial'), await responsividade('paralelo')];

    const resultado = {
      ambiente: await ambiente(),
      config: { healthReqs: HEALTH_REQS, relReqs: REL_REQS, fator: FATOR, fatorBloqueio: FATOR_BLOQUEIO },
      saltoRede,
      relatorio: { produtos, cenarios },
      responsividade: resp,
    };
    fs.mkdirSync(OUT_DIR, { recursive: true });
    fs.writeFileSync(path.join(OUT_DIR, 'resultado-http.json'), JSON.stringify(resultado, null, 2));
    const texto = markdown(resultado);
    fs.writeFileSync(path.join(OUT_DIR, 'resultado-http.md'), texto);
    console.log('\n' + texto);
  } finally {
    await rec.parar();
    await api.parar();
  }
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
