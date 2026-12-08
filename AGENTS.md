# AGENTS.md — Loja Titular (tema Shopify)

Guia para agentes de código (Codex e outros) que vão alterar este repositório.
Leia inteiro antes da primeira mudança. As regras marcadas como **OBRIGATÓRIO**
existem porque já quebraram o site em produção.

---

## 1. O que é o projeto

- **Titular**: e-commerce de camisas de futebol (clubes, seleções, retrô). Loja
  fictícia, sem venda real, mas **publicada** (plano pago, loja aberta).
- Tema Shopify **Online Store 2.0** em Liquid + CSS + JavaScript puro (sem
  build, sem npm, sem framework). Começou como o tema genérico "Base Liquid" e
  foi reescrito para a marca.
- Idioma: tudo em **português do Brasil** (textos, comentários, commits).
- Loja: `pcn2cs-gn.myshopify.com` (pode ter senha de visitante; peça ao dono).

### Documentos de referência (leia antes de decidir algo)

| Arquivo | O que tem | Peso |
| --- | --- | --- |
| `CLAUDE.md` | Regras de design obrigatórias (as mesmas da §4 abaixo) | Regra |
| `brand/README.md` | Marca, voz, fundamentos visuais, logo | Regra |
| `brand/tokens.json` → `brand/tokens.css` | **Únicos** valores visuais permitidos | Regra |
| `docs/arquitetura-informacao.md` | Escopo: páginas, sections, fluxos, dados, fases | Escopo |
| `docs/esqueleto.md` | Mapa página → arquivos, setup do admin, regras de sincronização | Mapa (pode estar desatualizado em detalhes; este AGENTS.md vale mais) |

**Escopo:** não crie página ou section que não esteja na arquitetura sem o dono
pedir. Quando o dono pede algo novo, atualize `docs/arquitetura-informacao.md`
junto (ex.: a home já foi redesenhada a pedido dele; está registrado lá).

---

## 2. Deploy: `master` = PRODUÇÃO (**OBRIGATÓRIO** entender)

- O repositório `github.com/davvidzy/titular-ecommerce`, branch **`master`**, está
  ligado pela integração GitHub da Shopify ao **tema publicado**. Todo push em
  `master` vai para o site no ar em ~15–60 s.
- A sincronização é nos dois sentidos: se o dono editar pelo editor de temas,
  a Shopify faz commits em `master`. **Sempre** rode `git fetch` e veja
  `git log HEAD..origin/master` antes de commitar; se houver commits, faça
  `git pull --rebase` antes.
- Só faça push quando o dono pedir ou quando o fluxo combinado for publicar.
  Nunca force push.
- Commits em português, mensagem explicando o porquê.

### A Shopify recusa arquivos EM SILÊNCIO

Quando a Shopify rejeita um arquivo, o push "dá certo" no Git, mas a loja
continua com a versão antiga daquele arquivo. Nenhum erro aparece no Git. Já
aconteceu e deixou o site sem estilo em produção. Causas confirmadas:

1. **Nome no `{% schema %}` (section, bloco ou preset) com mais de 25 caracteres.**
   O `shopify theme check` NÃO detecta.
2. **`layout/theme.liquid` com construções "exóticas".** Ele só voltou a
   sincronizar depois de remover `{% section '...' %}`, `| t` com argumentos e
   `<link ... crossorigin>` (atributo sem valor). Mantenha o layout simples:
   só `{% sections 'grupo' %}`, `{% render %}`, `| t` sem argumentos.
   A gaveta do carrinho fica no `sections/footer-group.json` por isso.
3. **Locale padrão inválido:** plurais em português precisam de `one`, `many` e
   `other` (regra CLDR). Os arquivos padrão de loja e de editor devem ser do
   mesmo idioma (`pt-BR.default.json` + `pt-BR.default.schema.json`).
4. Filtro em argumento de `{% render %}` (`link: x | append: y`) é erro de
   sintaxe; faça `assign` antes. (Este o theme check pega.)

---

## 3. Checklist antes e depois de publicar (**OBRIGATÓRIO**)

Antes do commit:

