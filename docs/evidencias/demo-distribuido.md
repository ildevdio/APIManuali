# Evidência — comunicação entre API principal e Serviço de Recomendações

Gerado automaticamente por `npm run demo:distribuido` em 2026-11-29T21:21:16.279Z.

- Máquina: 12 CPUs (AMD Ryzen 5 5600X 6-Core Processor), 15.9 GB RAM, win32 10.0.26200, Node v24.22.1
- API principal: processo próprio em `http://localhost:3101` (`node src/index.js`)
- Serviço de Recomendações: processo próprio em `http://localhost:3102` (`node src/distributed/recomendacao-service/server.js`)
- Todas as chamadas abaixo foram feitas **na API principal**. Ela consulta o banco e chama o serviço por HTTP/REST.

## Chamadas e respostas

### 1. Health da API principal

`GET /health` → **HTTP 200** em 2 ms

```json
{
  "status": "ok",
  "timestamp": "2026-11-29T21:21:13.733Z"
}
```

### 2. API principal → Serviço: health remoto

`GET /api/recomendacoes/distribuido/health` → **HTTP 200** em 40.5 ms

```json
{
  "origem": "api-principal",
  "destino": "http://localhost:3102",
  "comunicacao": "HTTP/REST (JSON)",
  "latenciaMs": 39.08,
  "servico": {
    "status": "ok",
    "servico": "recomendacao-service",
    "pid": 15956,
    "limiarParalelo": 100,
    "timestamp": "2026-11-29T21:21:13.769Z",
    "requestId": "1a7dfddd-fc97-46d3-80b2-9fcf2854e040"
  }
}
```

### 3. Relatório com produtos REAIS do banco (API lê no Prisma e envia ao serviço)

`POST /api/recomendacoes/distribuido/relatorio/paralelo` corpo `{"forcarParalelo":true}` → **HTTP 200** em 260.2 ms

```json
{
  "origem": "api-principal",
  "destino": "http://localhost:3102",
  "comunicacao": "HTTP/REST (JSON)",
  "fonteSolicitada": "banco",
  "modo": "paralelo",
  "fonteDados": "api-principal",
  "duracaoMs": 182.91,
  "limiar": 100,
  "totalProdutos": 328,
  "limitePorProduto": 4,
  "workers": 12,
  "modoExecutado": "paralelo",
  "totalItens": 328,
  "amostra": [
    {
      "produto": "Produto produto_1795987102984_4",
      "recomendacoes": [
        {
          "id": "022f4a87-197b-40d0-9694-f5fa1f243cea",
          "nome": "Produto produto_1795987255882_3",
          "score": 0.835
        },
        {
          "id": "06487cb6-067f-4c10-95db-0c95445855b2",
          "nome": "Produto produto_1795719412494_2",
          "score": 0.835
        },
        {
          "id": "0a9b4b9d-5f38-48e5-b678-2cbaa08228c0",
          "nome": "Produto produto_1795719413335_16",
          "score": 0.835
        }
      ]
    },
    {
      "produto": "Produto produto_1795987255882_3",
      "recomendacoes": [
        {
          "id": "01c0866a-d295-446f-bf4e-287d9c09e694",
          "nome": "Produto produto_1795987102984_4",
          "score": 0.835
        },
        {
          "id": "06487cb6-067f-4c10-95db-0c95445855b2",
          "nome": "Produto produto_1795719412494_2",
          "score": 0.835
        },
        {
          "id": "0a9b4b9d-5f38-48e5-b678-2cbaa08228c0",
          "nome": "Produto produto_1795719413335_16",
          "score": 0.835
        }
      ]
    }
  ],
  "requestId": "eae6f47a-b537-46b1-9e77-317f57c4bfcf"
}
```

### 4. Catálogo pequeno (23 produtos ativos): modo adaptativo escolhe sequencial

`POST /api/recomendacoes/distribuido/relatorio/paralelo` corpo `{"fonte":"catalogo"}` → **HTTP 200** em 15.2 ms

