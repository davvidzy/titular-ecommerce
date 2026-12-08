# Simulador da Shopify para a Titular (design)

Data: 2026-12-07. Estado: aprovado pelo dono em 2026-12-07.

## 1. Intenção

A loja Shopify foi cancelada. O tema continua no repositório, mas só renderiza dentro da Shopify. O dono quer o site de volta como **case de estudo, só para visualização**, hospedado na Hostinger Business. O site mostra o que já foi construído: home, catálogo, produto, carrinho, busca, ajuda, login e checkout, este até o último passo. Nada é autorizado: nenhum pagamento, nenhuma conta real, nenhum dado enviado.

## 2. Objetivos, não-objetivos e anti-objetivos

**Objetivos**
- Renderizar o tema existente (Liquid, sections, snippets, JS) sem reescrever o design.
- Navegar por todas as páginas do mapa do site (arquitetura §2) com catálogo de exemplo feito a partir das imagens do dono.
- Carrinho em gaveta, cupom, busca preditiva, filtros e ordenação funcionando como na Shopify.
- Login, cadastro, conta, pedidos e endereços funcionando em modo demonstração.
- Checkout em 3 passos (dados, entrega, pagamento) e página de pedido confirmado.
- Publicar copiando uma pasta para `public_html`, sem servidor.

**Não-objetivos**
- Vender, cobrar ou guardar dados de pessoas.
- Editor de temas, app Judge.me, Search & Discovery real, e-mails, WhatsApp, transportadora.
- Manter a sincronização com a Shopify. O `master` deixa de ser produção.

**Anti-objetivos (seria falha mesmo se tudo funcionasse)**
- Alguém digitar dados reais de cartão ou endereço achando que a loja é verdadeira.
- Alterar o tema só para agradar o simulador, quebrando a volta para a Shopify.
- O site aparecer no Google como loja de verdade.

## 3. Restrições

- `CLAUDE.md` e `brand/` valem para tudo o que for visual novo (checkout, aviso): só tokens, Archivo, contraste AAA, foco visível, toque de 44px, sem sombra nem gradiente.
- Os arquivos do tema (`sections/`, `snippets/`, `layout/`, `assets/`, `templates/`, `config/`, `locales/`) ficam **sem alteração**. Se um arquivo precisar mudar, a mudança é registrada e justificada.
- Tudo novo vai em `simulador/`, listado no `.shopifyignore`. A saída vai em `simulador/dist/`, listada no `.gitignore`.
- Hospedagem estática: a Hostinger Business serve HTML, CSS e JS em `public_html` e aceita `.htaccess`.
- Escopo: o checkout simulado e a página de pedido confirmado não estão no mapa do site (arquitetura §2, que os deixava para a Shopify). O dono pediu, e a arquitetura é atualizada na implementação.

## 4. Abordagens consideradas

| | Como | Troca |
| --- | --- | --- |
| **A. Páginas geradas antes + simulador no navegador** | Escolhida. Node renderiza o tema em HTML estático. Um JS no navegador simula carrinho, login e checkout. | Dois lugares rodam Liquid (Node e navegador), mas com o mesmo motor e o mesmo código de adaptação. |
| B. Tudo no navegador | O Liquid roda inteiro a cada página. | Primeira carga lenta e sem HTML pronto para compartilhar. |
| C. Servidor Node | Express + Liquid, igual à Shopify. | Depende de Node na hospedagem e é frágil para uma vitrine. |

O dono escolheu A (2026-12-07).

## 5. Arquitetura

```
simulador/
  package.json            dependências só daqui (liquidjs, sharp). O tema continua sem npm.
  engine/                 motor Liquid "Shopify" (roda em Node e no navegador)
    filtros.mjs           t, money, image_url, image_tag, asset_url, stylesheet_tag, json, handleize,
                          placeholder_svg_tag, video_tag, payment_type_svg_tag, format_address, ...
    tags.mjs              render, section, sections, schema, stylesheet, javascript, form, paginate, layout
    objetos.mjs           shop, routes, request, settings, product, collection, cart, customer, search,
                          linklists, metaobjects.avaliacao, localization
  dados/
    catalogo.json         escrito à mão: produto -> imagens, atributos, tags, preço (valores de exemplo)
    gerar.mjs             produz products.json, collections.json, menus.json, avaliacoes.json, paginas.json
  imagens/                saída do sharp: webp em 320, 640 e 1024 px, nomes limpos
  construir.mjs           renderiza as páginas estáticas para dist/
  runtime/                simulador.js (carrinho, busca, filtros, conta, checkout) + css do checkout
  dist/                   o que vai para a Hostinger
```

