# Simulador da Shopify para a Titular: plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Gerar a pasta `simulador/dist/` com a loja Titular funcionando sem a Shopify (catálogo, carrinho, busca, conta e checkout simulados) para publicar em `public_html` da Hostinger Business.

**Architecture:** Um motor Liquid "Shopify" (LiquidJS + filtros, tags e objetos próprios) roda em Node para pré-renderizar as páginas e no navegador para as partes que dependem de estado (carrinho, busca, filtros, conta, checkout). O estado vive em `localStorage`. O tema não é alterado: o motor lê `layout/`, `sections/`, `snippets/`, `templates/`, `config/` e `locales/` como estão.

**Tech Stack:** Node 24, `liquidjs` 10, `sharp` 0.35, `esbuild` (bundle do navegador), `node:test`, `puppeteer-core` com o Chrome instalado (e2e). JS puro em módulos ES. Sem framework.

**Spec:** `docs/superpowers/specs/2026-12-07-simulador-shopify-design.md` (aprovada em 2026-12-07)

## Global Constraints

- Tudo novo vai em `simulador/`. A pasta entra no `.shopifyignore`; `simulador/dist/` e `simulador/node_modules/` entram no `.gitignore`.
- Nenhum arquivo de `sections/`, `snippets/`, `layout/`, `assets/`, `templates/`, `config/`, `locales/` muda. Se um precisar mudar, pare e registre o motivo no PR.
- Visual novo (checkout, faixa de aviso, páginas de demonstração) segue `CLAUDE.md`: só tokens de `assets/tokens.css`, fonte Archivo, contraste AAA, foco visível, toque mínimo de 44px (`--tap`), sem sombra, sem gradiente. Textos em português do Brasil, voz direta, sem caixa alta em parágrafo.
- Faixa fixa em todas as páginas: `Loja fictícia, sem venda real. Não digite dados reais.` Meta `<meta name="robots" content="noindex">` e `robots.txt` com `Disallow: /`.
- Aviso na conta: `Modo demonstração: nenhuma conta é criada de verdade.` Número do primeiro pedido: `#TIT-1001` (sequencial a partir daí).
- Dados de cartão nunca são guardados (nem em `localStorage`, nem em log). Nenhuma chamada de rede para servidor próprio. Única chamada externa: o `@import` do Google Fonts que já existe em `tokens.css`.
- Preços em centavos inteiros. Moeda BRL, formato `R$ 1.234,56`. Catálogo: torcedor R$ 249,90 a 299,90; jogador R$ 349,90 a 399,90; retrô R$ 289,90 a 349,90. Um produto com `compare_at_price`, um personalizável, um com tamanho esgotado.
- Coleção: 24 produtos por página. Cupom de exemplo `TITULAR10` (10% sobre os itens).
- Fica fora das listas e coleções: Alemanha, França, Espanha e Portugal (sem camisa nas fotos).
- Commits em português, só se o dono autorizar commits na sessão; sem autorização, pule o passo "Commit". Trabalhe no branch `simulador` (crie a partir de `master`).
- Verificação antes de cada "pronto": `node --test simulador/testes/` verde.

## Review Focus

Entradas que a spec implica e nenhum requisito testa de forma óbvia. Cada uma tem teste na tarefa dona.

1. **`localStorage` vazio, corrompido ou bloqueado** (aba anônima): o site abre com carrinho vazio, sem exceção. Tarefa 8.
2. **Variante esgotada ou quantidade acima do estoque** no add-to-cart: resposta 422 com mensagem, como a Shopify, e o carrinho não muda. Tarefa 9.
3. **Remover a última linha do carrinho**: gaveta vazia com link "continuar comprando", contador 0, `/checkout` redireciona para o carrinho. Tarefas 9 e 12.
4. **Busca**: termo vazio, 1 letra e termo sem acento ("gremio" acha "Grêmio") nunca resultam em tela vazia (mais vendidos no "não achamos"). Tarefa 10.
5. **URL aberta direto** (`/account/orders/…` sem pedido, `/checkout` sem itens, `/collections/x?filter…` recarregada na Hostinger): redireciona ou mostra mensagem, nunca branco ou 404 do Apache. Tarefas 11, 12 e 13.

---

## Mapa de arquivos

```
simulador/
  package.json                      scripts: build, test, e2e
  engine/
    fonte.mjs                       Fonte: lê arquivos do tema (disco ou memória)
    locale.mjs                      filtro t
    filtros.mjs                     filtros Shopify
    tags.mjs                        tags schema/stylesheet/javascript/form/paginate
    secoes.mjs                      grupos, templates JSON, schema, settings
    objetos.mjs                     product, collection, cart, search, shop, routes...
    index.mjs                       createEngine
  dados/
    catalogo.json                   escrito à mão (produtos, clubes)
    gerar.mjs                       gera dados/saida/*.json
  imagens/processar.mjs             sharp: webp 320/640/1024
  paginas/                          Liquid novo (checkout, confirmação, faixa)
  runtime/                          estado, carrinho, busca, conta, checkout, roteador, css
  construir.mjs                     gera dist/
  testes/                           node:test + e2e
```