```json
{
  "origem": "api-principal",
  "destino": "http://localhost:3102",
  "comunicacao": "HTTP/REST (JSON)",
  "fonteSolicitada": "catalogo",
  "modo": "paralelo",
  "fonteDados": "catalogo-servico",
  "duracaoMs": 9.86,
  "limiar": 100,
  "totalProdutos": 23,
  "limitePorProduto": 4,
  "workers": 1,
  "modoExecutado": "sequencial (abaixo do limiar)",
  "totalItens": 23,
  "amostra": [
    {
      "produto": "Boneco de barro Vitalino - Vaqueiro",
      "recomendacoes": [
        {
          "id": "ART-003",
          "nome": "Moringa de barro artesanal",
          "score": 0.626902
        },
        {
          "id": "ART-004",
          "nome": "Santo de barro de Tracunhaém",
          "score": 0.623636
        },
        {
          "id": "ART-002",
          "nome": "Boneco de barro - Banda de pífanos",
          "score": 0.587727
        }
      ]
    },
    {
      "produto": "Boneco de barro - Banda de pífanos",
      "recomendacoes": [
        {
          "id": "ART-001",
          "nome": "Boneco de barro Vitalino - Vaqueiro",
          "score": 0.607727
        },
        {
          "id": "ART-004",
          "nome": "Santo de barro de Tracunhaém",
          "score": 0.605833
        },
        {
          "id": "ART-003",
          "nome": "Moringa de barro artesanal",
          "score": 0.573958
        }
      ]
    }
  ],
  "requestId": "669eaf97-8e20-47d8-b837-b82ad75ffc33"
}
```

### 5. Catálogo grande (460 produtos ativos) — sequencial

`POST /api/recomendacoes/distribuido/relatorio/sequencial` corpo `{"fonte":"catalogo","fatorExpansao":20}` → **HTTP 200** em 1663 ms

```json
{
  "origem": "api-principal",
  "destino": "http://localhost:3102",
  "comunicacao": "HTTP/REST (JSON)",
  "fonteSolicitada": "catalogo",
  "modo": "sequencial",
  "fonteDados": "catalogo-servico",
  "duracaoMs": 1658.65,
  "totalProdutos": 460,
  "limitePorProduto": 4,
  "workers": 1,
  "modoExecutado": "sequencial",
  "totalItens": 460,
  "amostra": [
    {
      "produto": "Boneco de barro Vitalino - Vaqueiro (lote 1)",
      "recomendacoes": [
        {
          "id": "ART-001-r10",
          "nome": "Boneco de barro Vitalino - Vaqueiro (lote 10)",
          "score": 0.985
        },
        {
          "id": "ART-001-r11",
          "nome": "Boneco de barro Vitalino - Vaqueiro (lote 11)",
          "score": 0.985
        },
        {
          "id": "ART-001-r12",
          "nome": "Boneco de barro Vitalino - Vaqueiro (lote 12)",
          "score": 0.985
        }
      ]
    },
    {
      "produto": "Boneco de barro - Banda de pífanos (lote 1)",
      "recomendacoes": [
        {
          "id": "ART-002-r10",
          "nome": "Boneco de barro - Banda de pífanos (lote 10)",
          "score": 0.965
        },
        {
          "id": "ART-002-r11",
          "nome": "Boneco de barro - Banda de pífanos (lote 11)",
          "score": 0.965
        },
        {
          "id": "ART-002-r12",
          "nome": "Boneco de barro - Banda de pífanos (lote 12)",
          "score": 0.965
        }
      ]
    }
  ],
  "requestId": "0b8e17a5-d8fb-4278-a5c9-030bd86708bc"
}
```

### 6. Catálogo grande (460 produtos ativos) — paralelo (worker_threads)

`POST /api/recomendacoes/distribuido/relatorio/paralelo` corpo `{"fonte":"catalogo","fatorExpansao":20,"workers":4}` → **HTTP 200** em 528.1 ms

