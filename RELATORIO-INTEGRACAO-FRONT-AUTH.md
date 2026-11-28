# Relatório de mudanças – Integração Front/Back (ManualiFront + APIManuali)

## 1) `ManualiFront/services/productsService.ts` – correção de import

### Antes
```ts
import { api } from "./api";
import type { ProductApiData, ProductSearchParams } from "@/types/product";
```

### Depois
```ts
import api from "./api";
import type { ProductApiData, ProductSearchParams } from "@/types/product";
```

**Por quê:** `services/api.ts` exporta o cliente Axios como `export default api`. O import nomeado `{ api }` causava erro de build no Turbopack/Next.js (`Export api doesn't exist in target module`).  
**Impacto:** elimina o erro de build e permite que os serviços de produto usem o cliente HTTP real configurado.

---

## 2) `ManualiFront/services/api.ts` – baseURL e envio de token

### Antes
```ts
import axios from "axios";

const api = axios.create({
  baseURL: process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001/api/v1",
  headers: {
    "Content-Type": "application/json",
  },
});

export default api;
```

### Depois
```ts
import axios from "axios";
import { obterSessao } from "@/lib/auth";

const api = axios.create({
  baseURL: process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001/api/v1",
  headers: {
    "Content-Type": "application/json",
  },
});

api.interceptors.request.use((config) => {
  const sessao = obterSessao();
  if (sessao?.tokenAcessoJwt) {
    config.headers.Authorization = `Bearer ${sessao.tokenAcessoJwt}`;
  }
  return config;
});

export default api;
```

**Por quê:** o front precisa apontar para o backend APIManuali (`3001`) e, após login/cadastro, enviar o JWT nas requisições protegidas. O interceptor reaproveita a sessão já salva no `localStorage`.  
**Impacto:** requisições passam a usar a URL correta do backend e, quando houver sessão, incluem `Authorization: Bearer ...` automaticamente, sem alterar cada serviço.

---

## 3) `ManualiFront/lib/auth.ts` – persistência mínima de sessão (novo arquivo)

### Antes
Arquivo inexistente.

### Depois
```ts
export type SessaoUsuario = {
  tokenAcessoJwt: string
  papelUsuario: "ARTESAO" | "CONSUMIDOR" | "ADMIN"
  nomeCompleto?: string
  enderecoEmail?: string
  identificadorUsuario?: string
  identificadorArtesao?: string
}

const STORAGE_KEY = "manuali_sessao"

export function salvarSessao(sessao: SessaoUsuario) {
  if (typeof window === "undefined") return
  localStorage.setItem(STORAGE_KEY, JSON.stringify(sessao))
}

export function obterSessao(): SessaoUsuario | null {
  if (typeof window === "undefined") return null
  const raw = localStorage.getItem(STORAGE_KEY)
  if (!raw) return null
  try {
    return JSON.parse(raw) as SessaoUsuario
  } catch {
    return null
  }
}

export function limparSessao() {
  if (typeof window === "undefined") return
  localStorage.removeItem(STORAGE_KEY)
}
```

**Por quê:** o contrato do compat retorna `tokenAcessoJwt` e `papelUsuario`; o front precisava de um local único e simples para persistir/ler/limpar sessão, sem criar contexto global ou mexer em estrutura existente.  
**Impacto:** login, cadastro, interceptor da API e menu de usuário passam a compartilhar o mesmo estado de sessão. O guard `window` evita erro em renderização não-browser.

---

## 4) `ManualiFront/components/auth/login-form.tsx` – integração com login real

### Antes (trecho principal)
```tsx
import Link from "next/link"
import { useForm } from "react-hook-form"
...
import { loginSchema, type LoginValues, type UserType } from "@/lib/validations/auth"

export function LoginForm() {
  const {
    register,
    handleSubmit,
    setValue,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<LoginValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { tipo: "artesao", email: "", senha: "" },
  })

  const tipo = watch("tipo")

  async function onSubmit(values: LoginValues) {
    // TODO: integrar com a API de autenticação
    console.log("login", values)
  }

  ...
  <Button type="submit" size="lg" disabled={isSubmitting}>
    Entrar no espaço
  </Button>
```

