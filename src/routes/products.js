import express from 'express';
import productService from '../services/ProductService.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { validate } from '../middleware/validate.js';
import { enviarLista, lerBooleano } from '../utils/paginacao.js';

const router = express.Router();

const schemas = {
  listar: {
    query: {
      categoria: { type: 'string', required: false, max: 100 },
      ativo: { type: 'string', required: false, max: 5 },
      pagina: { type: 'positiveInteger', required: false },
      limite: { type: 'positiveInteger', required: false }
    }
  },
  buscarPorNome: {
    query: {
      nome: { type: 'string', required: false, max: 100 },
      pagina: { type: 'positiveInteger', required: false },
      limite: { type: 'positiveInteger', required: false }
    }
  },
  buscarPorId: {
    params: {
      id: { type: 'uuid', required: true }
    }
  },
  criar: {
    body: {
      nome: { type: 'string', required: true, min: 1, max: 100 },
      descricao: { type: 'string', required: false, max: 500 },
      preco: { type: 'positiveNumber', required: true },
      estoque: { type: 'nonNegativeInteger', required: true },
      ativo: { type: 'boolean', required: false },
      categoria: { type: 'string', required: false, max: 100 },
      fotos: { type: 'array', required: false },
      historia: { type: 'string', required: false, max: 2000 },
      artesaoId: { type: 'uuid', required: false }
    }
  },
  atualizar: {
    params: {
      id: { type: 'uuid', required: true }
    },
    body: {
      nome: { type: 'string', required: true, min: 1, max: 100 },
      descricao: { type: 'string', required: false, max: 500 },
      preco: { type: 'positiveNumber', required: true },
      estoque: { type: 'nonNegativeInteger', required: true },
      ativo: { type: 'boolean', required: true },
      categoria: { type: 'string', required: false, max: 100 },
      fotos: { type: 'array', required: false },
      historia: { type: 'string', required: false, max: 2000 },
      artesaoId: { type: 'uuid', required: false }
    }
  },
  deletar: {
    params: {
      id: { type: 'uuid', required: true }
    }
  }
};

// GET: /api/products?categoria=&ativo=&pagina=&limite=
router.get('/', validate(schemas.listar), asyncHandler(async (req, res) => {
  const { categoria, ativo, pagina, limite } = req.query;
  const resultado = await productService.buscar({ categoria, ativo: lerBooleano(ativo), pagina, limite });
  enviarLista(res, resultado);
}));

// GET: /api/products/search?nome=caneca&pagina=&limite=
router.get('/search', validate(schemas.buscarPorNome), asyncHandler(async (req, res) => {
  const { nome, pagina, limite } = req.query;
  const resultado = await productService.buscar({ nome, pagina, limite });
  enviarLista(res, resultado);
}));

// GET: /api/products/5
router.get('/:id', validate(schemas.buscarPorId), asyncHandler(async (req, res) => {
  const id = req.params.id;
  const produto = await productService.buscarPorId(id);
  res.json(produto);
}))

// POST: /api/products
router.post('/', validate(schemas.criar), asyncHandler(async (req, res) => {
  const produto = await productService.criar(req.body);
  res.status(201).location(`/api/products/${produto.id}`).json(produto);
}))

// PUT: /api/products/5
router.put('/:id', validate(schemas.atualizar), asyncHandler(async (req, res) => {
  const id = req.params.id;
  const produto = await productService.atualizar(id, req.body);
  res.json(produto);
}))

// DELETE: /api/products/5
router.delete('/:id', validate(schemas.deletar), asyncHandler(async (req, res) => {
  const id = req.params.id;
  await productService.deletar(id);
  res.status(204).send();
}))

export default router;