```bash
# 1. Lint oficial (Shopify CLI já instalado): precisa sair "valid": true
shopify theme check --output json | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const j=JSON.parse(s);console.log('valid',j.valid);j.issues.filter(i=>i.severity==='error').forEach(i=>console.log(i.filePath,i.startRow+1,i.message))})"

# 2. Nomes de schema ≤ 25 caracteres (o theme check não verifica)
node -e "const fs=require('fs');for(const f of fs.readdirSync('sections').filter(f=>f.endsWith('.liquid'))){const m=fs.readFileSync('sections/'+f,'utf8').match(/{%\s*schema\s*%}([\s\S]*?){%\s*endschema/);if(!m)continue;const j=JSON.parse(m[1]);[j.name,...(j.blocks||[]).map(b=>b.name),...(j.presets||[]).map(p=>p.name)].forEach(n=>{if(n&&!n.startsWith('t:')&&[...n].length>25)console.log('NOME >25',f,n)})}"

# 3. Sintaxe dos JS
for f in assets/*.js; do node --check "$f" || echo "ERRO $f"; done

# 4. Tokens sincronizados
node scripts/sync-tokens.mjs --check
```

Depois do push, **confira o site no ar** (não confie no Git):

- Baixe o HTML (com cookie da senha de visitante, se houver) e procure
  `Liquid error` e `Translation missing`. Confirme que algum marcador da sua
  mudança aparece.
- Cada section pode ser renderizada isolada: `https://<loja>/?section_id=<nome-do-arquivo>`
  (ex.: `?section_id=cart-drawer`). Útil para ver se a versão nova subiu.
- Assets ficam em `https://<loja>/cdn/shop/t/<n>/assets/<arquivo>?v=<qualquer>`
  (o `?v=` evita cache).
- Para ver o layout: screenshot com Chrome headless. O Chrome tem largura
  mínima de janela (~500px), então para 390px carregue a página dentro de um
  `<iframe>` de 390px.

---

## 4. Regras de design (**OBRIGATÓRIO**, vêm de `CLAUDE.md` e `brand/`)

- Só tokens de `assets/tokens.css`: `--surface`, `--surface-alt`, `--ink`,
  `--ink-muted`, `--ink-inverse`, `--ink-disabled`, `--line`, `--line-strong`,
  `--focus`, `--danger`, `--success`, `--space-1|2|4|6|12|24` (4/8/16/24/48/96px),
  `--radius-none|sm|pill`, `--font-sans`. Nada de hex/px soltos quando existe
  token. Combinações com `calc()` de tokens são aceitas.
- Tipografia **só** pelas classes no HTML: `.text-display`, `.text-h1`,
  `.text-h2`, `.text-h3`, `.text-body-lg`, `.text-body`, `.text-small`,
  `.text-label`, `.text-price`. Não escreva `font-size` no CSS.
- Fonte única Archivo. Monocromático: sem cor de destaque. `--danger`/`--success`
  só com ícone ou texto junto.
- Contraste AAA, foco visível sempre (não remova `outline`), área de toque ≥ 44px
  (`var(--tap)`).
- Cantos retos em fotos e cards (`--radius-none`); `--radius-sm` em botões/campos;
  `--radius-pill` em selos e botões redondos.
- **Sem sombras, sem gradientes.**
- Logo: use os SVGs de `assets/titular-*.svg` como estão (não recolorir, não
  recriar em CSS). O reverso (`titular-horizontal-reverso.svg`) tem fundo preto
  embutido.
- Voz: direta, com números concretos, sem "garanta já", sem "manto sagrado",
  sem caixa alta em parágrafo.
- Prioridade do dono: **UX e intuitividade**. Hierarquia clara, respiro,
  mobile first (desenhe em 390px, adapte para 1440px).

Exceções conscientes já aprovadas: brasões dos clubes na home e no menu
(círculos); ícones de pagamento coloridos (`snippets/payment-icons.liquid`).

### Tokens: fonte da verdade

`brand/tokens.json` → `brand/tokens.css` (gerado fora deste repo) → copiado para
`assets/tokens.css` por `node scripts/sync-tokens.mjs`. Nunca edite
`assets/tokens.css` à mão. Valores de layout sem token (`--page-max`,
`--drawer-max`, `--tap`, `--section-gap`, `--header-gap`, `--page-gutter`)
ficam no topo de `assets/base.css`.

