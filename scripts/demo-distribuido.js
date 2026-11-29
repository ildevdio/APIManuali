// Demonstração (evidência da entrega, item c): sobe a API principal e o
// Serviço de Recomendações como DOIS processos separados, faz chamadas reais
// pela API principal e salva requisições, respostas e logs dos dois lados em
// docs/evidencias/. Por fim derruba o serviço para mostrar o isolamento de falha.
//
// Uso: npm run demo:distribuido   (requer o PostgreSQL do .env no ar)
import fs from 'fs';
import os from 'os';
import path from 'path';
import { RAIZ, subirProcesso, esperarPronto } from './lib/processos.js';

const PORTA_API = Number(process.env.DEMO_PORTA_API || 3101);
const PORTA_REC = Number(process.env.DEMO_PORTA_REC || 3102);
const API = `http://localhost:${PORTA_API}`;
const REC = `http://localhost:${PORTA_REC}`;
const OUT_DIR = path.join(RAIZ, 'docs', 'evidencias');

const passos = [];

async function chamar(titulo, metodo, caminho, corpo) {
  const inicio = performance.now();
  const res = await fetch(API + caminho, {
    method: metodo,
    headers: corpo ? { 'Content-Type': 'application/json' } : undefined,
    body: corpo ? JSON.stringify(corpo) : undefined,
  });
  const ms = Number((performance.now() - inicio).toFixed(1));
  const body = await res.json().catch(() => null);
  passos.push({ titulo, metodo, caminho, corpo, status: res.status, ms, body });
  console.log(`[${res.status}] ${metodo} ${caminho} (${ms} ms) — ${titulo}`);
  return body;
}

function resumir(body) {
  if (Array.isArray(body)) return { tipo: 'array', total: body.length };
  if (body && Object.prototype.hasOwnProperty.call(body, 'relatorio')) {
    const { relatorio, ...resto } = body;
    return resto;
  }
  return body;
}

function markdown(logApi, logRec) {
  const l = [];
  l.push('# Evidência — comunicação entre API principal e Serviço de Recomendações');
  l.push('');
  l.push(`Gerado automaticamente por \`npm run demo:distribuido\` em ${new Date().toISOString()}.`);
  l.push('');
  l.push(`- Máquina: ${os.cpus().length} CPUs (${os.cpus()[0]?.model?.trim()}), ${(os.totalmem() / 1024 ** 3).toFixed(1)} GB RAM, ${process.platform} ${os.release()}, Node ${process.version}`);
  l.push(`- API principal: processo próprio em \`${API}\` (\`node src/index.js\`)`);
  l.push(`- Serviço de Recomendações: processo próprio em \`${REC}\` (\`node src/distributed/recomendacao-service/server.js\`)`);
  l.push('- Todas as chamadas abaixo foram feitas **na API principal**. Ela consulta o banco e chama o serviço por HTTP/REST.');
  l.push('');
  l.push('## Chamadas e respostas');
  l.push('');
  for (const p of passos) {
    l.push(`### ${p.titulo}`);
    l.push('');
    l.push(`\`${p.metodo} ${p.caminho}\`${p.corpo ? ` corpo \`${JSON.stringify(p.corpo)}\`` : ''} → **HTTP ${p.status}** em ${p.ms} ms`);
    l.push('');
    l.push('```json');
    l.push(JSON.stringify(resumir(p.body), null, 2));
    l.push('```');
    l.push('');
  }
  l.push('## Log do Serviço de Recomendações (recebimento real das chamadas)');
  l.push('');
  l.push('Cada linha `request` com `"origem":"api-principal"` foi enviada pelo cliente HTTP da API principal. O `requestId` é o mesmo devolvido na resposta acima.');
  l.push('');
  l.push('```text');
  l.push(...logRec);
  l.push('```');
  l.push('');
  l.push('## Log da API principal');
  l.push('');
  l.push('```text');
  l.push(...logApi);
  l.push('```');
  l.push('');
  return l.join('\n');
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const rec = subirProcesso('recomendacao-service', 'src/distributed/recomendacao-service/server.js',
    { RECOMENDACAO_PORT: String(PORTA_REC) }, path.join(OUT_DIR, 'log-recomendacao-service.txt'));
  const api = subirProcesso('api-principal', 'src/index.js',
    { PORT: String(PORTA_API), RECOMENDACAO_SERVICE_URL: REC }, path.join(OUT_DIR, 'log-api-principal.txt'));

  try {
    await Promise.all([esperarPronto(`${REC}/health`), esperarPronto(`${API}/health`)]);
    console.log(`PIDs — api-principal: ${api.filho.pid}, recomendacao-service: ${rec.filho.pid}`);

    await chamar('1. Health da API principal', 'GET', '/health');
    await chamar('2. API principal → Serviço: health remoto', 'GET', '/api/recomendacoes/distribuido/health');
    await chamar('3. Relatório com produtos REAIS do banco (API lê no Prisma e envia ao serviço)', 'POST', '/api/recomendacoes/distribuido/relatorio/paralelo', { forcarParalelo: true });
    await chamar('4. Catálogo pequeno (23 produtos ativos): modo adaptativo escolhe sequencial', 'POST', '/api/recomendacoes/distribuido/relatorio/paralelo', { fonte: 'catalogo' });
    await chamar('5. Catálogo grande (460 produtos ativos) — sequencial', 'POST', '/api/recomendacoes/distribuido/relatorio/sequencial', { fonte: 'catalogo', fatorExpansao: 20 });
    await chamar('6. Catálogo grande (460 produtos ativos) — paralelo (worker_threads)', 'POST', '/api/recomendacoes/distribuido/relatorio/paralelo', { fonte: 'catalogo', fatorExpansao: 20, workers: 4 });

    console.log('Derrubando o Serviço de Recomendações...');
    await rec.parar();
    await chamar('7. Serviço fora do ar: API principal responde 503 controlado', 'GET', '/api/recomendacoes/distribuido/health');
    await chamar('8. Serviço fora do ar: catálogo/checkout da API principal seguem funcionando', 'GET', '/api/products');
  } finally {
    await rec.parar();
    await api.parar();
  }

  const md = markdown(api.linhas, rec.linhas);
  const arquivo = path.join(OUT_DIR, 'demo-distribuido.md');
  fs.writeFileSync(arquivo, md);
  console.log(`\nEvidência salva em ${path.relative(RAIZ, arquivo)}`);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