---

### Task 1: Base do pacote e leitor de arquivos do tema

**Files:**
- Create: `simulador/package.json`, `simulador/engine/fonte.mjs`, `simulador/engine/locale.mjs`, `simulador/testes/fonte.test.mjs`
- Modify: `.shopifyignore` (adicionar `simulador/`), `.gitignore` (adicionar `simulador/dist/`, `simulador/node_modules/`)

**Interfaces:**
- Produces:
  - `type Fonte = { ler(caminho: string): Promise<string>; existe(caminho: string): Promise<boolean>; listar(prefixo: string): Promise<string[]> }`
  - `fonteDisco(raizTema: string): Fonte`; `fonteMemoria(mapa: Record<string,string>): Fonte`
  - `criarT(locale: object): (chave: string, args?: object) => string` (plural `one/many/other` por `count`; chave ausente devolve `Translation missing: pt-BR.<chave>`)

- [ ] **Step 1:** `git switch -c simulador`. Criar `simulador/package.json` (`"type": "module"`, scripts `build`, `test`, `e2e`) e instalar `liquidjs sharp esbuild puppeteer-core`.
- [ ] **Step 2: Testes que falham** em `fonte.test.mjs`: `fonteDisco('..').ler('locales/pt-BR.default.json')` devolve JSON válido; `existe('sections/nao-existe.liquid')` é `false`; `listar('templates/customers/')` contém `templates/customers/login.json`; `criarT` com `{a:{b:{one:'1 item',many:'{{count}} itens',other:'{{count}} itens'}}}` devolve `'1 item'` para `count: 1` e `'5 itens'` para `count: 5` (categoria vem de `Intl.PluralRules('pt-BR')`); chave ausente devolve `Translation missing: pt-BR.x.y`.
- [ ] **Step 3:** Implementar `fonte.mjs` e `locale.mjs` (interpolação `{{ var }}` nos valores; usar `Intl.PluralRules`).
- [ ] **Step 4:** `node --test simulador/testes/fonte.test.mjs` → todos passam.
- [ ] **Step 5:** Commit `simulador: base do pacote, leitor do tema e filtro t`.

### Task 2: Motor Liquid com seções, grupos e templates JSON

**Files:**
- Create: `simulador/engine/secoes.mjs`, `simulador/engine/index.mjs`, parte de `simulador/engine/tags.mjs`, `simulador/testes/motor.test.mjs`, `simulador/testes/fixtures/` (mini-tema)

**Interfaces:**
- Consumes: `Fonte`, `criarT` (Task 1)
- Produces:
  - `createEngine(opts: { fonte: Fonte; dados: Dados; resolverTipoSetting?: (tipo: string, valor: unknown, dados: Dados) => unknown }): Promise<Engine>`
  - `Engine.renderizarPagina(req: { template: string; url: string; query?: Record<string,string>; estado?: Estado; objetos?: Record<string,unknown> }): Promise<{ html: string }>`
  - `Engine.renderizarSecao(id: string, req): Promise<string>` (equivale a `?sections=id` / `section_id=id`)
  - Tags registradas aqui: `schema`, `stylesheet`, `javascript` (consumidas, guardam o conteúdo por tipo de seção), `sections` (grupo JSON), `section`.
  - Tipos `Dados` e `Estado` ficam definidos em `engine/index.mjs` (JSDoc): `Dados = { shop, produtos, colecoes, menus, paginas, avaliacoes, politicas, cupons }`; `Estado = { carrinho: { itens: {variant_id:number, quantidade:number, propriedades:object}[], cupom: string|null, nota: string }, cliente: Cliente|null, pedidos: Pedido[] }`.

- [ ] **Step 1: Testes que falham** com mini-tema em fixtures: (a) `{{ 'a.b' | t }}` usa o locale; (b) `{% render 'snippet', x: 1 %}` carrega `snippets/snippet.liquid` com escopo isolado; (c) seção com `{% schema %}` e setting sem valor no JSON usa o `default` do schema; (d) template JSON renderiza as seções na ordem de `order`, com `section.id`, `section.settings`, `section.blocks` e `block.shopify_attributes` vazio; (e) arquivo JSON com comentário `/* … */` no topo é lido (o tema real tem); (f) `{% stylesheet %}` e `{% javascript %}` não aparecem no corpo e são devolvidos juntos (deduplicados por tipo de seção) no lugar de `content_for_header`; (g) `{%- liquid … -%}` funciona; (h) tag desconhecida lança erro com o nome da tag.
- [ ] **Step 2:** Rodar → falham.
- [ ] **Step 3:** Implementar. LiquidJS com `extname: '.liquid'`, `root` apontando para `snippets/` via `fonte`, `jsTruthy: false`, `strictVariables: false`, `outputDelimiterLeft/Right` padrão. Layout: renderizar `layout/theme.liquid` com `content_for_layout` e `content_for_header`; `{% sections 'x' %}` lê `sections/x.json`.
- [ ] **Step 4:** `node --test simulador/testes/motor.test.mjs` → passam.
- [ ] **Step 5:** Commit.