---

## 5. Estrutura

```
layout/theme.liquid     moldura: <head> (CSS, window.titular, JS) + header-group + main + footer-group
config/                 settings_schema.json (opções do editor) / settings_data.json (valores)
locales/                pt-BR.default.json (loja) / pt-BR.default.schema.json (editor; conteúdo ainda em inglês)
templates/*.json        quais sections cada página tem (JSON editável no editor)
templates/customers/    contas clássicas (a loja usa as NOVAS contas Shopify: /account/login redireciona)
sections/               blocos de página (cada um com {% stylesheet %} e {% schema %})
snippets/               pedaços reutilizáveis ({% render %})
assets/                 CSS, JS, SVGs de marca
brand/, docs/, scripts/ NÃO vão para a Shopify (.shopifyignore)
```

### CSS

Ordem de carga em `theme.liquid`, cada um com `asset_url` (URL versionada):

1. `tokens.css`: marca, não editar.
2. `normalizar.css`: reset. **Atenção:** força `appearance: none !important`
   em inputs, então checkbox, radio e select precisam ser desenhados no CSS
   (exemplo: `.drawer-item__select` em `cart-drawer.liquid`).
- Hero da home: vídeo em `assets/hero.mp4` (sem áudio, ~1 MB, faststart) e capa
  `assets/hero-poster.webp`; logo branco sem fundo em
  `assets/titular-horizontal-branco.svg` (o reverso oficial tem retângulo preto).
  O degradê do hero é exceção aprovada à regra "sem gradientes".
3. `base.css`: layout e componentes compartilhados (`.page-width`, `.section`,
   `.button`, `.button--secondary|--inverse|--full|--large|--link`, `.field__input`,
   `.select__select`, `.tag`, `.badge`, `.notice`, `.media`, `.product-grid`,
   `.card-product*`, `.drawer`, `.modal`, `.accordion*`, `.chip`, `.payment-icons`,
   `.placeholder-note`).
4. `snippets/css-variables.liquid`: aliases legados (`--color-*`, `--f0..f8`) só
   para seções antigas não reescritas. Código novo não usa.

- **Nunca use `@import` entre assets.** URL sem `?v=` faz o CDN servir versão velha.
  `assets/index.css` está vazio de propósito e não é carregado.
- CSS específico de uma section vai no `{% stylesheet %}` dela. **Snippets não
  usam `{% stylesheet %}`**: CSS de snippet vai em `base.css`.
- O reset de listas usa `:where(ul[role="list"])` (especificidade zero). Não
  troque por seletor comum: já anulou o padding das listas.
- Breakpoints: `750px` (tablet), `990px` (desktop). Mobile first.
- Em SVG inline, `font-size` como atributo é sobrescrito pelo CSS; use
  `style="font-size:Npx"`.

### JavaScript (sem build, IIFE, `defer`)

| Arquivo | Carregado em | Faz |
| --- | --- | --- |
| `global.js` | todas | `<dialog>` genérico (`data-dialog-open="ID"`, `data-dialog-close`, fecha no fundo, devolve foco; `window.titular.openDialog/closeDialog`); cabeçalho fixo (`--header-height`, `.is-scrolled`); altura do hero (`--hero-offset`); vídeo do hero; busca preditiva |
| `carrinho.js` | todas | add-to-cart AJAX; gaveta (re-render pela Section Rendering API, `sections=cart-drawer`); quantidade/remover; troca de tamanho (`swapVariant`); cupom; "Comprar agora" (`data-buy-now`, vai para `/checkout`); adicionar rápido do card (`data-quick-add`: anima "+" até o carrinho, pulsa contador, aviso com "Ver carrinho") |
| `produto.js` | página de produto | variantes (preço e botões), galeria (miniaturas, setas, carrossel mobile), galeria em tela cheia (`.lightbox`), prazo por CEP |
| `colecao.js` | coleção | ordenar ao trocar, "Carregar mais" |
| `gift-card-qr.js` | vale-presente | QR code |

- `window.titular` (definido em `theme.liquid`): `routes` e `strings`
  (`addToCart`, `soldOut`, `unavailable`, `cartError`, `addedToCart`, `viewCart`).
  Para textos novos usados no JS, prefira `data-*` no HTML da section em vez de
  mexer no layout (ver §2.2).