**Motor.** LiquidJS é a base. Sobre ela entram os filtros, as tags e os objetos que o tema usa (levantados no código: `render`, `form`, `paginate`, `schema`, `stylesheet`, `liquid`, `sections`, e os filtros `t`, `escape`, `money`, `image_url` etc.). Os objetos seguem a documentação da Shopify. As traduções vêm de `locales/pt-BR.default.json`.

**Build estático.** Gera HTML para: home, `/collections`, `/collections/all`, cada coleção, cada produto, páginas de ajuda, FAQ, sobre, 404, e as páginas "casca" de rotas dinâmicas (`/cart`, `/search`, `/account/*`, `/checkout`). Usa `config/settings_data.json` e os templates JSON como estão. Imagens saem em 3 larguras e `image_url` escolhe a mais próxima.

**Runtime no navegador.** Carrega o mesmo motor, os dados e os arquivos do tema. Faz:
- `/cart.js`, `/cart/add.js`, `/cart/change.js`, `/cart/update.js` e `?sections=cart-drawer` (re-render da gaveta), com o estado em `localStorage`.
- Contador do carrinho nos cabeçalhos pré-renderizados.
- Busca preditiva (`/search/suggest`) e página de busca.
- Coleção com `?filter.*` e `?sort_by=` (re-render no navegador) e "Carregar mais".
- Cupom: códigos de exemplo definidos no simulador.

**Conta (demonstração).** Os templates `customers/*` do tema são renderizados no navegador. Qualquer e-mail e senha entram. Cadastro cria um cliente local. Pedidos feitos no checkout aparecem em Meus pedidos. Tudo em `localStorage`. Senha não é guardada. Aviso visível: "Modo demonstração: nenhuma conta é criada de verdade".

**Checkout (demonstração).** Páginas novas, com o logo e os tokens da marca:
1. Dados: e-mail, nome, endereço, CEP.
2. Entrega: opções de frete calculadas pela tabela por região que o tema já usa.
3. Pagamento: abas Pix e Cartão. O campo de cartão não guarda nem envia nada e aceita qualquer valor. Botão "Finalizar pedido (simulação)".
4. Pedido confirmado: resumo, prazo, número fictício (`#TIT-1001`) e convite para criar conta (arquitetura §3.5).

**Proteções.** Faixa fixa em todas as páginas ("Loja fictícia, sem venda real. Não digite dados reais"). `<meta name="robots" content="noindex">` e `robots.txt` com `Disallow: /`. Nenhuma chamada a servidor próprio. Só o `@import` do Google Fonts (Archivo), que já existe em `tokens.css`.

**Hospedagem.** Copiar `dist/` para `public_html`. Um `.htaccess` define URLs limpas e a 404.

## 6. Catálogo de exemplo

Fonte: `C:\Users\david\Downloads\Projetos\Titular - Ecommerce`. Nomes, preços, estoque, tamanhos, temporada e avaliações são **inventados** e marcados como exemplo. Os produtos seguem o padrão `Camisa {Clube} {Uniforme} {Temporada} {Versão} {Modelagem}`.