### Task 3: Filtros Shopify

**Files:**
- Create: `simulador/engine/filtros.mjs`, `simulador/testes/filtros.test.mjs`

**Interfaces:**
- Consumes: `criarT` (Task 1)
- Produces: `registrarFiltros(liquid, ctx: { t, urlAsset: (nome:string)=>string, urlImagem: (img, largura:number)=>string, moeda: { simbolo: 'R$', separadorDecimal: ',', separadorMilhar: '.' } })`. Filtros: `t`, `money`, `money_without_currency`, `money_with_currency`, `image_url`, `image_tag`, `asset_url`, `stylesheet_tag`, `script_tag`, `json`, `handleize`/`handle`, `escape` (já existe), `url_encode`, `strip_html`, `placeholder_svg_tag`, `video_tag`, `media_tag`, `external_video_tag`, `payment_type_svg_tag`, `format_address`, `default_errors`, `date` (formato `%d/%m/%Y`, locale pt-BR), `at_least`, `at_most`, `capitalize`, `divided_by` com inteiro (divisão inteira se ambos inteiros), `round`.

- [ ] **Step 1: Testes que falham:** `150000 | money` → `R$ 1.500,00`; `24990 | money_without_currency` → `249,90`; `image | image_url: width: 240` devolve URL de arquivo de 320 (menor largura gerada ≥ pedida) e `image_tag` devolve `<img src="…" srcset="… 320w, … 640w, … 1024w" width height alt loading>` com `alt` escapado; `'Camisa Santos II 2026/27' | handleize` → `camisa-santos-ii-2026-27`; `7 | divided_by: 2` → `3` e `7 | divided_by: 2.0` → `3.5`; `{{ x | json }}` escapa `</script>`; `'20260101' | date` não quebra com valor inválido (devolve o original).
- [ ] **Step 2:** Rodar → falham.
- [ ] **Step 3:** Implementar `registrarFiltros` e chamá-lo em `createEngine` (Task 2).
- [ ] **Step 4:** `node --test simulador/testes/filtros.test.mjs` → passam. Gerar relatório: `node simulador/testes/auditar-filtros.mjs` varre `sections snippets layout templates` por `| nome` e imprime filtros usados e não registrados; esperado: lista vazia.
- [ ] **Step 5:** Commit.

### Task 4: Imagens e catálogo de exemplo

**Files:**
- Create: `simulador/imagens/processar.mjs`, `simulador/dados/catalogo.json`, `simulador/dados/gerar.mjs`, `simulador/testes/dados.test.mjs`
- Fonte das fotos: `C:\Users\david\Downloads\Projetos\Titular - Ecommerce` (caminho passado por argumento ou `SIM_ASSETS`; nunca copiar originais para o repositório)

**Interfaces:**
- Consumes: spec §6 (tabela de produtos, observações de baixa resolução e a confirmação de Liverpool e do 2º Man. United)
- Produces:
  - `processarImagens(origem: string, destino: string, manifesto: {arquivo:string, nome:string}[]): Promise<Record<string,{larguras:number[], largura:number, altura:number}>>`; gera `destino/<nome>-320.webp|640|1024`; nunca amplia acima do original.
  - `dados/saida/*.json`: `produtos.json`, `colecoes.json`, `menus.json`, `paginas.json`, `avaliacoes.json`, `cupons.json`, `loja.json`, formatos exatos abaixo.
  - `Produto = { id:number, handle, titulo, tipo:'Camisa', tags:string[], metafields:{ clube, liga, temporada, uniforme, versao, modelagem, manga, personalizavel:boolean, prazo_dias:number }, imagens:{nome:string,alt:string,largura:number,altura:number}[], variantes:{ id:number, tamanho:string, preco:number, comparar_em?:number, estoque:number, sku:string }[], descricao_html:string, criado_em:string }`
  - `Colecao = { id, handle, titulo, descricao, imagem?:string, regra:{ campo:'liga'|'clube'|'versao'|'tag'|'todos', valor?:string|string[] }, ordem_padrao:'best-selling' }`
  - `Cupom = { codigo:'TITULAR10', tipo:'percentual', valor:10 }`

