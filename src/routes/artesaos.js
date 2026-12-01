import express from 'express';
import artesaoService, { paraPerfilPublico } from '../services/ArtesaoService.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { validate } from '../middleware/validate.js';
import exigirDonoArtesaoOuAdm from '../middleware/exigirDonoArtesaoOuAdm.js';

const router = express.Router();

const schemas = {
  criar: {
    body: {
      username: { type: 'string', required: true, min: 3, max: 50 },
      password: { type: 'string', required: true, min: 6 },
      email: { type: 'email', required: true },
      cep: { type: 'cep', required: true },
      cpf: { type: 'cpfCnpj', required: true }
    }
  },
  buscarPorUsername: {
    query: {
      username: { type: 'string', required: true, min: 1, max: 100 }
    }
  },
  buscarPorId: {
    params: {
      id: { type: 'uuid', required: true }
    }
  },
  atualizar: {
    params: {
      id: { type: 'uuid', required: true }
    },
    body: {
      username: { type: 'string', required: true, min: 3, max: 50 },
      email: { type: 'email', required: true },
      cep: { type: 'cep', required: true },
      cpf: { type: 'cpfCnpj', required: true }
    }
  },
  deletar: {
    params: {
      id: { type: 'uuid', required: true }
    }
  }
};

// GETs são públicos e devolvem só o perfil público (DEF06): sem CPF, e-mail,
// CEP ou telefone. O próprio artesão vê os dados completos em /api/v1/auth/me.

// GET: /api/artesaos
router.get('/', asyncHandler(async (req, res) => {
  const artesaos = await artesaoService.listar();
  res.json(artesaos.map(paraPerfilPublico));
}));

// GET: /api/artesaos/search?username=maria
router.get('/search', validate(schemas.buscarPorUsername), asyncHandler(async (req, res) => {
  const { username } = req.query;
  const artesao = await artesaoService.buscarPorUsername(username);
  res.json(paraPerfilPublico(artesao));
}));

// GET: /api/artesaos/5
router.get('/:id', validate(schemas.buscarPorId), asyncHandler(async (req, res) => {
  const id = req.params.id;
  const artesao = await artesaoService.buscarPorId(id);
  res.json(paraPerfilPublico(artesao));
}));

// POST: /api/artesaos
router.post('/', validate(schemas.criar), asyncHandler(async (req, res) => {
  const artesao = await artesaoService.criar(req.body);
  res.status(201).location(`/api/artesaos/${artesao.id}`).json(artesao);
}));

// PUT: /api/artesaos/5 — só o próprio artesão ou um administrador
router.put('/:id', validate(schemas.atualizar), exigirDonoArtesaoOuAdm, asyncHandler(async (req, res) => {
  const id = req.params.id;
  const artesao = await artesaoService.atualizar(id, req.body);
  res.json(artesao);
}));

// DELETE: /api/artesaos/5 — só o próprio artesão ou um administrador
router.delete('/:id', validate(schemas.deletar), exigirDonoArtesaoOuAdm, asyncHandler(async (req, res) => {
  const id = req.params.id;
  await artesaoService.deletar(id);
  res.status(204).send();
}));

export default router;