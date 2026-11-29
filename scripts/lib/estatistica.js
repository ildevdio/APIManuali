export function percentil(ordenados, p) {
  if (!ordenados.length) return 0;
  const idx = Math.min(ordenados.length - 1, Math.max(0, Math.ceil((p / 100) * ordenados.length) - 1));
  return ordenados[idx];
}

const r2 = v => Number(v.toFixed(2));

export function stats(valores) {
  const s = [...valores].sort((a, b) => a - b);
  const mean = s.reduce((a, b) => a + b, 0) / s.length;
  const variance = s.reduce((acc, v) => acc + (v - mean) ** 2, 0) / s.length;
  return {
    n: s.length,
    meanMs: r2(mean),
    medianMs: r2(percentil(s, 50)),
    p95Ms: r2(percentil(s, 95)),
    p99Ms: r2(percentil(s, 99)),
    minMs: r2(s[0]),
    maxMs: r2(s[s.length - 1]),
    stdDevMs: r2(Math.sqrt(variance)),
  };
}

export function ambiente() {
  return import('os').then(({ default: os }) => ({
    data: new Date().toISOString(),
    node: process.version,
    plataforma: `${process.platform} ${os.release()}`,
    arquitetura: process.arch,
    cpu: os.cpus()[0]?.model?.trim(),
    cpusLogicas: os.cpus().length,
    ramTotalGb: r2(os.totalmem() / 1024 ** 3),
  }));
}