- [ ] **Step 1: Testes que falham** (`dados.test.mjs`, rodando `gerar.mjs` sobre `catalogo.json`): todo produto tem pelo menos 1 imagem e todas existem no manifesto; handles únicos e no padrão `camisa-{clube}-{uniforme}-{temporada}-{versao}-{modelagem}` em minúsculas sem acento (spec §5.4); há ≥ 3 ligas, as 3 versões, as 3 modelagens, exatamente 1 produto com `personalizavel: true`, ≥ 1 variante com `estoque: 0`, ≥ 1 com `comparar_em > preco`; nenhum produto de Alemanha, França, Espanha ou Portugal; as coleções por clube só existem para clubes com produto; `Retrô` contém Barcelona 98/99, Real Madrid retrô e Brasil 2002; preços dentro das faixas da Global Constraints; nenhum campo de pessoa real em `avaliacoes.json` (nomes só de exemplo, `exemplo: true`).
- [ ] **Step 2:** Rodar → falham.
- [ ] **Step 3:** Escrever `catalogo.json` seguindo a tabela da spec §6 (dois modelos do Man. United, ao montar compare as fotos e decida uniforme/temporada; Argentina edição especial; Bayern 25/26 etc.), `processar.mjs` e `gerar.mjs`. Gerar ~8 avaliações de exemplo, menus `main-menu` (5 coleções), `ajuda` (6 páginas), `footer` (Sobre e políticas), páginas de ajuda a partir dos templates `page.*.json` e da arquitetura §3.6 (tabela de tamanhos em cm, texto de trocas, frete e prazos), e `loja.json` (`name: 'Titular'`, `customer_accounts_enabled: true`, `currency: 'BRL'`).
- [ ] **Step 4:** `node simulador/imagens/processar.mjs "<origem>" simulador/dados/saida/imagens` e `node --test simulador/testes/dados.test.mjs` → passam. Abrir 1 foto de cada produto no Chrome headless para confirmar que o produto bate com o nome.
- [ ] **Step 5:** Commit (sem as imagens geradas: `dist/` e `dados/saida/imagens` no `.gitignore`).

### Task 5: Objetos Shopify (loja, produto, coleção, carrinho, busca, menus, rotas)

**Files:**
- Create: `simulador/engine/objetos.mjs`, `simulador/testes/objetos.test.mjs`
- Modify: `simulador/engine/index.mjs` (injeta os objetos no contexto global e fornece `resolverTipoSetting`)

**Interfaces:**
- Consumes: `Dados`, `Estado` (Task 2), JSONs da Task 4
- Produces (nomes exatos, formas conforme a documentação Liquid da Shopify; o que o tema usa foi levantado com `grep -rhoE "(product|collection|cart|customer|order|search|predictive_search|shop|routes|request)\.[a-z_.]+" sections snippets layout`):
  - `montarProduto(p: Produto, dados): ProdutoLiquid` com `title, handle, url, id, price, compare_at_price, available, sold_out, variants, options, options_with_values, images, media, featured_media, selected_or_first_available_variant, tags, type, metafields.titular.<chave>.value, metafields.reviews.rating(.value)/rating_count(.value)` (nota e quantidade fixas por camisa, como as "estrelas de demonstração" do tema), `description`, `url`.
  - `montarColecao(c: Colecao, dados, query: Record<string,string>): ColecaoLiquid` com `products` (já filtrados e ordenados), `products_count`, `filters` (tipos `list` e `price_range`: clube, liga, versão, uniforme, modelagem, tamanho, preço, com `values[].count/active/param_name/value`), `sort_options` (`best-selling`, `created-descending`, `price-ascending`, `price-descending`), `sort_by`, `default_sort_by`, `image`, `url`.
  - `montarCarrinho(estado: Estado, dados): CarrinhoLiquid` com `items[] { key, id, variant, product, quantity, price, line_price, properties, image, url, title }`, `item_count`, `total_price`, `original_total_price`, `total_discount`, `cart_level_discount_applications`, `currency.iso_code`, `note`.
  - `buscar(q: string, dados, opcoes:{tipos:('product'|'collection')[], limite:number}): { produtos: ProdutoLiquid[]; colecoes: ColecaoLiquid[] }` (sem acento, sem diferenciar maiúsculas; procura título, clube, liga, tags).
  - `routes`, `request`, `shop`, `linklists`, `collections`, `all_products` (para `collections.all`), `shop.metaobjects.avaliacao.values`, `settings` (de `config/settings_data.json` `current` mais os defaults do `settings_schema.json`), `customer`/`order` quando `estado.cliente` existe.
  - `resolverTipoSetting(tipo, valor, dados)`: `collection`→`ColecaoLiquid`, `link_list`→menu com `links[]`, `image_picker`→objeto com `src`, `page`→página, `url`→string, `richtext`→string, `video`→objeto, demais → valor.

- [ ] **Step 1: Testes que falham:** `montarProduto` devolve `price` do menor preço entre variantes disponíveis e `available: false` quando todas têm `estoque: 0`; `montarColecao` com `filter.p.m.titular.clube=Flamengo` só devolve produtos do Flamengo e marca `active`; `sort_by=price-ascending` ordena; `montarCarrinho` soma `line_price`, aplica `TITULAR10` (10% sobre itens) em `total_discount` e `total_price`; carrinho vazio tem `item_count 0` e `total_price 0`; `buscar('gremio')` acha o Grêmio; `buscar('')` devolve listas vazias; `routes.cart_add_url === '/cart/add'`, `routes.predictive_search_url === '/search/suggest'`, `routes.account_url === '/account'`.
- [ ] **Step 2:** Rodar → falham.
- [ ] **Step 3:** Implementar. Os nomes dos parâmetros de filtro seguem o padrão da Shopify (`filter.p.m.titular.clube`, `filter.v.option.tamanho`, `filter.v.price.gte/lte`, `filter.v.availability`).
- [ ] **Step 4:** `node --test simulador/testes/objetos.test.mjs` → passam. Renderizar um mini-template `{{ collection.products.size }}` com os dados reais e conferir.
- [ ] **Step 5:** Commit.