| Produto | Fotos (arquivos) | Observação |
| --- | --- | --- |
| Manchester United | `1-285019…`, `2-30adde…`, `8-7e6c92…` | foto, brasão e costas |
| Chelsea | `1541-…`, `2431-…`, `8161-…` | |
| Barcelona retrô 98/99 | `180_camisa_retro_barcelona…`, `…_2_…`, `…_5_…` | Retrô |
| Real Madrid retrô | `1a0120d11…`, `d4cd43c91…`, `dd24b4221…` | manga longa |
| Real Madrid I 26/27 | `camisa-real-madrid-i-26-27-branca-1/2/5` | |
| Manchester City | `2I3-9440-058_zoom1/2/3.avif` | |
| Flamengo I 25/26 Jogador | `Camisa_I_Flamengo_…_01/02/42` | fotos de 7 a 12 KB (baixa resolução) |
| Palmeiras | `PI3-75IJ-060_zoom1/2/3.avif` | |
| Liverpool | `Sem-Titulo.png`, `IMG_36541.png` | confirmado pelo dono |
| Corinthians Jogador | `camisa-nike-corinthians…9613808` e `…2925214` | |
| Brasil retrô 2002 | `camisa-retro-2002-selecao-brasileira…` (3) | |
| Brasil 2026 Jogador | 3 arquivos em `Titular/` | |
| Cruzeiro | `camisa_cruzeiro_adidas…` (3) | |
| Vasco | `camisa_vasco_da_gama…` (3) | |
| Grêmio | `gremio-e17…`, `gremio_1-1`, `gremio_3` | |
| Bayern 25/26 | `camisa-bayern-de-munique…` (3, também em `Titular/`) | |
| Argentina (edição especial) | `img_2291`, `img_2295`, `img_2299` | |
| Manchester United (2º modelo) | `Titular/1-b070d3…`, `2-70cbba…`, `8-89e461…` | confirmado pelo dono como Man. United; ao montar, comparar com o 1º modelo e decidir se é outro uniforme ou temporada |

**Coleções:** Lançamentos, Brasileirão, Internacionais, Seleções, Retrô, Mais vendidos (por tag), as por modelo (Camisa torcedor, jogador, retrô) e uma por clube ou seleção, com o brasão como imagem. As 19 logos estão em `Titular/`. Alemanha, França, Espanha e Portugal não têm camisa nas fotos.

**Aproveitamento:** `titular-compartilhamento (1).png` vira a imagem de compartilhamento (Open Graph). O `.mp4` da raiz parece ser o vídeo do hero que o tema já tem; o do tema fica.

## 7. Decisões já tomadas e minhas decisões

**Do dono**
- Opção A (páginas geradas + simulador).
- Hospedagem Hostinger Business.
- Só visualização.
- Login e checkout vão até a última etapa, sem autorizar nada.
- Brasões são as coleções, fotos das camisas são os produtos. Só as imagens existem (sem CSV).

**Minhas (o dono pode mudar)**
- O login e o checkout **terminam com sucesso de demonstração**, em vez de parar antes do último botão.
- Os 4 clubes sem camisa (Alemanha, França, Espanha, Portugal) **ficam fora** das listas, para não existir coleção vazia.
- Dados de cartão nunca são guardados.
- Preços de exemplo: torcedor R$ 249,90 a 299,90; jogador R$ 349,90 a 399,90; retrô R$ 289,90 a 349,90. Um produto com `compare_at_price`, um personalizável e um com tamanho esgotado (arquitetura §7).
- Avaliações: ~8 de exemplo no metaobjeto, com o interruptor de estrelas de demonstração do tema ligado.
- O app Judge.me é ignorado.
- A página de conta mantém as rotas clássicas (`/account/login` etc.).
- A busca indexa título, clube, liga e tags.
- Paginação das coleções: 24 por página, então tudo cabe em uma.

## 8. Verificação

- O build falha se aparecer `Liquid error`, `Translation missing` ou tag desconhecida.
- Cada rota estática é conferida para HTTP 200 e título.
- Roteiro manual em 390px e 1440px (Chrome headless): home → coleção com filtro → produto → adicionar → gaveta → cupom → checkout → pedido confirmado → conta → Meus pedidos.
- Foco por teclado e contraste nas páginas novas (checkout, faixa de aviso).
- Os assets do tema continuam idênticos aos do `master` (`git diff --stat` sem arquivos do tema).

## 9. Fica para quem constrói

- Escolha entre empacotar o motor para o navegador com esbuild ou usar o bundle pronto do LiquidJS.
- Estrutura interna do checkout (uma página com passos ou uma página por passo).
- Nomes e valores exatos dos atributos e das avaliações de exemplo.
- Dimensões do corte das imagens e a ordem da galeria de cada produto.
