import { asyncHandler } from '../utils/asyncHandler.js';
import AuthService from '../services/AuthService.js';
import { lerTokenBearer, lerJwt } from '../utils/jwtCompat.js';

const PAPEIS_JWT = { ARTESAO: 'artesao', ADMIN: 'adm', CONSUMIDOR: 'comprador' };

// Aceita os dois tokens da API: o de /api/auth/login (token_<papel>_...) e o
// JWT de /api/v1/auth/*. Devolve { id, papel } com papel normalizado ou null.
export function lerSessao(req) {
  const token = lerTokenBearer(req);
  if (!token) return null;
  try {
    const { id, papel } = AuthService.validarToken(token);
    return { id, papel };
  } catch {
    const payload = lerJwt(req);
    if (!payload) return null;
    return { id: payload.sub, papel: PAPEIS_JWT[payload.papel] || 'comprador' };
  }
}

// DEF06: só o próprio artesão (ou um administrador) altera ou exclui o perfil.
const exigirDonoArtesaoOuAdm = asyncHandler(async (req, res, next) => {
  const sessao = lerSessao(req);
  if (!sessao) {
    return res.status(401).json({ erro: 'Token não fornecido ou inválido.' });
  }
  const ehDono = sessao.papel === 'artesao' && sessao.id === req.params.id;
  if (!ehDono && sessao.papel !== 'adm') {
    return res.status(403).json({ erro: 'Acesso negado. Apenas o próprio artesão ou um administrador pode alterar este perfil.' });
  }
  req.usuario = sessao;
  next();
});

export default exigirDonoArtesaoOuAdm;
