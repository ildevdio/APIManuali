# Revisão do Cache de Produtos — *Magic Number*

## Trechos Analisados
* `src/utils/cache.js`
  * linha 2: valores padrão da fábrica `createCache` (`max = 500` e `ttlMs = 15000`)
  * linhas 81–82: valores de contingência da instância `cacheProdutos` (`numeroEnv('CACHE_MAX', 500)` e `numeroEnv('CACHE_TTL_MS', 15000)`)
* `src/services/ProductService.js` (único consumidor de `cacheProdutos`, nas linhas 128, 148, 185, 201, 245, 255, 301 e 319)
* `tests/unit/cache.test.js` (cobertura existente do cache)

## *Code Smell* Avaliado e Impactos Potenciais
Avaliou-se a ocorrência de **Magic Number** (literais numéricos sem constante nomeada, cujo significado não fica explícito no código). Os literais `500` e `15000` aparecem duas vezes cada no mesmo arquivo: como padrão da fábrica e como padrão da configuração por variável de ambiente. Os impactos potenciais seriam:
* **Legibilidade:** o leitor precisaria deduzir a unidade e a intenção de um número solto.
* **Manutenibilidade:** com o mesmo valor escrito em dois pontos, alguém pode alterar um e esquecer o outro, fazendo os padrões divergirem sem aviso.
* **Extensibilidade:** se novos caches forem criados, haveria a tentação de copiar os mesmos literais.
* **Coesão e acoplamento:** sem impacto relevante, pois o smell não afeta a estrutura de classes nem as dependências entre módulos.

## Decisão: Não Refatorar
Manter `src/utils/cache.js` sem alterações. A técnica cogitada foi *Replace Magic Number with Symbolic Constant* (por exemplo, `const TTL_PADRAO_MS = 15_000`), mas ela não se justifica neste contexto.

### Por que não houve necessidade de mudança
* **O nome do parâmetro já documenta o número:** o literal nunca aparece sozinho. `ttlMs = 15000` e `max = 500` usam parâmetros com nome e unidade explícitos, o que cumpre o papel de uma constante nomeada. O principal dano de um *Magic Number* (não saber o que o valor significa) praticamente não ocorre aqui.
* **Escopo e dispersão mínimos:** os literais estão em um único arquivo de 83 linhas, com dois pares de ocorrências a poucas linhas de distância, e há um único consumidor (`ProductService`). Magic Numbers se tornam problemáticos quando se espalham por módulos distantes e exigem busca global para serem alterados, o que não é o caso.
* **Os dois pares de literais têm papéis distintos:** o padrão da linha 2 é o comportamento da *fábrica* (usado por `createCache()` sem argumentos, como nos testes). Os das linhas 81–82 são a *configuração da aplicação*, sobrescrevível por `CACHE_MAX` e `CACHE_TTL_MS`. Hoje coincidem, mas pertencem a camadas diferentes e podem divergir legitimamente. Unificá-los em uma constante criaria um acoplamento que o design atual evita.
* **Os valores já são configuráveis em tempo de execução:** o ponto real de ajuste do TTL e do tamanho é a variável de ambiente, e não o código-fonte. Isso reduz a chance de alguém precisar editar os literais, que é o cenário em que um Magic Number causa prejuízo. O comentário da linha 79 (`CACHE_TTL_MS=0 desliga o cache`) também documenta esse comportamento.
* **Custo-benefício desfavorável à alteração:** o ganho (nomear dois números) é pequeno. O arquivo implementa LRU, TTL e *single-flight* com invalidação por geração, uma lógica sensível a concorrência que sustenta todas as leituras de produtos. Refatorar não corrige nenhum defeito observável nem habilita funcionalidade nova, e o esforço de revisão rende mais em pontos de maior impacto, como os defeitos já mapeados nos testes de checkout (DEF07 e DEF08).
* **Código protegido por testes:** o cache tem 9 testes em `tests/unit/cache.test.js` (hit, single-flight, expiração por TTL, descarte LRU, invalidação durante carga e `ttlMs = 0`). Isso permite que a mudança seja feita com segurança mais tarde, caso se torne necessária, e reforça que não há urgência.

### Riscos e limitações da decisão
* **Deriva entre os dois pares de valores:** se alguém alterar só um deles, o padrão da fábrica e o da instância divergirão silenciosamente. O impacto é baixo, mas o risco existe.
* **Os testes não protegem os valores exatos:** os testes que usam `createCache()` dependem apenas de o cache estar habilitado, e não de `500` ou `15000`. Uma alteração acidental desses números não seria detectada.
* **Documentação de configuração incompleta:** `CACHE_MAX` e `CACHE_TTL_MS` não aparecem em `.env.example` nem no `README.md`. É um problema de documentação, separado do smell e fora do escopo desta intervenção.

### Quando reavaliar
A refatoração passa a ser recomendada se um segundo cache reaproveitar os mesmos valores, se os literais passarem a ser usados em outro arquivo, se a divergência entre fábrica e instância causar um incidente, ou se a equipe centralizar a configuração da aplicação em um módulo único.