### Task 6: Tags `form` e `paginate` e formulários do tema

**Files:**
- Modify: `simulador/engine/tags.mjs`
- Create: `simulador/testes/tags.test.mjs`

**Interfaces:**
- Consumes: `Engine` (Task 2), objetos (Task 5)
- Produces: tags `form` (tipos usados pelo tema: `product`, `cart`, `contact`, `customer`, `customer_login`, `create_customer`, `customer_address`, `recover_customer_password`, `reset_customer_password`, `activate_customer_password`, `new_comment`, `storefront_password`, `localization`) e `paginate` (`{% paginate colecao by N %}` expõe `paginate.current_page`, `pages`, `items`, `parts`, `next`, `previous`; `?page=N` lido de `query`).
  - Contrato do `form`: gera `<form method="post" action="<rota Shopify>" accept-charset="UTF-8" data-sim-form="<tipo>">`, mais os `<input type="hidden">` que a Shopify gera (`form_type`, `utf8`), e disponibiliza `form.errors`, `form.posted_successfully?` (falso no HTML estático), `form.id`, `form.email` etc. Rotas: `product`/`cart`→`/cart/add`, `customer_login`→`/account/login`, `create_customer`→`/account`, `contact`→`/contact`.

- [ ] **Step 1: Testes que falham:** renderizar `{% form 'customer_login' %}…{% endform %}` produz `action="/account/login"` e `data-sim-form="customer_login"`; `{% form 'product', product, class: 'x' %}` mantém `class="x"` e inclui `<input type="hidden" name="id">` quando o template o inclui; `{% paginate collection.products by 24 %}` com 17 produtos gera `paginate.pages == 1` e `paginate.items == 17`; `query.page = 2` com 30 itens pagina corretamente.
- [ ] **Step 2:** Rodar → falham.
- [ ] **Step 3:** Implementar as duas tags.
- [ ] **Step 4:** `node --test simulador/testes/tags.test.mjs` → passam.
- [ ] **Step 5:** Commit.

### Task 7: Build estático, páginas "casca" e proteções

**Files:**
- Create: `simulador/construir.mjs`, `simulador/paginas/faixa-demo.liquid`, `simulador/testes/construir.test.mjs`
- Output: `simulador/dist/`

**Interfaces:**
- Consumes: Tarefas 1 a 6
- Produces:
  - `construir(opcoes: { raizTema: string; dados: string; saida: string }): Promise<{ rotas: {url:string, arquivo:string}[]; avisos: string[] }>`
  - Rotas estáticas (cada uma como `<url>/index.html`): `/`, `/collections`, `/collections/all`, `/collections/<handle>` (todas), `/products/<handle>` (todos), `/pages/<handle>` (6 de ajuda mais sobre), `/policies/*`, `/404.html`, e as **cascas** de rotas dinâmicas: `/cart`, `/search`, `/account`, `/account/login`, `/account/register`, `/account/addresses`, `/account/orders/<qualquer>` (casca única reutilizada via `.htaccess`), `/checkout`, `/checkout/confirmado`.
  - Cada página recebe: `<meta name="robots" content="noindex">`, a faixa de demonstração logo depois de `<body>`, `<script type="module" src="/assets/simulador.js">`, e `<script type="application/json" id="sim-rota">{ "template":…, "handle":… }</script>` para o runtime saber o que re-renderizar.
  - Copia `assets/` do tema, `dados/saida/imagens` e gera `robots.txt`, `.htaccess` (URLs limpas, `ErrorDocument 404`, regra que serve a casca de `/account/orders/*` e de `/collections/*` com query) e `assets/tema.json` (mapa caminho→texto de todos os `.liquid`/`.json` do tema para o navegador).
  - Falha o build (`avisos` não vazio → exit 1) se qualquer HTML contiver `Liquid error`, `Translation missing` ou `undefined`/`[object Object]` visível.

- [ ] **Step 1: Testes que falham:** `construir()` sobre os dados reais gera `dist/index.html` com `<meta name="robots" content="noindex">` e o texto da faixa; gera `dist/products/<handle>/index.html` para todos os produtos; `dist/robots.txt` contém `Disallow: /`; nenhum HTML contém `Liquid error` nem `Translation missing`; `dist/assets/tema.json` tem `sections/main-product.liquid`; `dist/index.html` tem `<link ... tokens.css>`.
- [ ] **Step 2:** Rodar → falham.
- [ ] **Step 3:** Implementar. A faixa usa `.notice` e tokens de `base.css`. O `.htaccess` não depende de módulos fora de `mod_rewrite`.
- [ ] **Step 4:** `node simulador/construir.mjs && node --test simulador/testes/construir.test.mjs` → passam. Abrir `dist/` com um servidor estático e tirar screenshot da home e de um produto em 390px e 1440px (Chrome headless, iframe de 390px como em `AGENTS.md` §3); conferir que não há erro no console.
- [ ] **Step 5:** Commit. **Marco:** o site já navega e mostra catálogo.

