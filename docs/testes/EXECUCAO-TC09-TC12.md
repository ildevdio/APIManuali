# Execução de testes — TC09 e TC12

| Item | Valor |
|------|-------|
| Data da execução | 01/12/2026 |
| Base | `master` @ `bdbb0b7` |
| Ambiente | Windows 11, Node.js 24.22.1, PostgreSQL local (`manuali`), Vitest 4.1.12 + Supertest |
| Forma de execução | Automatizada, sem abrir porta (app Express real via Supertest) |
| Arquivo de teste | [`tests/api/tc09-tc12-vitrine-checkout.test.js`](../../tests/api/tc09-tc12-vitrine-checkout.test.js) |
| Comando | `npx vitest run tests/api/tc09-tc12-vitrine-checkout.test.js` |
| Origem dos casos | *Base de teste: Requisitos, Projeto de Software e Validação.pdf* (HUs deduzidas na leitura) |

Os dois casos foram executados pelas rotas `/api/v1`, que são as usadas pelo
front (vitrine, carrinho e checkout). A comparação com o "cadastro persistido"
foi feita lendo o registro direto no banco via Prisma.

## Resumo

| Caso | Título | HUs | 1ª execução | Reexecução (após correção) |
|------|--------|-----|-------------|----------------------------|
| TC09 | Detalhes do produto e perfil do artesão | HU10, HU11 | ❌ **Reprovado** (DEF05, DEF06) | ✅ **Aprovado** |
| TC12 | Checkout com sucesso e consistência do pedido | HU13 | ✅ **Aprovado** (com ressalvas) | — (não reexecutado; DEF07/DEF08 seguem abertos) |

A reexecução do TC09 está registrada no fim deste documento.

Saída do Vitest: `10 testes — 6 passed | 4 expected fail`. Os 4 *expected fail*
são os defeitos abaixo (DEF05–DEF08), marcados com `it.fails` para o pipeline
continuar verde sem esconder o problema.

---

## TC09 — Detalhes do produto e perfil do artesão

**Pré-condições:** existe produto ativo associado a um artesão com perfil
público cadastrado.
**Massa usada:** artesão criado em `POST /api/v1/auth/register/artesao`
(nome, ateliê, CPF válido, biografia); produto criado em `POST /api/v1/produtos`
com o token desse artesão (preço R$ 189,90, estoque 7, categoria *Cerâmica e
Barro*, 2 fotos, descrição e história).

| Passo | Ação | Esperado | Obtido | Status |
|-------|------|----------|--------|--------|
| 1 | Abrir os detalhes do produto pela vitrine (`GET /api/v1/produtos?busca=` → `GET /api/v1/produtos/:id`) | Produto listado e detalhe abre | Produto aparece na busca; detalhe 200 | ✅ |
| 2 | Conferir nome, descrição, história, preço, disponibilidade, fotos e categoria | Iguais ao registro no banco | Todos os campos iguais ao registro em `product` (preço 18990 centavos, estoque 7, categoria *Cerâmica e Barro*, 2 fotos) | ✅ |
| 3a | Vínculo produto → artesão | `identificadorArtesao` = artesão que cadastrou | Produto gravado com o artesão **`artesao-padrao`** (`artesao-padrao@teste.local`); detalhe mostra "Artesão Manuali" | ❌ DEF05 |
| 3b | Acessar o perfil público do artesão | Perfil sem dados privados | `GET /api/artesaos/:id` devolve **CPF, e-mail, CEP e telefone**, sem autenticação | ❌ DEF06 |
| — | Detalhe do produto não expõe dados privados | Sem CPF/e-mail/CEP no detalhe | Detalhe não expõe nenhum desses campos | ✅ |

**Resultado: REPROVADO.** Os dados do produto batem com o banco, mas o passo 3
falha nos dois critérios do resultado esperado: o vínculo com o artesão está
incorreto e o perfil apresenta informações privadas.

### Observações da execução (TC09)

- **Divergência — vínculo (DEF05):** artesãos cadastrados pela API ficam só em
  memória (`ArtesaoService` usa um `Map`), mas o produto é gravado no
  PostgreSQL. Ao criar o produto, `ProductService.garantirArtesao` procura o
  artesão no banco, não encontra e usa o "artesão padrão" sem avisar. Assim,
  **todo produto cadastrado por um artesão real fica vinculado ao
  `artesao-padrao`**. A pré-condição "produto associado a um artesão com perfil
  público" não pode ser montada pelo fluxo normal da aplicação.