```json
{
  "origem": "api-principal",
  "destino": "http://localhost:3102",
  "comunicacao": "HTTP/REST (JSON)",
  "fonteSolicitada": "catalogo",
  "modo": "paralelo",
  "fonteDados": "catalogo-servico",
  "duracaoMs": 523.79,
  "limiar": 100,
  "totalProdutos": 460,
  "limitePorProduto": 4,
  "workers": 4,
  "modoExecutado": "paralelo",
  "totalItens": 460,
  "amostra": [
    {
      "produto": "Boneco de barro Vitalino - Vaqueiro (lote 1)",
      "recomendacoes": [
        {
          "id": "ART-001-r10",
          "nome": "Boneco de barro Vitalino - Vaqueiro (lote 10)",
          "score": 0.985
        },
        {
          "id": "ART-001-r11",
          "nome": "Boneco de barro Vitalino - Vaqueiro (lote 11)",
          "score": 0.985
        },
        {
          "id": "ART-001-r12",
          "nome": "Boneco de barro Vitalino - Vaqueiro (lote 12)",
          "score": 0.985
        }
      ]
    },
    {
      "produto": "Boneco de barro - Banda de pífanos (lote 1)",
      "recomendacoes": [
        {
          "id": "ART-002-r10",
          "nome": "Boneco de barro - Banda de pífanos (lote 10)",
          "score": 0.965
        },
        {
          "id": "ART-002-r11",
          "nome": "Boneco de barro - Banda de pífanos (lote 11)",
          "score": 0.965
        },
        {
          "id": "ART-002-r12",
          "nome": "Boneco de barro - Banda de pífanos (lote 12)",
          "score": 0.965
        }
      ]
    }
  ],
  "requestId": "4c922be2-fc27-4d75-8996-20be1cb248fa"
}
```

### 7. Serviço fora do ar: API principal responde 503 controlado

`GET /api/recomendacoes/distribuido/health` → **HTTP 503** em 3.4 ms

```json
{
  "erro": "Serviço de recomendações indisponível (http://localhost:3102/health). As demais funcionalidades da API seguem operando."
}
```

### 8. Serviço fora do ar: catálogo/checkout da API principal seguem funcionando

`GET /api/products` → **HTTP 200** em 11.1 ms

```json
{
  "tipo": "array",
  "total": 341
}
```

## Log do Serviço de Recomendações (recebimento real das chamadas)

Cada linha `request` com `"origem":"api-principal"` foi enviada pelo cliente HTTP da API principal. O `requestId` é o mesmo devolvido na resposta acima.