### Depois (trecho principal)
```tsx
import { useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
...
import api from "@/services/api"
import { salvarSessao, type SessaoUsuario } from "@/lib/auth"

export function LoginForm() {
  const router = useRouter()
  const [erroGeral, setErroGeral] = useState<string | null>(null)
  ...

  async function onSubmit(values: LoginValues) {
    setErroGeral(null)
    try {
      const papelDesejado = values.tipo === "artesao" ? "ARTESAO" : "CONSUMIDOR"
      const { data } = await api.post<SessaoUsuario>("/auth/login", {
        enderecoEmail: values.email,
        senhaAcesso: values.senha,
        papelDesejado,
      })
      salvarSessao(data)
      router.push("/")
    } catch (err: any) {
      const msg =
        err?.response?.data?.erro ||
        err?.response?.data?.mensagem ||
        err?.message ||
        "Não foi possível entrar."
      setErroGeral(String(msg))
    }
  }

  ...
  {erroGeral && (
    <p className="text-sm text-destructive" role="alert">
      {erroGeral}
    </p>
  )}

  <Button type="submit" size="lg" disabled={isSubmitting}>
    {isSubmitting ? "Entrando..." : "Entrar no espaço"}
  </Button>
```

**Por quê:** o formulário estava com TODO e só fazia `console.log`. O backend compat já expõe `POST /api/v1/auth/login` com `enderecoEmail`, `senhaAcesso`, `papelDesejado`, retornando `perfilFromUser` com `tokenAcessoJwt`.  
**Impacto:** login passa a autenticar de fato, persistir sessão e redirecionar para `/`. Erros de credencial/validação ficam visíveis ao usuário.

---

## 5) `ManualiFront/components/auth/registro-form.tsx` – cadastro integrado e auto-login

### Antes (trecho principal)
```tsx
async function onSubmit(values: RegistroValues) {
  // TODO: integrar com a API de cadastro
  console.log("registro", values)
}

...
<Button type="submit" size="lg" disabled={isSubmitting}>
  Concluir cadastro
</Button>
```

### Depois (trecho principal)
```tsx
async function onSubmit(values: RegistroValues) {
  setErroGeral(null)
  try {
    const endpoint =
      values.tipo === "artesao" ? "/auth/register/artesao" : "/auth/register/consumidor"
    const payload =
      values.tipo === "artesao"
        ? {
            nomeCompleto: values.nome,
            enderecoEmail: values.email,
            senhaAcesso: values.senha,
            documentoCpfCnpj: values.documento,
            biografiaAtelie: values.biografia,
          }
        : {
            nomeCompleto: values.nome,
            enderecoEmail: values.email,
            senhaAcesso: values.senha,
          }

    const { data } = await api.post<SessaoUsuario>(endpoint, payload)
    salvarSessao(data)
    router.push("/")
  } catch (err: any) {
    const msg =
      err?.response?.data?.erro ||
      err?.response?.data?.mensagem ||
      err?.response?.data?.detalhes?.[0]?.mensagem ||
      err?.message ||
      "Não foi possível concluir o cadastro."
    setErroGeral(String(msg))
  }
}

...
{erroGeral && (
  <p className="text-sm text-destructive" role="alert">
    {erroGeral}
  </p>
)}

<Button type="submit" size="lg" disabled={isSubmitting}>
  {isSubmitting ? "Cadastrando..." : "Concluir cadastro"}
</Button>
```

**Por quê:** o cadastro não chamava a API. Além disso, o fluxo desejado era entrar já autenticado após cadastro. O backend compat retorna o mesmo shape de sessão no registro.  
**Impacto:** cadastro cria usuário no backend, salva sessão e envia o usuário para `/` já autenticado. Erros de validação (ex.: CPF/CNPJ/email) são exibidos no formulário.