### Task 8: Runtime no navegador (motor empacotado, estado e roteador)

**Files:**
- Create: `simulador/runtime/estado.mjs`, `simulador/runtime/roteador.mjs`, `simulador/runtime/entrada.mjs`, `simulador/runtime/simulador.css`, `simulador/testes/estado.test.mjs`
- Modify: `simulador/construir.mjs` (esbuild empacota `entrada.mjs` em `dist/assets/simulador.js`)

**Interfaces:**
- Consumes: `createEngine`, `Fonte` (`fonteMemoria` alimentada por `assets/tema.json`), `Dados` (JSON em `dist/dados/`)
- Produces:
  - `criarArmazenamento(storage: Storage|null): { ler(): Estado; gravar(e: Estado): void; limpar(): void }`; chave `titular-sim-v1`; JSON inválido, ausente ou `storage` bloqueado devolve `estadoVazio()`.
  - `estadoVazio(): Estado` = `{ carrinho: { itens: [], cupom: null, nota: '' }, cliente: null, pedidos: [] }`.
  - `instalarRoteador(engine, armazenamento)`: intercepta `fetch` para as rotas simuladas (tabela em `roteador.mjs`), cliques em links internos que precisam de re-render (coleção com query) e submissões de `form[data-sim-form]`. Rotas desconhecidas seguem para o `fetch` original.
  - Ao carregar, se `#sim-rota` pede re-render (carrinho, busca, conta, checkout, coleção com `?filter`/`?sort_by`), renderiza o `<main>` e a gaveta com o estado atual; em toda página atualiza `[data-cart-count]`.

- [ ] **Step 1: Testes que falham** (Node, `storage` falso): `criarArmazenamento(null).ler()` devolve `estadoVazio()`; `storage.getItem` lançando exceção devolve `estadoVazio()`; JSON `'{'` devolve `estadoVazio()`; `gravar` seguido de `ler` devolve o mesmo estado; estado com versão antiga ou campos faltando é completado com os padrões.
- [ ] **Step 2:** Rodar → falham.
- [ ] **Step 3:** Implementar estado e roteador (tabela vazia de rotas, preenchida nas Tarefas 9 a 12). Empacotar com esbuild (`format: 'esm'`, `platform: 'browser'`; sem `fs` no pacote do navegador).
- [ ] **Step 4:** `node --test simulador/testes/estado.test.mjs` passa; `node simulador/construir.mjs` gera `dist/assets/simulador.js` e, ao abrir a home no Chrome headless, não há erro no console.
- [ ] **Step 5:** Commit.

### Task 9: Carrinho e gaveta

**Files:**
- Create: `simulador/runtime/carrinho.mjs`, `simulador/testes/carrinho.test.mjs`
- Modify: `simulador/runtime/roteador.mjs` (registra as rotas)

**Interfaces:**
- Consumes: `Estado`, `montarCarrinho` (Task 5), `Engine.renderizarSecao` (Task 2)
- Produces: handlers com assinatura `(corpo: unknown, estado: Estado, dados: Dados) => { status: number; json: object; estado: Estado }`:
  - `POST /cart/add.js` (`id`, `quantity`, `properties[...]`; FormData ou JSON; 422 `{status:422, message:'Todos os N de <produto> estão no seu carrinho.'}` ou `'Esgotado'` quando não há estoque)
  - `POST /cart/change.js` (`id` = chave da linha ou `line`, `quantity`; 0 remove)
  - `POST /cart/update.js` (`updates`, `note`, `discount: string`)
  - `GET /cart.js` (JSON do carrinho no formato da Shopify)
  - Todas aceitam `sections`/`sections_url` e devolvem `sections: { 'cart-drawer': html }` (re-render via `renderizarSecao('cart-drawer')` com o estado novo).
  - Chave da linha: `"<variant_id>:<hash das propriedades>"`.

- [ ] **Step 1: Testes que falham:** adicionar 2 do mesmo `id` soma 2 numa linha; propriedades diferentes criam outra linha; adicionar variante com `estoque 0` devolve 422 e não muda o estado; quantidade acima do estoque devolve 422; `change` com `quantity: 0` remove a linha e, se for a última, `item_count` é 0; `update.js` com `discount: 'TITULAR10'` aplica 10%, `discount: 'XXX'` é ignorado sem erro e `cart.js` não mostra desconto; o HTML da gaveta com carrinho vazio contém o texto de `sections.cart.empty`.
- [ ] **Step 2:** Rodar → falham.
- [ ] **Step 3:** Implementar handlers como funções puras e ligá-los ao roteador.
- [ ] **Step 4:** `node --test simulador/testes/carrinho.test.mjs` passa. No Chrome headless: abrir um produto, clicar em "Adicionar ao carrinho", ver a gaveta com o item e o contador em 1.
- [ ] **Step 5:** Commit.

