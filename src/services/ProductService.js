import { prisma } from '../db.js';
import { NotFoundError, BadRequestError, ConflictError } from '../utils/errors.js';
import { agruparItens } from '../utils/agruparItens.js';
import { cacheProdutos } from '../utils/cache.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LIMITE_MAXIMO = 100;

function texto(valor) {
  if (valor === undefined || valor === null) return undefined;
  const t = String(valor).trim();
  return t || undefined;
}

function inteiroPositivo(valor) {
  const n = Number.parseInt(valor, 10);
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

function contem(valor) {
  return { contains: valor, mode: 'insensitive' };
}

const PRODUCT_SELECT = {
  id: true,
  nome: true,
  descricao: true,
  preco: true,
  estoque: true,
  ativo: true,
  fotos: true,
  historia: true,
  artesaoId: true,
  categoriaId: true,
  categoria: {
    select: { nome: true }
  },
  // Só dados públicos do artesão (DEF06): nome do ateliê e bio.
  artesao: {
    select: { id: true, bio: true, user: { select: { username: true } } }
  }
};

function produtoToDto(produto) {
  return {
    id: produto.id,
    nome: produto.nome,
    descricao: produto.descricao || '',
    preco: Number(produto.preco),
    estoque: produto.estoque,
    ativo: produto.ativo,
    categoria: produto.categoria?.nome || '',
    fotos: produto.fotos || [],
    historia: produto.historia || '',
    artesaoId: produto.artesaoId,
    artesao: produto.artesao
      ? { id: produto.artesao.id, username: produto.artesao.user?.username || '', bio: produto.artesao.bio || '' }
      : null
  };
}

async function garantirCategoria(nome) {
  const n = nome ? nome.trim() : 'sem categoria';
  return prisma.categoria.upsert({ where: { nome: n }, update: {}, create: { nome: n } });
}

// DEF05: se um artesaoId foi informado, ele precisa existir — nunca troca em
// silêncio pelo "artesao-padrao". O padrão só é usado quando nenhum id vem.
async function garantirArtesao(artesaoId) {
  if (artesaoId) {
    const existente = UUID.test(String(artesaoId))
      ? await prisma.artesao.findUnique({ where: { id: artesaoId }, select: { id: true } })
      : null;
    if (!existente) {
      throw new NotFoundError(`Artesão com Id ${artesaoId} não foi encontrado.`);
    }
    return artesaoId;
  }
  const user = await prisma.user.upsert({
    where: { email: 'artesao-padrao@teste.local' },
    create: { username: 'artesao-padrao', email: 'artesao-padrao@teste.local', password: '123456', cep: '00000-000' },
    update: { username: 'artesao-padrao' }
  });
  const Artesao = await prisma.artesao.upsert({
    where: { id: user.id },
    create: { id: user.id, cpf: '00000000000' },
    update: { cpf: '00000000000' }
  });
  return Artesao.id;
}

class ProductService {
  _normalizarFotos(dto, atuais = []) {
    if (Array.isArray(dto.fotos) && dto.fotos.length) return dto.fotos.filter(Boolean);
    if (Array.isArray(dto.urlImagensGaleria) && dto.urlImagensGaleria.length) return dto.urlImagensGaleria.filter(Boolean);
    if (dto.urlImagem) return [dto.urlImagem];
    if (dto.imagem) return [dto.imagem];
    if (dto.url) return [dto.url];
    return atuais;
  }

  async criar(dto) {
    if (dto.preco < 0) {
      throw new BadRequestError('Preço deve ser maior que zero.');
    }

    const [categoria, artesaoId] = await Promise.all([
      garantirCategoria(dto.categoria),
      garantirArtesao(dto.artesaoId)
    ]);
    const fotos = this._normalizarFotos(dto, []);

    const produto = await prisma.product.create({
      data: {
        nome: dto.nome,
        descricao: dto.descricao || null,
        preco: dto.preco,
        estoque: dto.estoque || 0,
        ativo: dto.ativo !== undefined ? dto.ativo : true,
        fotos,
        historia: dto.historia || null,
        artesaoId,
        categoriaId: categoria?.id
      },
      select: PRODUCT_SELECT
    });

    cacheProdutos.invalidar();
    return produtoToDto(produto);
  }

  // Filtros e paginação executados no banco. Sem `limite` devolve tudo (contrato antigo).
  async buscar({ nome, termo, categoria, ativo, artesaoId, pagina, limite } = {}) {
    const f = {
      nome: texto(nome),
      termo: texto(termo),
      categoria: texto(categoria),
      ativo: typeof ativo === 'boolean' ? ativo : undefined,
      artesaoId: texto(artesaoId),
      take: inteiroPositivo(limite) ? Math.min(inteiroPositivo(limite), LIMITE_MAXIMO) : undefined
    };
    f.pagina = f.take ? inteiroPositivo(pagina) || 1 : undefined;

    if (f.artesaoId && !UUID.test(f.artesaoId)) {
      return { itens: [], total: 0, pagina: f.pagina, limite: f.take };
    }

    return cacheProdutos.obter(`lista:${JSON.stringify(f)}`, async () => {
      const where = {};
      if (f.ativo !== undefined) where.ativo = f.ativo;
      if (f.artesaoId) where.artesaoId = f.artesaoId;
      if (f.categoria) where.categoria = { nome: contem(f.categoria) };
      if (f.nome) where.nome = contem(f.nome);
      if (f.termo) {
        where.OR = [
          { nome: contem(f.termo) },
          { descricao: contem(f.termo) },
          { categoria: { nome: contem(f.termo) } }
        ];
      }

      const consulta = { where, select: PRODUCT_SELECT, orderBy: { id: 'asc' } };

      if (!f.take) {
        const produtos = await prisma.product.findMany(consulta);
        return { itens: produtos.map(produtoToDto), total: produtos.length };
      }

      const [produtos, total] = await Promise.all([
        prisma.product.findMany({ ...consulta, skip: (f.pagina - 1) * f.take, take: f.take }),
        prisma.product.count({ where })
      ]);
      return { itens: produtos.map(produtoToDto), total, pagina: f.pagina, limite: f.take };
    });
  }

  async listar() {
    return [...(await this.buscar()).itens];
  }

  async buscarPorId(id) {
    if (!UUID.test(String(id))) {
      throw new NotFoundError(`Produto com Id ${id} não foi encontrado...`);
    }
    return cacheProdutos.obter(`id:${id}`, async () => {
      const produto = await prisma.product.findUnique({
        where: { id },
        select: PRODUCT_SELECT
      });
      if (!produto) {
        throw new NotFoundError(`Produto com Id ${id} não foi encontrado...`);
      }
      return produtoToDto(produto);
    });
  }

  // Uma única query para vários ids (evita N+1). Ids inexistentes ficam fora do Map.
  async buscarPorIds(ids) {
    const validos = [...new Set((ids || []).map(String))].filter(id => UUID.test(id)).sort();
    if (validos.length === 0) return new Map();
    const produtos = await cacheProdutos.obter(`ids:${validos.join(',')}`, async () => {
      const encontrados = await prisma.product.findMany({
        where: { id: { in: validos } },
        select: PRODUCT_SELECT
      });
      return encontrados.map(produtoToDto);
    });
    return new Map(produtos.map(p => [p.id, p]));
  }

  async buscarPorNome(nome) {
    return [...(await this.buscar({ nome })).itens];
  }

  async atualizar(id, dto) {
    const existente = await prisma.product.findUnique({ where: { id } });
    if (!existente) {
      throw new NotFoundError(`Produto com Id ${id} não foi encontrado...`);
    }

    // Sem artesaoId no corpo, o produto continua com o artesão atual.
    const [categoria, artesaoId] = await Promise.all([
      garantirCategoria(dto.categoria),
      dto.artesaoId ? garantirArtesao(dto.artesaoId) : existente.artesaoId
    ]);

    const fotos = this._normalizarFotos(dto, existente.fotos || []);

    const produto = await prisma.product.update({
      where: { id },
      data: {
        nome: dto.nome,
        descricao: dto.descricao || null,
        preco: dto.preco,
        estoque: dto.estoque,
        ativo: dto.ativo,
        fotos,
        historia: dto.historia || null,
        artesaoId,
        categoriaId: categoria?.id
      },
      select: PRODUCT_SELECT
    });

    cacheProdutos.invalidar();
    return produtoToDto(produto);
  }

  async deletar(id) {
    const existente = await prisma.product.findUnique({ where: { id } });
    if (!existente) {
      throw new NotFoundError(`Produto com Id ${id} não foi encontrado...`);
    }
    await prisma.product.delete({ where: { id } });
    cacheProdutos.invalidar();
  }

  async reservarEstoque(itens) {
    const pedidos = agruparItens(itens);

    if (pedidos.some(p => p.quantidade <= 0)) {
      throw new BadRequestError('Quantidade deve ser maior que zero.');
    }

    const produtos = await prisma.product.findMany({
      where: { id: { in: pedidos.map(p => p.idProduto) } }
    });

    const mapa = new Map(produtos.map(p => [p.id, p]));

    for (const { idProduto, quantidade } of pedidos) {
      const produto = mapa.get(idProduto);
      if (!produto) {
        throw new NotFoundError(`Produto com Id ${idProduto} não foi encontrado...`);
      }
      if (!produto.ativo) {
        throw new BadRequestError(`O produto '${produto.nome}' está inativo.`);
      }
      if (produto.estoque < quantidade) {
        throw new ConflictError(`Estoque insuficiente para '${produto.nome}'. Disponível: ${produto.estoque}.`);
      }
    }

    // Reserva atômica: cada decremento só acontece se ainda houver estoque (UPDATE condicional),
    // e tudo roda numa transação — se qualquer item falhar, nada é reservado (rollback).
    // Ordenar por id mantém a mesma ordem de lock entre pedidos concorrentes (evita deadlock).
    const ordenados = [...pedidos].sort((a, b) => (a.idProduto < b.idProduto ? -1 : a.idProduto > b.idProduto ? 1 : 0));

    await prisma.$transaction(async (tx) => {
      for (const { idProduto, quantidade } of ordenados) {
        const { count } = await tx.product.updateMany({
          where: { id: idProduto, ativo: true, estoque: { gte: quantidade } },
          data: { estoque: { decrement: quantidade } }
        });
        if (count === 0) {
          const produto = mapa.get(idProduto);
          throw new ConflictError(`Estoque insuficiente para '${produto.nome}'.`);
        }
      }
    });
    cacheProdutos.invalidar();

    return pedidos.map(({ idProduto, quantidade }) => ({
      idProduto,
      quantidade,
      precoUnitario: Number(mapa.get(idProduto).preco)
    }));
  }

  async devolverEstoque(itens) {
    if (!itens || itens.length === 0) return;
    // Um único lote transacional; ids que não existem mais são ignorados (count 0).
    await prisma.$transaction(itens.map(({ idProduto, quantidade }) =>
      prisma.product.updateMany({
        where: { id: idProduto },
        data: { estoque: { increment: quantidade } }
      })
    ));
    cacheProdutos.invalidar();
  }
}

export default new ProductService();