---

## 6) `ManualiFront/components/layout/user-menu.tsx` – estado de sessão e logout

### Antes (trecho principal)
```tsx
import Link from "next/link";
...
interface UserMenuProps {
  isLoggedIn?: boolean;
}

export function UserMenu({ isLoggedIn = false }: UserMenuProps) {
  if (!isLoggedIn) {
    return (
      <Button render={<Link href="/login" />}>
        Entrar
      </Button>
    );
  }

  ...
  <DropdownMenuItem variant="destructive">
    <LogOutIcon />
    Sair
  </DropdownMenuItem>
```

### Depois (trecho principal)
```tsx
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
...
import { limparSessao, obterSessao } from "@/lib/auth";

export function UserMenu({ isLoggedIn = false }: UserMenuProps) {
  const router = useRouter();
  const [sessaoAtiva, setSessaoAtiva] = useState(isLoggedIn);

  useEffect(() => {
    setSessaoAtiva(isLoggedIn || !!obterSessao());
  }, [isLoggedIn]);

  function handleLogout() {
    limparSessao();
    setSessaoAtiva(false);
    router.push("/login");
    router.refresh();
  }

  if (!sessaoAtiva) {
    return (
      <Button nativeButton={false} render={<Link href="/login" />}>
        Entrar
      </Button>
    );
  }

  ...
  <DropdownMenuItem variant="destructive" onClick={handleLogout}>
    <LogOutIcon />
    Sair
  </DropdownMenuItem>
```

**Por quê:** após login/cadastro, a home continuava mostrando “Entrar” porque o `UserMenu` dependia só da prop `isLoggedIn` (nunca passada). Também havia warning do Base UI ao renderizar `Button` como `Link` sem `nativeButton={false}`.  
**Impacto:** o header reflete a sessão real do `localStorage`; logout limpa a sessão e redireciona para `/login`; warning de acessibilidade/semântica do botão é removido.

---

## 7) `ManualiFront/next.config.ts` – domínios de imagem remota

### Antes
```ts
images: {
  remotePatterns: [
    {
      protocol: "https",
      hostname: "images.unsplash.com",
    },
  ],
},
```

### Depois
```ts
images: {
  remotePatterns: [
    {
      protocol: "https",
      hostname: "images.unsplash.com",
    },
    {
      protocol: "https",
      hostname: "thumb.wikimedia.org",
    },
    {
      protocol: "https",
      hostname: "upload.wikimedia.org",
    },
  ],
},
```

**Por quê:** produtos cadastrados podem ter imagens hospedadas em domínios externos (ex.: Wikimedia). O `next/image` bloqueia hosts não configurados.  
**Impacto:** imagens desses domínios passam a renderizar. Requer reinício do dev server do Next.js.

---

## 8) `ManualiFront/package.json` – porta do dev server

### Antes
```json
"scripts": {
  "dev": "next dev -p 3001",
  "build": "next build",
  "start": "next start -p 3001",
  "lint": "eslint"
}
```

### Depois
```json
"scripts": {
  "dev": "next dev -p 3000",
  "build": "next build",
  "start": "next start -p 3000",
  "lint": "eslint"
}
```

**Por quê:** o front foi configurado para rodar na 3000, enquanto o backend fica na 3001.  
**Impacto:** evita conflito com o backend na 3001. O front passa a subir em `http://localhost:3000`; `NEXT_PUBLIC_API_URL` deve apontar para `http://localhost:3001/api/v1`.

---

## 9) `ManualiFront/.env` – correção de configuração (arquivo gitignored)

### Antes
```env
"NEXT_PUBLIC_API_URL=http://localhost:3001/api/v1" | Out-File -FilePath .env.local -Encoding utf8
```

### Depois
```env
NEXT_PUBLIC_API_URL=http://localhost:3001/api/v1
```

