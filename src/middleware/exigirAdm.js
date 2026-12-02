import { asyncHandler } from '../utils/asyncHandler.js';
import { lerSessao } from './exigirDonoArtesaoOuAdm.js';

const exigirAdm = asyncHandler(async (req, res, next) => {
  const sessao = lerSessao(req);
  if (!sessao) {
    return res.status(401).json({ erro: 'Token não fornecido ou inválido.' });
  }
  if (sessao.papel !== 'adm') {
    return res.status(403).json({ erro: 'Acesso negado. Apenas um administrador pode aprovar a curadoria.' });
  }
  req.usuario = sessao;
  next();
});

export default exigirAdm;
