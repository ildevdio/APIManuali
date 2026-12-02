import bcrypt from 'bcryptjs';
import { prisma } from '../db.js';
import { createSerialQueue } from '../utils/serialQueue.js';
import { NotFoundError, ConflictError, BadRequestError } from '../utils/errors.js';

// DEF05: artesão persistido no PostgreSQL (tabelas users + artesao), o mesmo
// banco dos produtos. Antes ficava só em memória e o produto acabava vinculado
// ao "artesao-padrao".

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const ARTESAO_SELECT = {
  id: true,
  cpf: true,
  bio: true,
  experiencia: true,
  telefone: true,
  tecnica: true,
  municipio: true,
  statusCuradoria: true,
  user: { select: { username: true, email: true, cep: true, password: true } }
};

function texto(valor) {
  return valor && String(valor).trim() ? String(valor).trim() : null;
}

function igualSemCaixa(valor) {
  return { equals: valor, mode: 'insensitive' };
}

// DTO completo: só para o próprio artesão (respostas de POST/PUT e /auth/me).
function paraDto(a) {
  return {
    id: a.id,
    username: a.user.username,
    email: a.user.email,
    cep: a.user.cep,
    cpf: a.cpf,
    bio: a.bio || '',
    experiencia: a.experiencia || '',
    telefone: a.telefone || '',
    tecnica: a.tecnica || '',
    municipio: a.municipio || '',
    statusCuradoria: a.statusCuradoria
  };
}

// DEF06: perfil público — sem CPF, e-mail, CEP, telefone ou senha.
export function paraPerfilPublico(dto) {
  return {
    id: dto.id,
    username: dto.username,
    bio: dto.bio || '',
    experiencia: dto.experiencia || '',
    tecnica: dto.tecnica || '',
    municipio: dto.municipio || '',
    statusCuradoria: dto.statusCuradoria
  };
}

class ArtesaoService {
  #filaOperacoes = createSerialQueue();