### Task 10: Busca, filtros, ordenação e "Carregar mais"

**Files:**
- Create: `simulador/runtime/busca.mjs`, `simulador/testes/busca.test.mjs`
- Modify: `simulador/runtime/roteador.mjs`

**Interfaces:**
- Consumes: `buscar`, `montarColecao` (Task 5)
- Produces:
  - `GET /search/suggest?q=&section_id=predictive-search&resources[type]=&resources[limit]=` devolve o HTML da seção `predictive-search` (corpo igual ao da Shopify: documento com a seção); termo com menos de 2 letras devolve a seção em estado não executado.
  - `/search?q=` renderiza `templates/search.json` no navegador com `search.results`, `search.terms`, `search.performed`.
  - `/collections/<handle>?filter…&sort_by=` re-renderiza a coleção; `?page=N` e o "Carregar mais" do `colecao.js` (que faz `fetch(link.href)`) recebem o HTML da página N.

- [ ] **Step 1: Testes que falham:** `q: 'gremio'` acha "Grêmio" (coleção e produto); `q: ''` e `q: 'g'` não lançam erro e o HTML contém o marcador de "não executado" (sem lista vazia quebrada); `q: 'zzzz'` devolve o texto `titular.search.not_found` com os mais vendidos (`best-sellers`); coleção com `filter.p.m.titular.versao=Retrô` lista só retrôs e `sort_by=price-descending` vem em ordem decrescente de preço; `?page=2` numa coleção de 17 itens devolve a lista vazia sem erro.
- [ ] **Step 2:** Rodar → falham.
- [ ] **Step 3:** Implementar e registrar as rotas.
- [ ] **Step 4:** `node --test simulador/testes/busca.test.mjs` passa. No Chrome headless: abrir a lupa, digitar "flam", ver o Flamengo em clubes e produtos; aplicar um filtro na coleção e ver a lista mudar.
- [ ] **Step 5:** Commit.

### Task 11: Conta (modo demonstração)

**Files:**
- Create: `simulador/runtime/conta.mjs`, `simulador/testes/conta.test.mjs`
- Modify: `simulador/runtime/roteador.mjs`

**Interfaces:**
- Consumes: `Estado.cliente`, `Estado.pedidos`; templates `templates/customers/*.json`
- Produces: `Cliente = { id:number, email:string, first_name:string, last_name:string, phone?:string, addresses: Endereco[] }`; handlers para `POST /account/login` (qualquer e-mail e senha; sem senha vazia), `POST /account` (cadastro), `POST /account/logout`, `POST /account/addresses` (adicionar), `POST /account/recover` (mostra confirmação). Senha **nunca** é guardada. Aviso `Modo demonstração: nenhuma conta é criada de verdade.` aparece nas páginas de login, cadastro e conta (inserido pelo simulador acima do formulário, não editando o tema).
  - `/account` sem sessão redireciona para `/account/login`; `/account/orders/<número>` sem pedido correspondente mostra mensagem "Pedido não encontrado" com link para `/account`.

- [ ] **Step 1: Testes que falham:** login com e-mail válido cria `cliente` com `email` e nome derivado da parte antes do `@`; login com campo vazio devolve `form.errors` e não cria sessão; cadastro guarda nome e e-mail e **não** guarda a senha (varrer `JSON.stringify(estado)` por ela); logout zera `cliente` mas mantém `carrinho`; `/account` sem sessão redireciona; `/account/orders/TIT-9999` mostra "Pedido não encontrado"; `order.name === '#TIT-1001'` para o primeiro pedido criado pelo checkout (Task 12).
- [ ] **Step 2:** Rodar → falham.
- [ ] **Step 3:** Implementar e registrar as rotas.
- [ ] **Step 4:** `node --test simulador/testes/conta.test.mjs` passa. No Chrome headless: cadastro → conta → logout → login.
- [ ] **Step 5:** Commit.

### Task 12: Checkout simulado e pedido confirmado

**Files:**
- Create: `simulador/paginas/checkout.liquid`, `simulador/paginas/confirmado.liquid`, `simulador/paginas/layout-checkout.liquid`, `simulador/runtime/checkout.mjs`, `simulador/testes/checkout.test.mjs`
- Modify: `simulador/runtime/roteador.mjs`, `simulador/runtime/simulador.css`, `docs/arquitetura-informacao.md` (§2 e §3.5: registrar checkout e pedido confirmado simulados)

