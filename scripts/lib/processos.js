// Utilitários para subir a API principal e o Serviço de Recomendações como
// processos Node separados (como em produção) e esperar ficarem prontos.
import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

export const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

export function subirProcesso(nome, script, env, arquivoLog) {
  const filho = spawn(process.execPath, [script], {
    cwd: RAIZ,
    env: { ...process.env, ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const linhas = [];
  const out = arquivoLog ? fs.createWriteStream(arquivoLog) : null;
  const coletar = (buf) => {
    const txt = buf.toString();
    out?.write(txt);
    for (const l of txt.split(/\r?\n/)) if (l.trim()) linhas.push(l);
  };
  filho.stdout.on('data', coletar);
  filho.stderr.on('data', coletar);
  const saiu = new Promise((resolve) => filho.once('exit', resolve));
  return {
    nome,
    filho,
    linhas,
    async parar() {
      // No Windows um processo morto por sinal fica com exitCode null,
      // então a saída é acompanhada pela promise "saiu".
      filho.kill();
      await saiu;
      out?.end();
    },
  };
}

export async function esperarPronto(url, tentativas = 60) {
  for (let i = 0; i < tentativas; i++) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch { /* ainda subindo */ }
    await new Promise(r => setTimeout(r, 250));
  }
  throw new Error(`Timeout esperando ${url}`);
}