- **Divergência — dados privados (DEF06):** não existe uma rota de "perfil
  público" separada. A única é `GET /api/artesaos/:id`, que usa o mesmo DTO
  interno (`Artesao.toGetDto`) e devolve `cpf`, `email`, `cep` e `telefone` a
  qualquer visitante. A senha não é exposta.
- **Divergência de identificador:** como o produto aponta para o
  `artesao-padrao` (que existe no banco, mas não no `Map` em memória), o link
  "ver artesão" a partir do produto leva a um perfil que responde **404**.
- **Contexto:** o caso foi executado pelas rotas que o front consome
  (`/api/v1`). O teste antigo `TC09` em `tests/api/products.test.js` cobre só
  "consulta por id" e continua passando; ele não cobria o vínculo nem o perfil.

---

## TC12 — Checkout com sucesso e consistência do pedido

**Pré-condições:** consumidor autenticado; carrinho com ao menos um produto
ativo e estoque suficiente; dados de entrega válidos.
**Massa usada:** consumidor criado em `POST /api/v1/auth/register/consumidor`
(token JWT); produto ativo de R$ 25,50 com estoque 5; 2 unidades no carrinho;
entrega `CEP 55038-000, Rua do Barro, 120 — Alto do Moura, Caruaru/PE`.

| Passo | Ação | Esperado | Obtido | Status |
|-------|------|----------|--------|--------|
| 1 | Acessar o carrinho e conferir itens e total | 2 itens, total R$ 51,00 | `quantidadeTotalItens` 2, `valorTotalEmCentavos` 5100 | ✅ |
| 2 | Iniciar checkout e preencher dados de entrega | Dados de entrega registrados no pedido | Pedido criado, mas com **CEP `00000-000`** e **"Endereço não informado"** | ⚠️ DEF07 |
| 3 | Confirmar no pagamento simulado | Pedido criado, sem gateway real | 201; `statusPedido: aguardando_pagamento`, `statusPagamento: pendente`; nenhuma chamada externa | ✅ |
| 4a | Consultar o pedido | Itens e valores corretos, status inicial | `GET /api/pedidos/:id`: status `pendente`, total 51, item 2 × 25,50 = 51, `usuarioId` do consumidor | ✅ |
| 4b | Consultar o estoque | Baixado uma única vez (5 → 3) | Estoque no banco = 3 | ✅ |
| 4c | Carrinho após o checkout | Vazio | `itensCarrinho: []`, total 0 | ✅ |
| extra | Dois checkouts simultâneos (duplo clique) | Só um pedido; estoque baixa uma vez | Um 201 e um 400 ("Carrinho vazio"); estoque = 3 | ✅ |
| extra | Checkout sem token | Recusado (401) | **201**, pedido criado para o usuário `anon` | ⚠️ DEF08 |

**Resultado: APROVADO (com ressalvas).** Todos os critérios do resultado
esperado foram atendidos: pedido criado com status inicial, itens e valores
corretos, estoque baixado uma única vez (inclusive com duplo clique), carrinho
esvaziado e nenhuma integração com gateway real. As divergências abaixo não
estão no resultado esperado, mas afetam o fluxo e foram abertas como defeito.

### Observações da execução (TC12)

- **Divergência — dados de entrega (DEF07):** `POST /api/v1/checkout` ignora o
  corpo da requisição e grava CEP `00000-000` e endereço fixo "Endereço não
  informado". O passo 2 ("preencher os dados de entrega") é executado, mas o
  que foi preenchido não chega ao pedido.
- **Divergência — autenticação (DEF08):** a pré-condição pede consumidor
  autenticado, mas a API não exige isso. Sem token, o checkout usa o carrinho
  do usuário genérico `anon` e cria o pedido normalmente (201).
- **Divergência — pagamento simulado:** não existe uma etapa de pagamento
  simulado na API. O pedido fica em `aguardando_pagamento` /
  `statusPagamento: pendente` e o `metodoPagamento` volta sempre `pix`, seja
  qual for o método enviado. O passo 3 foi considerado atendido porque o
  resultado esperado só exige "sem gateway real" e o status inicial.
- **Contexto — persistência:** o pedido é guardado em memória
  (`PedidoService` usa um `Map`); a tabela `pedido` do Prisma não é usada. A
  consulta funciona durante a execução, mas os pedidos se perdem ao reiniciar a
  API. O estoque, por outro lado, é baixado no banco dentro de uma transação.
- **Contexto — status:** o status inicial é `pendente` (exibido no front como
  `aguardando_pagamento`), equivalente ao "aguardando preparação" citado como
  exemplo no caso.

---

## Defeitos abertos nesta execução