- Aviso global: `window.mostrarAlerta(msg, 'positivo'|'negativo', ms, { label, onClick })`
  em `snippets/alerta.liquid`.
- Sem JS tudo funciona: o form vai para `/cart/add`, o carrinho para `/cart`, a
  busca para `/search`, "Carregar mais" para `?page=N`. Mantenha isso.

---

## 6. Páginas e sections

| Página | Template | Sections (ordem) |
| --- | --- | --- |
| Home | `index.json` | `image-banner` (hero 100svh, vídeo/imagem/preto) · `club-list` (círculos com brasão) · `collection-list` (cards por modelo; some sem seleção) · `featured-collection` (mais vendidos 3x3 + "Ver catálogo completo") · `tag-showcase` (vitrine por tag, ex.: `retro`) · `version-explainer` · `guarantees` |
| Cabeçalho | `header-group.json` | `announcement-bar` (1 linha; frase curta no celular) · `nav` (sempre fixo; transparente sobre o hero na home; menu mobile em gaveta com busca, links, brasões, ajuda e conta) |
| Rodapé | `footer-group.json` | `footer` · `cart-drawer` (gaveta do carrinho) |
| Produto | `product.json` | `main-product` · `related-products` (por tags em comum) · `faq` |
| Coleção | `collection.json` | `collection-banner` · `main-collection` (filtros em gaveta, chips, ordenar, carregar mais) · `collection-text` |
| Busca | `search.json` + overlay no `nav` | `main-search` · `predictive-search` (só renderizada via API) |
| Ajuda | `page.guia-tamanhos`, `page.torcedor-x-jogador`, `page.frete-prazos`, `page.trocas`, `page.rastrear-pedido`, `page.contact` | `help-nav` + `main-page` + (`version-comparison` / `shipping-table` / `steps` + `help-form` / `faq` + `contact-form`) |
| Conta | `customers/*.json` | `main-login`, `main-register`, `main-account`, `main-order`, `main-addresses`, `main-reset-password` |

Seções antigas ainda não reescritas (funcionam pelos aliases legados):
`main-cart`, `main-blog`, `main-article`, `main-404`, `main-password`,
`contact-form`, `rich-text`, `main-list-collections`. `reviews` existe, mas foi
tirada dos templates (só tinha exemplos fictícios).

Snippets sem uso, mantidos de propósito (o dono pediu para não apagar arquivos
sem perguntar): `localization-form`, `newsletter-form`, `share-button`,
`assets/fontes.css`, `assets/index.css`.

### Página de produto (`sections/main-product.liquid`)

Ordem da coluna de informações (hierarquia aprovada pelo dono; não reordene sem
pedir):

1. Nome e versão
2. Preço + Pix + parcelas
3. Tamanho + guia
4. Aviso de personalização: "peça pelo WhatsApp" (sem campos, sem link)
5. Adicionar ao carrinho (grande; fixo no rodapé no mobile) + Comprar agora + formas de pagamento
6. Prazo por CEP (bloco separado)
7. Garantias
8. Acordeões

Galeria: no mobile é um carrossel; no desktop, miniaturas centralizadas à
esquerda e setas na foto. **Sem sticky.** Clique abre a galeria em tela cheia.

---

## 7. Dados (Shopify)

- **Variantes:** a 1ª opção é o tamanho (o dono chamou de "Size"). Opções com
  **um valor só** (ex.: "Customization type: Custom name & number") ficam
  escondidas e já marcadas no produto, e fixas na gaveta. Disponibilidade por
  tamanho: guarde o índice da opção (`assign opt_index = forloop.index0`) antes
  do loop de valores. Usar `forloop.parentloop` dentro de loop aninhado já
  marcou tudo como esgotado.
- **Personalização (decisão do dono):** NÃO há personalização interativa no
  site. O dono removeu os campos Número/Nome e a caixa de seleção do produto e
  do carrinho porque não existe como cobrar o valor extra. O produto mostra só
  um aviso: "Para camisa personalizada com nome e número, peça pelo
  WhatsApp" (`titular.personalization.request_html`; "WhatsApp" é destaque
  visual `.whatsapp-mark`, sem link de propósito). O aviso aparece em todo produto (bloco
  "personalization" da main-product). Não recrie campos de personalização sem o
  dono pedir.