**Interfaces:**
- Consumes: `montarCarrinho` (Task 5), `Estado`, tabela de prazos por região do tema (`main-product`, block `shipping`; reutilizar os mesmos valores)
- Produces:
  - `type Passo = 'dados' | 'entrega' | 'pagamento'`
  - `validarPasso(passo: Passo, campos: Record<string,string>): { ok: boolean; erros: Record<string,string> }` (dados: e-mail com `@`, nome, CEP de 8 dígitos, endereço, cidade, UF; entrega: opção escolhida; pagamento: aba `pix` ou `cartao`, **sem validar números do cartão** além de não estar vazio)
  - `opcoesDeFrete(cep: string, subtotal: number): { id:string, nome:string, prazo_dias:number, preco:number }[]` (região pelo primeiro dígito do CEP; frete grátis se `settings.free_shipping_threshold > 0` e subtotal ≥ limite; senão preço fixo por região, definido no código e testado)
  - `finalizarPedido(estado: Estado, campos): { estado: Estado; pedido: Pedido }` com `Pedido = { numero:number, name:'#TIT-<n>', criado_em:string, itens, subtotal, frete, desconto, total, email, endereco, pagamento:'pix'|'cartao' }`. `pagamento` guarda só o tipo. O carrinho é esvaziado. Numeração sequencial a partir de 1001.
  - Páginas: `/checkout` (passos com resumo do pedido ao lado no desktop e recolhido no celular), `/checkout/confirmado` (resumo, prazo estimado, "como acompanhar o rastreio", convite para criar conta se não houver sessão). Layout próprio com `titular-horizontal.svg`, faixa de demonstração e o botão `Finalizar pedido (simulação)`.

- [ ] **Step 1: Testes que falham:** `validarPasso('dados', {email:'x'})` tem erro em `email`; CEP com 7 dígitos tem erro; `opcoesDeFrete('01310100', 34990)` devolve ao menos 2 opções ordenadas por preço; `finalizarPedido` esvazia `carrinho.itens`, cria `pedidos[0].name === '#TIT-1001'` e o segundo é `'#TIT-1002'`; `JSON.stringify(estado)` depois de finalizar com número de cartão `4111111111111111` e CVV `123` **não** contém `4111` nem `123`; `/checkout` com carrinho vazio redireciona para `/cart`; `/checkout/confirmado` sem pedido recente redireciona para `/`.
- [ ] **Step 2:** Rodar → falham.
- [ ] **Step 3:** Implementar. Visual só com tokens (`.field__input`, `.button`, `.notice` de `base.css`); campo de cartão com `autocomplete="off"` e `data-sim-nostore`; passos navegáveis por teclado, foco visível, `aria-live` nos erros.
- [ ] **Step 4:** `node --test simulador/testes/checkout.test.mjs` passa. No Chrome headless (390px e 1440px): produto → gaveta → "Finalizar compra" → 3 passos → "Finalizar pedido (simulação)" → pedido confirmado; screenshot dos 4 estados.
- [ ] **Step 5:** Commit.

### Task 13: Hospedagem, documentação e verificação ponta a ponta

**Files:**
- Create: `simulador/testes/e2e.mjs`, `simulador/LEIAME.md`
- Modify: `docs/esqueleto.md` (nova seção "Simulador": como construir, o que é simulado), `docs/arquitetura-informacao.md` (já tocado na Task 12; conferir)

**Interfaces:**
- Consumes: tudo acima
- Produces: `node simulador/testes/e2e.mjs` sobe um servidor estático em `dist/` que imita o `.htaccess` (404 limpo, casca de `/account/orders/*`, query em `/collections/*`), abre o Chrome com `puppeteer-core` e executa o roteiro da spec §8; sai com código 1 em qualquer falha ou erro de console.

- [ ] **Step 1: Roteiro e2e que falha** (390px e 1440px): home → clube → coleção com filtro de versão → produto → escolher tamanho → adicionar → gaveta mostra 1 item → aplicar `TITULAR10` → "Finalizar compra" → 3 passos → pedido `#TIT-1001` → "Criar conta" → conta → Meus pedidos lista `#TIT-1001`. Mais: recarregar `/collections/<clube>?filter…` (F5) mantém a lista filtrada; abrir `/account/orders/TIT-9999` mostra "Pedido não encontrado"; abrir `/checkout` com carrinho vazio vai para `/cart`; `localStorage.clear()` no meio do fluxo não gera erro de console.
- [ ] **Step 2:** Rodar → falha onde algo ainda não existir.
- [ ] **Step 3:** Corrigir o que o roteiro apontar (nas tarefas donas, não aqui). Escrever `LEIAME.md` com: `npm install`, `SIM_ASSETS=<pasta de fotos> npm run build`, `npm run e2e`, como subir `dist/` para `public_html` na Hostinger e o que fica fora do ar (nenhum servidor).
- [ ] **Step 4: Verificação final:** `node --test simulador/testes/` verde; `node simulador/testes/e2e.mjs` verde; `git diff --stat master -- sections snippets layout assets templates config locales` vazio; `node scripts/sync-tokens.mjs --check` verde; `dist/` abre sem erro de console com contraste e foco conferidos nas páginas novas (checkout, faixa) em 390px e 1440px; tamanho de `dist/` informado ao dono.
- [ ] **Step 5:** Commit. Entregar ao dono o caminho de `simulador/dist/` e o roteiro para subir.
