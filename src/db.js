import { PrismaClient } from '@prisma/client';

function urlComPool() {
  const url = process.env.DATABASE_URL;
  if (!url || /[?&]connection_limit=/.test(url)) return url;
  const limite = Number(process.env.DB_POOL_SIZE) || 10;
  return `${url}${url.includes('?') ? '&' : '?'}connection_limit=${limite}`;
}

const url = urlComPool();

// Instância única: um só pool de conexões para toda a API.
export const prisma = new PrismaClient(url ? { datasources: { db: { url } } } : {});