- **Metafields** opcionais `product.metafields.titular.*`: `clube`, `liga`,
  `temporada`, `uniforme`, `versao` (Torcedor/Jogador/Retrô), `modelagem`,
  `manga`, `personalizavel`, `prazo_dias`. O tema funciona sem eles.
- **Clubes** = coleções com imagem (a imagem é o brasão). Sem seleção no editor,
  `club-list` e o menu mobile listam automaticamente toda coleção com imagem
  e produtos (exceto `frontpage`/`all`).
- **Tags:** recomendações do produto = tags em comum; `tag-showcase` filtra por
  tag (percorre só os primeiros 50 produtos de `collections.all`).
- **Configurações do tema** (`settings_schema.json`): Comercial (`pix_discount`,
  `installments_max`, `installment_min`, `free_shipping_threshold`,
  `collection_best_sellers`), Páginas de ajuda (`page_size_guide`,
  `page_versions`, `page_shipping`, `page_exchanges`, `whatsapp_number`),
  `card_show_second_image`, `cart_show_note`, redes sociais. Cor, fonte e logo
  NÃO são configuráveis (vêm da marca).

---

## 8. Receitas

**Nova section**
1. Crie `sections/<nome>.liquid` com comentário de cabeçalho (o que faz, de onde vêm os dados).
2. Markup com classes de tokens; use `{% render 'section-header', eyebrow:, heading:, link_url:, link_label: %}` para o título padrão.
3. CSS no `{% stylesheet %}` só com tokens.
4. `{% schema %}` com `name` ≤ 25 caracteres, labels em português, `presets` se puder ser adicionada pelo editor.
5. Coloque em `templates/<x>.json` (chave + `order`).
6. Rode o checklist da §3.

**Texto novo:** adicione a chave em `locales/pt-BR.default.json` (namespace
`titular.*`), use `{{ 'titular.x' | t }}`. Interpolação: `| t: var: valor`.
**Nunca** encadeie filtro depois do `t` (`| t: price: x | money` formata a
frase, não o valor): faça `assign` antes. Plurais: `one`, `many`, `other`.

**Ícone novo:** adicione um `when` em `snippets/icon.liquid` (SVG 24px,
`currentColor`, `aria-hidden`).

**Mudar cor, espaço ou tipo:** só via token. Se faltar token, proponha ao dono
mudar `brand/tokens.json`; não invente valor.

**Mexer no layout:** mudança mínima; depois do push confirme que o HTML no ar
tem `tokens.css` e nenhum `Liquid error`.

**Dialog/gaveta nova:** `<dialog id="X" class="drawer|modal">` + botão com
`data-dialog-open="X"` + `data-dialog-close` dentro. O `global.js` cuida do resto.

---

## 9. O que NÃO fazer

- Não faça push sem passar o checklist da §3, e não deixe de conferir no ar.
- Não use `@import` em CSS, nem `{% stylesheet %}` em snippet, nem nome de schema > 25 caracteres.
- Não use `{% section %}` nem `t` com argumentos no `theme.liquid`.
- Não apague arquivos sem perguntar ao dono.
- Não adicione dependências, build, framework ou CDN de JS.
- Não coloque placeholders/conteúdo fictício visível na loja (o dono pediu para tirar). Use `request.design_mode` para avisos só no editor.
- Não recolora nem recrie o logo; não use sombra, gradiente ou cor de destaque.
- Não leia nem exponha segredos de configuração (`~/.claude.json`, `.env`, tokens).

---

## 10. Pendências conhecidas

- Logo branco sem fundo (o reverso tem retângulo preto; aparece sobre foto/vídeo no hero).
- App de avaliações reais; rastreio e trocas (hoje são formulários de contato).
- `pt-BR.default.schema.json` com conteúdo em inglês (rótulos do editor).
- Seções antigas listadas na §6 sem refino visual.
- Admin: menus `main-menu` (Lançamentos, Brasileirão…), `ajuda` e `footer`; coleções por modelo; renomear a opção "Size" para "Tamanho".