  async #hashPassword(password) {
    return bcrypt.hash(password, 10);
  }

  #normalizarCpf(cpf) {
    return String(cpf).replace(/\D/g, '');
  }

  #validarTexto(valor, campo) {
    if (!valor || !String(valor).trim()) {
      throw new BadRequestError(`${campo} não pode estar vazio.`);
    }
  }

  // Checagem explícita para mensagens claras; as constraints @unique do banco
  // (email, cpf) continuam sendo a última barreira contra corrida.
  async #garantirUnicidade(username, email, cpf, ignorarId = null) {
    const outro = ignorarId ? { NOT: { id: ignorarId } } : {};

    const usernameEmUso = await prisma.artesao.findFirst({
      where: { ...outro, user: { username: igualSemCaixa(username) } },
      select: { id: true }
    });
    if (usernameEmUso) throw new ConflictError(`O username '${username}' já está em uso.`);

    const emailEmUso = await prisma.user.findFirst({
      where: { ...outro, email: igualSemCaixa(email) },
      select: { id: true }
    });
    if (emailEmUso) throw new ConflictError(`O e-mail '${email}' já está em uso.`);

    const cpfEmUso = await prisma.artesao.findFirst({ where: { ...outro, cpf }, select: { id: true } });
    if (cpfEmUso) throw new ConflictError('Este CPF já está cadastrado.');
  }

  #traduzirErroPrisma(error) {
    if (error?.code === 'P2002') {
      const alvo = String(error.meta?.target ?? '');
      if (alvo.includes('cpf')) return new ConflictError('Este CPF já está cadastrado.');
      if (alvo.includes('email')) return new ConflictError('O e-mail já está em uso.');
      return new ConflictError('Registro duplicado.');
    }
    // FK com RESTRICT: o Prisma devolve P2003 ou, no Postgres, um erro genérico
    // com o código 23001 (restrict_violation) / 23503 (foreign_key_violation).
    if (error?.code === 'P2003' || /\b2300[13]\b|violates RESTRICT|foreign key constraint/.test(String(error?.message))) {
      return new ConflictError('O artesão possui produtos vinculados e não pode ser excluído.');
    }
    return error;
  }

  async #buscarRegistro(id) {
    if (!UUID.test(String(id))) return null;
    return prisma.artesao.findUnique({ where: { id }, select: ARTESAO_SELECT });
  }

  async criar(dto) {
    this.#validarTexto(dto.password, 'Senha');
    this.#validarTexto(dto.username, 'Username');
    this.#validarTexto(dto.email, 'E-mail');
    this.#validarTexto(dto.cep, 'CEP');
    this.#validarTexto(dto.cpf, 'CPF');

    const username = dto.username.trim();
    const email = dto.email.trim();
    const cpf = this.#normalizarCpf(dto.cpf);
    const senhaHash = await this.#hashPassword(dto.password);

    return this.#filaOperacoes.enqueue(async () => {
      await this.#garantirUnicidade(username, email, cpf);
      try {
        // User + Artesao no mesmo create aninhado: uma única transação.
        const user = await prisma.user.create({
          data: {
            username,
            password: senhaHash,
            email,
            cep: dto.cep,
            artesao: {
              create: {
                cpf,
                bio: texto(dto.bio),
                experiencia: texto(dto.experiencia),
                telefone: texto(dto.telefone)
              }
            }
          },
          select: { artesao: { select: ARTESAO_SELECT } }
        });
        return paraDto(user.artesao);
      } catch (error) {
        throw this.#traduzirErroPrisma(error);
      }
    });
  }

  async listar() {
    const artesaos = await prisma.artesao.findMany({ select: ARTESAO_SELECT, orderBy: { id: 'asc' } });
    return artesaos.map(paraDto);
  }

  async buscarPorId(id) {
    const artesao = await this.#buscarRegistro(id);
    if (!artesao) {
      throw new NotFoundError(`Artesão com Id ${id} não foi encontrado.`);
    }
    return paraDto(artesao);
  }

  async buscarPorUsername(username) {
    const artesao = await prisma.artesao.findFirst({
      where: { user: { username: igualSemCaixa(String(username).trim()) } },
      select: ARTESAO_SELECT
    });
    if (!artesao) {
      throw new NotFoundError(`Artesão '${username}' não foi encontrado.`);
    }
    return paraDto(artesao);
  }

  async buscarPorEmail(email) {
    const artesao = await prisma.artesao.findFirst({
      where: { user: { email: igualSemCaixa(String(email).trim()) } },
      select: ARTESAO_SELECT
    });
    return artesao ? paraDto(artesao) : null;
  }

  async autenticar(username, senha) {
    const artesao = await prisma.artesao.findFirst({
      where: { user: { username: igualSemCaixa(String(username).trim()) } },
      select: ARTESAO_SELECT
    });
    if (!artesao || !senha) return null;
    const valida = await bcrypt.compare(senha, artesao.user.password);
    return valida ? paraDto(artesao) : null;
  }

  async atualizar(id, dto) {
    if (!(await this.#buscarRegistro(id))) {
      throw new NotFoundError(`Artesão com Id ${id} não foi encontrado.`);
    }

    this.#validarTexto(dto.username, 'Username');
    this.#validarTexto(dto.email, 'E-mail');
    this.#validarTexto(dto.cep, 'CEP');
    this.#validarTexto(dto.cpf, 'CPF');

    const username = dto.username.trim();
    const email = dto.email.trim();
    const cpf = this.#normalizarCpf(dto.cpf);
    const novoHash = dto.password && dto.password.trim() ? await this.#hashPassword(dto.password) : null;

    return this.#filaOperacoes.enqueue(async () => {
      await this.#garantirUnicidade(username, email, cpf, id);
      try {
        const artesao = await prisma.artesao.update({
          where: { id },
          data: {
            cpf,
            bio: texto(dto.bio),
            experiencia: texto(dto.experiencia),
            telefone: texto(dto.telefone),
            user: {
              update: {
                username,
                email,
                cep: dto.cep,
                ...(novoHash ? { password: novoHash } : {})
              }
            }
          },
          select: ARTESAO_SELECT
        });
        return paraDto(artesao);
      } catch (error) {
        throw this.#traduzirErroPrisma(error);
      }
    });
  }

  async aprovarCuradoria(id) {
    const existente = await this.#buscarRegistro(id);
    if (!existente) {
      throw new NotFoundError(`Artesão com Id ${id} não foi encontrado.`);
    }
    if (existente.statusCuradoria === 'aprovado') {
      return paraDto(existente);
    }
    if (existente.statusCuradoria !== 'pendente') {
      throw new BadRequestError('Apenas artesãos pendentes podem ser aprovados.');
    }

    try {
      const artesao = await prisma.artesao.update({
        where: { id },
        data: { statusCuradoria: 'aprovado' },
        select: ARTESAO_SELECT
      });
      return paraDto(artesao);
    } catch (error) {
      if (error?.code === 'P2025') {
        throw new NotFoundError(`Artesão com Id ${id} não foi encontrado.`);
      }
      throw this.#traduzirErroPrisma(error);
    }
  }

  deletar(id) {
    return this.#filaOperacoes.enqueue(async () => {
      if (!(await this.#buscarRegistro(id))) {
        throw new NotFoundError(`Artesão com Id ${id} não foi encontrado.`);
      }
      if (await prisma.product.count({ where: { artesaoId: id } })) {
        throw new ConflictError('O artesão possui produtos vinculados e não pode ser excluído.');
      }
      try {
        // Apagar o User remove o Artesao em cascata.
        await prisma.user.delete({ where: { id } });
      } catch (error) {
        throw this.#traduzirErroPrisma(error);
      }
    });
  }
}

export default new ArtesaoService();
