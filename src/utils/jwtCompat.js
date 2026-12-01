import jwt from 'jsonwebtoken';

// JWT emitido pelas rotas /api/v1 (ManualiFront). Compartilhado entre o compat
// router e os middlewares que precisam reconhecer esse token.
export const JWT_SECRET = process.env.JWT_SECRET || 'dev-secret-manuali-compat';

export function assinarToken(payload) {
  return jwt.sign(payload, JWT_SECRET, { expiresIn: '8h' });
}

export function lerTokenBearer(req) {
  const h = req.headers.authorization;
  if (!h || !h.startsWith('Bearer ')) return null;
  return h.slice(7);
}

// Payload do JWT ou null quando ausente/inválido.
export function lerJwt(req) {
  const token = lerTokenBearer(req);
  if (!token) return null;
  try { return jwt.verify(token, JWT_SECRET); } catch { return null; }
}