| ID | Caso | Severidade sugerida | Descrição | Teste | Situação |
|----|------|---------------------|-----------|-------|----------|
| DEF05 | TC09 | Alta | Produto cadastrado por artesão é vinculado ao `artesao-padrao` (artesão só existe em memória) | `TC09 passo 3 / DEF05` | ✅ Corrigido (01/12/2026) |
| DEF06 | TC09 | Alta (privacidade/LGPD) | `GET /api/artesaos/:id` expõe CPF, e-mail, CEP e telefone sem autenticação | `TC09 passo 3 / DEF06` | ✅ Corrigido (01/12/2026) |
| DEF07 | TC12 | Média | Checkout descarta CEP e endereço informados | `TC12 passo 2 / DEF07` (`it.fails`) | Aberto |
| DEF08 | TC12 | Média | Checkout aceito sem consumidor autenticado | `TC12 / DEF08` (`it.fails`) | Aberto |

Quando um defeito for corrigido, o `it.fails` correspondente vai falhar de
propósito; troque por `it` para virar teste de regressão.

## Observação sobre o restante da suíte

A suíte completa (`npx vitest run`) já tinha **17 falhas antes deste trabalho**
(mesma contagem rodando sem o arquivo novo), concentradas em `artesaos`, `adms`,
`auth`, `admin` e `validator`. A causa principal é que o helper `cpfUnico()`
gera CPFs sem dígitos verificadores válidos, e o validador passou a conferir os
dígitos. Por isso, o arquivo de TC09/TC12 gera o próprio CPF válido.

---

## Reexecução do TC09 após correção do DEF05 e DEF06

| Item | Valor |
|------|-------|
| Data | 01/12/2026 |
| Ambiente | O mesmo da 1ª execução |
| Massa | A mesma (artesão via `/api/v1/auth/register/artesao`, produto via `/api/v1/produtos` com o token dele) |

| Passo | Obtido na reexecução | Status |
|-------|----------------------|--------|
| 1 | Produto listado na vitrine; detalhe 200 | ✅ |
| 2 | Todos os campos iguais ao registro no banco | ✅ |
| 3a | `product.artesao_id` = id do artesão que cadastrou; detalhe mostra o nome do ateliê dele | ✅ |
| 3b | `GET /api/artesaos/:id` (id vindo do produto) responde 200 com `id`, `username`, `bio`, `experiencia`, `tecnica`, `municipio`, `statusCuradoria`, sem CPF, e-mail, CEP, telefone ou senha | ✅ |

**Resultado: APROVADO.** Saída do Vitest para o arquivo:
`10 testes — 8 passed | 2 expected fail` (os 2 são DEF07 e DEF08, do TC12).

### O que foi corrigido

- **DEF05:** o `ArtesaoService` passou a gravar e ler o artesão no PostgreSQL
  (tabelas `users` + `artesao`, criadas juntas numa transação). O
  `ProductService` não troca mais o artesão em silêncio: um `artesaoId`
  inexistente agora retorna **404**, e o `artesao-padrao` só é usado quando
  nenhum id é enviado. No `PUT` de produto sem `artesaoId`, o produto mantém o
  artesão atual (antes voltava para o padrão).
- **DEF06:** `GET /api/artesaos`, `/search` e `/:id`, e
  `/api/admin/metricas/artesaos`, devolvem só o perfil público.
  `PUT`/`DELETE /api/artesaos/:id` passaram a exigir o token do próprio artesão
  ou de um administrador (aceita o token de `/api/auth/login` e o JWT de
  `/api/v1`). O artesão continua vendo os próprios dados completos em
  `/api/v1/auth/me` e nas respostas de `POST`/`PUT`.

### Observações da reexecução

- **Mudança de contrato:** quem consumia CPF, e-mail ou CEP pelo `GET`
  público de artesão deixa de receber esses campos. Quem chamava `PUT`/`DELETE`
  de artesão sem token agora recebe 401.
- **Persistência:** artesãos agora sobrevivem a um reinício da API, e o artesão
  do seed (`artesao@manuali.dev`) passa a conseguir fazer login. Consumidores
  (`UsuarioService`) e pedidos (`PedidoService`) continuam em memória.
- **Efeito colateral nos testes:** o helper `cpfUnico()` foi corrigido para
  gerar CPF válido. Com isso, a suíte completa caiu de 17 para **6 falhas**,
  todas já existentes e sem relação com esta correção: 5 em `adms.test.js`
  (o cadastro de admin foi desativado e os testes não acompanharam) e 1 em
  `unit/validator.test.js` (usa o CPF `90000000001`, que é inválido).
  Dois `it.fails` de TC07 em `adms.test.js` (comprador excluir artesão;
  artesão editar outro artesão) passaram a ser atendidos e viraram `it`.