```text
{"ts":"2026-11-29T21:21:13.374Z","servico":"recomendacao-service","pid":15956,"msg":"listen","porta":3102,"url":"http://localhost:3102"}
{"ts":"2026-11-29T21:21:13.471Z","servico":"recomendacao-service","pid":15956,"msg":"request","method":"GET","path":"/health","status":200,"origem":"externo","duracaoMs":2.82}
{"ts":"2026-11-29T21:21:13.770Z","servico":"recomendacao-service","pid":15956,"msg":"request","method":"GET","path":"/health","status":200,"origem":"api-principal","requestId":"1a7dfddd-fc97-46d3-80b2-9fcf2854e040","duracaoMs":0.48}
{"ts":"2026-11-29T21:21:14.034Z","servico":"recomendacao-service","pid":15956,"msg":"relatorio.paralelo","produtos":328,"fonteDados":"api-principal","workers":12,"modoExecutado":"paralelo","duracaoMs":182.91}
{"ts":"2026-11-29T21:21:14.034Z","servico":"recomendacao-service","pid":15956,"msg":"request","method":"POST","path":"/relatorio/paralelo","status":200,"origem":"api-principal","requestId":"eae6f47a-b537-46b1-9e77-317f57c4bfcf","duracaoMs":183.68}
{"ts":"2026-11-29T21:21:14.050Z","servico":"recomendacao-service","pid":15956,"msg":"relatorio.paralelo","produtos":23,"fonteDados":"catalogo-servico","workers":1,"modoExecutado":"sequencial (abaixo do limiar)","duracaoMs":9.86}
{"ts":"2026-11-29T21:21:14.050Z","servico":"recomendacao-service","pid":15956,"msg":"request","method":"POST","path":"/relatorio/paralelo","status":200,"origem":"api-principal","requestId":"669eaf97-8e20-47d8-b837-b82ad75ffc33","duracaoMs":10.44}
{"ts":"2026-11-29T21:21:15.713Z","servico":"recomendacao-service","pid":15956,"msg":"relatorio.sequencial","produtos":460,"fonteDados":"catalogo-servico","duracaoMs":1658.65}
{"ts":"2026-11-29T21:21:15.714Z","servico":"recomendacao-service","pid":15956,"msg":"request","method":"POST","path":"/relatorio/sequencial","status":200,"origem":"api-principal","requestId":"0b8e17a5-d8fb-4278-a5c9-030bd86708bc","duracaoMs":1659.23}
{"ts":"2026-11-29T21:21:16.241Z","servico":"recomendacao-service","pid":15956,"msg":"relatorio.paralelo","produtos":460,"fonteDados":"catalogo-servico","workers":4,"modoExecutado":"paralelo","duracaoMs":523.79}
{"ts":"2026-11-29T21:21:16.242Z","servico":"recomendacao-service","pid":15956,"msg":"request","method":"POST","path":"/relatorio/paralelo","status":200,"origem":"api-principal","requestId":"4c922be2-fc27-4d75-8996-20be1cb248fa","duracaoMs":524.73}
```

## Log da API principal

```text
🚀 Servidor rodando na porta 3101
📚 Documentação Swagger: http://localhost:3101/api-docs
🔍 Health check: http://localhost:3101/health
{"ts":"2026-11-29T21:21:13.775Z","servico":"api-principal","pid":18228,"msg":"chamada.recomendacao-service","method":"GET","url":"http://localhost:3102/health","requestId":"1a7dfddd-fc97-46d3-80b2-9fcf2854e040","status":200,"duracaoMs":38.55}
{"ts":"2026-11-29T21:21:14.035Z","servico":"api-principal","pid":18228,"msg":"chamada.recomendacao-service","method":"POST","url":"http://localhost:3102/relatorio/paralelo","requestId":"eae6f47a-b537-46b1-9e77-317f57c4bfcf","status":200,"duracaoMs":195.75}
{"ts":"2026-11-29T21:21:14.051Z","servico":"api-principal","pid":18228,"msg":"chamada.recomendacao-service","method":"POST","url":"http://localhost:3102/relatorio/paralelo","requestId":"669eaf97-8e20-47d8-b837-b82ad75ffc33","status":200,"duracaoMs":12.88}
{"ts":"2026-11-29T21:21:15.714Z","servico":"api-principal","pid":18228,"msg":"chamada.recomendacao-service","method":"POST","url":"http://localhost:3102/relatorio/sequencial","requestId":"0b8e17a5-d8fb-4278-a5c9-030bd86708bc","status":200,"duracaoMs":1660.83}
{"ts":"2026-11-29T21:21:16.243Z","servico":"api-principal","pid":18228,"msg":"chamada.recomendacao-service","method":"POST","url":"http://localhost:3102/relatorio/paralelo","requestId":"4c922be2-fc27-4d75-8996-20be1cb248fa","status":200,"duracaoMs":526.36}
{"ts":"2026-11-29T21:21:16.258Z","servico":"api-principal","pid":18228,"msg":"chamada.recomendacao-service","method":"GET","url":"http://localhost:3102/health","requestId":"37c96096-256f-47a4-87b0-2eeac32ee379","erro":"ECONNREFUSED"}
```