**Por quê:** o `.env` continha um comando PowerShell literal, não uma variável válida.  
**Impacto:** o Next.js consegue ler `NEXT_PUBLIC_API_URL` corretamente. Requer reinício do dev server para variáveis de ambiente.

---

## 10) `APIManuali/src/routes/compat.js` – aliases em inglês para produtos

### Antes
Não existiam rotas `/products`, `/products/search`, `/products/:id` no compat. O front ManualiFront chamava esses endpoints e recebia 404.

### Depois (bloco adicionado)
```js
// ---- Products (EN aliases para ManualiFront) ----
router.get('/products', asyncHandler(async (req, res) => {
  const { categoria, busca, nome, artesaoId, incluirInativos, ativo } = req.query;
  let produtos = await productService.listar();
  if (incluirInativos === 'true' || ativo === 'false') {
    // inclui inativos quando explicitamente pedido
  } else {
    produtos = produtos.filter(p => p.ativo !== false);
  }
  if (typeof ativo !== 'undefined') {
    if (ativo === 'true') produtos = produtos.filter(p => p.ativo !== false);
    if (ativo === 'false') produtos = produtos.filter(p => p.ativo === false);
  }
  if (categoria && categoria !== 'todos') {
    const cat = CATEGORIAS.find(c => c.identificadorCategoria === categoria);
    const catNome = cat ? cat.nomeCategoria.toLowerCase() : String(categoria).toLowerCase();
    produtos = produtos.filter(p => (p.categoria || '').toLowerCase().includes(catNome));
  }
  const termo = busca || nome;
  if (termo) {
    const b = String(termo).toLowerCase();
    produtos = produtos.filter(p => [p.nome, p.descricao, p.categoria].filter(Boolean).some(v => String(v).toLowerCase().includes(b)));
  }
  if (artesaoId) produtos = produtos.filter(p => p.artesaoId === artesaoId);
  res.json(produtos.map(p => produtoToManualiFront(p)));
}));

router.get('/products/search', asyncHandler(async (req, res) => {
  const { nome, categoria, ativo } = req.query;
  let produtos = await productService.listar();
  if (typeof ativo !== 'undefined') {
    if (String(ativo) === 'true') produtos = produtos.filter(p => p.ativo !== false);
    if (String(ativo) === 'false') produtos = produtos.filter(p => p.ativo === false);
  } else {
    produtos = produtos.filter(p => p.ativo !== false);
  }
  if (nome) {
    const n = String(nome).toLowerCase();
    produtos = produtos.filter(p => String(p.nome || '').toLowerCase().includes(n));
  }
  if (categoria) {
    const c = String(categoria).toLowerCase();
    produtos = produtos.filter(p => String(p.categoria || '').toLowerCase().includes(c));
  }
  res.json(produtos.map(p => produtoToManualiFront(p)));
}));

router.get('/products/:id', asyncHandler(async (req, res) => {
  const p = await productService.buscarPorId(req.params.id);
  res.json(produtoToManualiFront(p));
}));
```

**Por quê:** o `productsService.ts` do ManualiFront chama `/products`, `/products/search` e `/products/:id`, esperando `ProductApiData[]`/`ProductApiData`. O backend compat tinha `/produtos` (PT) com shape diferente.  
**Impacto:** remove os 404 de listagem/detalhe/busca no front. As rotas retornam `produtoToManualiFront(...)`, compatível com `types/product.ts`. Requer reinício do backend para carregar as novas rotas.

---

## Observações operacionais
- **Reiniciar backend APIManuali** após mudanças em `src/routes/compat.js`.
- **Reiniciar dev server do ManualiFront** após mudanças em `.env`, `next.config.ts` ou quando o Fast Refresh não refletir estado esperado.
- **Portas:** front `3000`, backend `3001`, `NEXT_PUBLIC_API_URL=http://localhost:3001/api/v1`.
- **Escopo:** mudanças foram focadas em integração auth/produtos e correções necessárias; não houve refatoração de componentes não relacionados.
