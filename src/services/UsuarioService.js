import bcrypt from 'bcryptjs';
import { prisma } from '../db.js';
import { createSerialQueue } from '../utils/serialQueue.js';
import { NotFoundError, ConflictError, BadRequestError } from '../utils/errors.js';

// Consumidor persistido no PostgreSQL (tabela users). Um consumidor é um User
// sem registro em artesao: a mesma tabela guarda a parte "User" dos artesãos.
// Antes ficava só em memória e sumia a cada reinício da API.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SO_CONSUMIDOR = { artesao: { is: null } };
const USUARIO_SELECT = { id: true, username: true, email: true, cep: true };

function igualSemCaixa(valor) {
  return { equals: valor, mode: 'insensitive' };
}

function paraDto(u) {
  return { id: u.id, username: u.username, email: u.email, cep: u.cep };
}

class UsuarioService {
  #filaOperacoes = createSerialQueue();

  async #hashPassword(password) {
    return bcrypt.hash(password, 10);
  }

  #validarTexto(valor, campo) {
    if (!valor || !String(valor).trim()) {
      throw new BadRequestError(`${campo} não pode estar vazio.`);
    }
  }

  #naoEncontrado(id) {
    return new NotFoundError(`Usuário de Id ${id} não existe ou não foi localizado...`);
  }

  // Username é único entre consumidores; e-mail é único na tabela users inteira
  // (o índice UNIQUE do banco continua sendo a última barreira contra corrida).
  async #garantirUnicidade(username, email, ignorarId = null) {
    const outro = ignorarId ? { NOT: { id: ignorarId } } : {};

    const usernameEmUso = await prisma.user.findFirst({
      where: { ...outro, ...SO_CONSUMIDOR, username: igualSemCaixa(username) },
      select: { id: true }
    });
    if (usernameEmUso) throw new ConflictError(`O username '${username}' já está em uso.`);

    const emailEmUso = await prisma.user.findFirst({
      where: { ...outro, email: igualSemCaixa(email) },
      select: { id: true }
    });
    if (emailEmUso) throw new ConflictError(`O e-mail '${email}' já está em uso.`);
  }

  #traduzirErroPrisma(error) {
    if (error?.code === 'P2002') return new ConflictError('O e-mail já está em uso.');
    return error;
  }

  async #buscarRegistro(id, select = USUARIO_SELECT) {
    if (!UUID.test(String(id))) return null;
    return prisma.user.findFirst({ where: { id, ...SO_CONSUMIDOR }, select });
  }

  async criar(dto) {
    this.#validarTexto(dto.password, 'Senha');
    this.#validarTexto(dto.username, 'Username');
    this.#validarTexto(dto.email, 'E-mail');
    this.#validarTexto(dto.cep, 'CEP');

    const username = dto.username.trim();
    const email = dto.email.trim();
    const senhaHash = await this.#hashPassword(dto.password);

    return this.#filaOperacoes.enqueue(async () => {
      await this.#garantirUnicidade(username, email);
      try {
        const usuario = await prisma.user.create({
          data: { username, password: senhaHash, email, cep: String(dto.cep).trim() },
          select: USUARIO_SELECT
        });
        return paraDto(usuario);
      } catch (error) {
        throw this.#traduzirErroPrisma(error);
      }
    });
  }

  async listar() {
    const usuarios = await prisma.user.findMany({
      where: SO_CONSUMIDOR,
      select: USUARIO_SELECT,
      orderBy: { username: 'asc' }
    });
    return usuarios.map(paraDto);
  }

  async buscarPorId(id) {
    const usuario = await this.#buscarRegistro(id);
    if (!usuario) throw this.#naoEncontrado(id);
    return paraDto(usuario);
  }

  async buscarPorUsername(username) {
    const usuario = await prisma.user.findFirst({
      where: { ...SO_CONSUMIDOR, username: igualSemCaixa(String(username).trim()) },
      select: USUARIO_SELECT
    });
    if (!usuario) {
      throw new NotFoundError(`Usuário de nome ${username} não existe ou não foi localizado...`);
    }
    return paraDto(usuario);
  }

  async buscarPorEmail(email) {
    const usuario = await prisma.user.findFirst({
      where: { ...SO_CONSUMIDOR, email: igualSemCaixa(String(email || '').trim()) },
      select: USUARIO_SELECT
    });
    return usuario ? paraDto(usuario) : null;
  }

  async autenticar(username, senha) {
    const usuario = await prisma.user.findFirst({
      where: { ...SO_CONSUMIDOR, username: igualSemCaixa(String(username || '').trim()) },
      select: { ...USUARIO_SELECT, password: true }
    });
    if (!usuario || !senha) return null;
    const valida = await bcrypt.compare(senha, usuario.password);
    return valida ? paraDto(usuario) : null;
  }

  // Login do frontend (/api/v1/auth/login) é por e-mail.
  async autenticarPorEmail(email, senha) {
    const usuario = await prisma.user.findFirst({
      where: { ...SO_CONSUMIDOR, email: igualSemCaixa(String(email || '').trim()) },
      select: { ...USUARIO_SELECT, password: true }
    });
    if (!usuario || !senha) return null;
    const valida = await bcrypt.compare(senha, usuario.password);
    return valida ? paraDto(usuario) : null;
  }

  async atualizar(id, dto) {
    this.#validarTexto(dto.username, 'Username');
    this.#validarTexto(dto.email, 'E-mail');
    this.#validarTexto(dto.cep, 'CEP');

    const username = dto.username.trim();
    const email = dto.email.trim();
    const novoHash = dto.password && dto.password.trim()
      ? await this.#hashPassword(dto.password)
      : null;

    return this.#filaOperacoes.enqueue(async () => {
      if (!(await this.#buscarRegistro(id, { id: true }))) throw this.#naoEncontrado(id);
      await this.#garantirUnicidade(username, email, id);
      try {
        const usuario = await prisma.user.update({
          where: { id },
          data: {
            username,
            email,
            cep: String(dto.cep).trim(),
            ...(novoHash ? { password: novoHash } : {})
          },
          select: USUARIO_SELECT
        });
        return paraDto(usuario);
      } catch (error) {
        throw this.#traduzirErroPrisma(error);
      }
    });
  }

  deletar(id) {
    return this.#filaOperacoes.enqueue(async () => {
      if (!(await this.#buscarRegistro(id, { id: true }))) throw this.#naoEncontrado(id);
      await prisma.user.delete({ where: { id } });
    });
  }
}

export default new UsuarioService();
