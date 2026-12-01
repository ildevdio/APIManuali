import { describe, it, expect } from 'vitest';
import { api, ID_INEXISTENTE, dadosUnicos, cpfUnico, criarArtesao, criarProduto, tokenArtesao, tokenAdm, CEP_VALIDO } from '../helpers/api.js';
import { prisma } from '../../src/db.js';

const CAMPOS_PRIVADOS = ['cpf', 'email', 'cep', 'telefone', 'password'];

function formatarCpf(cpf) {
  return cpf.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4');
}

describe('Artesãos — TC05 e TC09', () => {
  it('TC05: cria artesão e retorna 201 com id, CPF normalizado e perfil', async () => {
    const { username, email } = dadosUnicos('artesao');
    const cpf = cpfUnico();

    const res = await api.post('/api/artesaos').send({
      username,
      password: 'senha123',
      email,
      cep: CEP_VALIDO,
      cpf: formatarCpf(cpf),
      bio: 'Ceramista',
      experiencia: '10 anos',
      telefone: '81999999999'
    });

    expect(res.status).toBe(201);
    expect(res.headers.location).toBe(`/api/artesaos/${res.body.id}`);
    expect(res.body.cpf).toBe(cpf);
    expect(res.body).toMatchObject({
      username,
      email,
      bio: 'Ceramista',
      experiencia: '10 anos',
      telefone: '81999999999'
    });
    expect(res.body).not.toHaveProperty('password');
  });

  it('CPF inválido retorna 400', async () => {
    const { username, email } = dadosUnicos('cpfinvalido');

    const res = await api.post('/api/artesaos').send({
      username,
      password: 'senha123',
      email,
      cep: CEP_VALIDO,
      cpf: '111.111.111-11'
    });

    expect(res.status).toBe(400);
    expect(res.body.erro).toBe('Erro de validação.');
  });

  it('artesão duplicado (username) retorna 409', async () => {
    const { username, email } = dadosUnicos('artesaodup');
    await criarArtesao({ username, email });

    const res = await api.post('/api/artesaos').send({
      username,
      password: 'senha123',
      email: `outro_${email}`,
      cep: CEP_VALIDO,
      cpf: cpfUnico()
    });

    expect(res.status).toBe(409);
    expect(res.body.erro).toMatch(/já está em uso/);
  });

  it('lista e busca artesão por username', async () => {
    const { username, email } = dadosUnicos('artesaobuscar');
    const criado = await criarArtesao({ username, email });

    const lista = await api.get('/api/artesaos');
    expect(lista.status).toBe(200);
    expect(lista.body.some((artesao) => artesao.id === criado.body.id)).toBe(true);

    const busca = await api.get(`/api/artesaos/search?username=${username}`);
    expect(busca.status).toBe(200);
    expect(busca.body.id).toBe(criado.body.id);
  });

  it('TC05: PUT atualiza o perfil e a alteração fica visível em GET /:id', async () => {
    const criado = await criarArtesao();
    const id = criado.body.id;
    const token = await tokenArtesao(criado.body.username);
    const { username, email } = dadosUnicos('artesaoeditado');

    const res = await api.put(`/api/artesaos/${id}`).set('Authorization', `Bearer ${token}`).send({
      username,
      email,
      cep: '54321-000',
      cpf: criado.body.cpf,
      bio: 'Nova bio',
      experiencia: '15 anos',
      telefone: '81988888888'
    });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      id,
      username,
      email,
      bio: 'Nova bio',
      experiencia: '15 anos',
      telefone: '81988888888'
    });
    expect(res.body).not.toHaveProperty('password');

    const consulta = await api.get(`/api/artesaos/${id}`);
    expect(consulta.status).toBe(200);
    expect(consulta.body).toMatchObject({ username, bio: 'Nova bio', experiencia: '15 anos' });
    expect(consulta.body).not.toHaveProperty('email');
  });

  it('TC05: PUT com nova senha troca a credencial de login', async () => {
    const { username, email } = dadosUnicos('artesaosenha');
    const criado = await criarArtesao({ username, email });
    const token = await tokenArtesao(username);

    const res = await api.put(`/api/artesaos/${criado.body.id}`).set('Authorization', `Bearer ${token}`).send({
      username,
      email,
      cep: CEP_VALIDO,
      cpf: criado.body.cpf,
      password: 'novaSenha456'
    });
    expect(res.status).toBe(200);

    const antiga = await api.post('/api/auth/login').send({ username, password: 'senha123', tipo: 'artesao' });
    expect(antiga.status).toBe(400);

    const nova = await api.post('/api/auth/login').send({ username, password: 'novaSenha456', tipo: 'artesao' });
    expect(nova.status).toBe(200);
    expect(nova.body.usuario.papel).toBe('artesao');
  });

  it('TC05: PUT com dados inválidos retorna 400 e id inexistente retorna 404', async () => {
    const criado = await criarArtesao();
    const auth = { Authorization: `Bearer ${await tokenArtesao(criado.body.username)}` };
    const base = {
      username: criado.body.username,
      email: criado.body.email,
      cep: CEP_VALIDO,
      cpf: criado.body.cpf
    };

    const semEmail = await api.put(`/api/artesaos/${criado.body.id}`).set(auth).send({ ...base, email: undefined });
    expect(semEmail.status).toBe(400);

    const cpfInvalido = await api.put(`/api/artesaos/${criado.body.id}`).set(auth).send({ ...base, cpf: '111.111.111-11' });
    expect(cpfInvalido.status).toBe(400);

    const idInvalido = await api.put('/api/artesaos/abc').set(auth).send(base);
    expect(idInvalido.status).toBe(400);

    const adm = { Authorization: `Bearer ${await tokenAdm()}` };
    const inexistente = await api.put(`/api/artesaos/${ID_INEXISTENTE}`).set(adm).send(base);
    expect(inexistente.status).toBe(404);
  });

  it('TC05: PUT com username ou CPF de outro artesão retorna 409', async () => {
    const a = await criarArtesao();
    const b = await criarArtesao();
    const auth = { Authorization: `Bearer ${await tokenArtesao(b.body.username)}` };
    const base = { username: b.body.username, email: b.body.email, cep: CEP_VALIDO, cpf: b.body.cpf };

    const usernameEmUso = await api.put(`/api/artesaos/${b.body.id}`).set(auth).send({ ...base, username: a.body.username });
    expect(usernameEmUso.status).toBe(409);

    const cpfEmUso = await api.put(`/api/artesaos/${b.body.id}`).set(auth).send({ ...base, cpf: a.body.cpf });
    expect(cpfEmUso.status).toBe(409);
  });

  it('TC05: DELETE remove o artesão; repetir ou usar id inexistente retorna 404', async () => {
    const criado = await criarArtesao();
    const dono = { Authorization: `Bearer ${await tokenArtesao(criado.body.username)}` };
    const adm = { Authorization: `Bearer ${await tokenAdm()}` };

    const removido = await api.delete(`/api/artesaos/${criado.body.id}`).set(dono);
    expect(removido.status).toBe(204);

    expect((await api.get(`/api/artesaos/${criado.body.id}`)).status).toBe(404);
    expect((await api.delete(`/api/artesaos/${criado.body.id}`).set(adm)).status).toBe(404);
    expect((await api.delete(`/api/artesaos/${ID_INEXISTENTE}`).set(adm)).status).toBe(404);
  });

  it('TC09: GET /:id devolve o perfil público do artesão sem a senha', async () => {
    const { username, email } = dadosUnicos('artesaoperfil');
    const criado = await criarArtesao({ username, email, bio: 'Bordadeira', experiencia: '5 anos', telefone: '81977777777' });

    const res = await api.get(`/api/artesaos/${criado.body.id}`);

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      id: criado.body.id,
      username,
      bio: 'Bordadeira',
      experiencia: '5 anos'
    });
    // DEF06: perfil público não expõe dados privados.
    for (const campo of CAMPOS_PRIVADOS) {
      expect(res.body).not.toHaveProperty(campo);
    }
  });

  it('DEF06: listagem e busca por username também devolvem só o perfil público', async () => {
    const criado = await criarArtesao();

    const lista = await api.get('/api/artesaos');
    const busca = await api.get(`/api/artesaos/search?username=${criado.body.username}`);
    const daLista = lista.body.find((a) => a.id === criado.body.id);

    for (const perfil of [daLista, busca.body]) {
      for (const campo of CAMPOS_PRIVADOS) {
        expect(perfil).not.toHaveProperty(campo);
      }
    }
  });

  it('DEF06: PUT e DELETE sem token retornam 401; com token de outro artesão, 403', async () => {
    const vitima = await criarArtesao();
    const outro = await criarArtesao();
    const tokenOutro = await tokenArtesao(outro.body.username);
    const corpo = { username: vitima.body.username, email: vitima.body.email, cep: CEP_VALIDO, cpf: vitima.body.cpf };

    expect((await api.put(`/api/artesaos/${vitima.body.id}`).send(corpo)).status).toBe(401);
    expect((await api.delete(`/api/artesaos/${vitima.body.id}`)).status).toBe(401);
    expect((await api.put(`/api/artesaos/${vitima.body.id}`).set('Authorization', `Bearer ${tokenOutro}`).send(corpo)).status).toBe(403);
    expect((await api.delete(`/api/artesaos/${vitima.body.id}`).set('Authorization', `Bearer ${tokenOutro}`)).status).toBe(403);
    expect((await api.get(`/api/artesaos/${vitima.body.id}`)).status).toBe(200);
  });

  it('DEF06: artesão edita o próprio perfil com o JWT do /api/v1 (fluxo do front)', async () => {
    const { username, email } = dadosUnicos('artesaojwt');
    const cadastro = await api.post('/api/v1/auth/register/artesao').send({
      nomeCompleto: username,
      enderecoEmail: email,
      senhaAcesso: 'senha123',
      documentoCpfCnpj: cpfUnico()
    });
    expect(cadastro.status).toBe(201);
    const id = cadastro.body.identificadorArtesao;
    const jwt = { Authorization: `Bearer ${cadastro.body.tokenAcessoJwt}` };
    const corpo = { username, email, cep: CEP_VALIDO, cpf: cadastro.body.documentoCpfCnpj, bio: 'Editado via JWT' };

    const proprio = await api.put(`/api/artesaos/${id}`).set(jwt).send(corpo);
    expect(proprio.status).toBe(200);
    expect(proprio.body.bio).toBe('Editado via JWT');

    const outro = await criarArtesao();
    const alheio = await api.put(`/api/artesaos/${outro.body.id}`).set(jwt)
      .send({ username: outro.body.username, email: outro.body.email, cep: CEP_VALIDO, cpf: outro.body.cpf });
    expect(alheio.status).toBe(403);

    const tokenInvalido = await api.put(`/api/artesaos/${id}`).set('Authorization', 'Bearer nao-e-um-token').send(corpo);
    expect(tokenInvalido.status).toBe(401);
  });

  it('DEF05: excluir artesão com produtos retorna 409 e mantém o artesão', async () => {
    const artesao = await criarArtesao();
    await criarProduto({ artesaoId: artesao.body.id });
    const dono = { Authorization: `Bearer ${await tokenArtesao(artesao.body.username)}` };

    const res = await api.delete(`/api/artesaos/${artesao.body.id}`).set(dono);

    expect(res.status).toBe(409);
    expect(res.body.erro).toMatch(/produtos/);
    expect((await api.get(`/api/artesaos/${artesao.body.id}`)).status).toBe(200);
  });

  it('DEF05: artesão é gravado no banco e produto com artesaoId fica vinculado a ele', async () => {
    const artesao = await criarArtesao();

    const registro = await prisma.artesao.findUnique({ where: { id: artesao.body.id } });
    expect(registro).not.toBeNull();

    const produto = await criarProduto({ artesaoId: artesao.body.id });
    expect(produto.status).toBe(201);
    expect(produto.body.artesaoId).toBe(artesao.body.id);
    expect(produto.body.artesao).toEqual({ id: artesao.body.id, username: artesao.body.username, bio: '' });
  });

  it('DEF05: produto com artesaoId inexistente é recusado (sem trocar pelo artesão padrão)', async () => {
    const res = await criarProduto({ artesaoId: ID_INEXISTENTE });
    expect(res.status).toBe(404);
    expect(res.body.erro).toMatch(/Artesão .* não foi encontrado/);
  });

  it('TC09: GET /:id com id fora do formato UUID retorna 400', async () => {
    const res = await api.get('/api/artesaos/abc');
    expect(res.status).toBe(400);
  });

  it('artesão inexistente retorna 404', async () => {
    const res = await api.get(`/api/artesaos/${ID_INEXISTENTE}`);

    expect(res.status).toBe(404);
  });
});
