# Simulador da loja Titular

Substitui a Shopify (assinatura cancelada) para o case de estudo. Gera um site estático a partir do tema da pasta acima e roda carrinho, busca, conta e checkout no navegador, com `localStorage`. Nada executa no servidor. Loja fictícia, sem venda real: nenhum pagamento, e-mail ou cadastro de verdade acontece.

O tema (`sections/`, `snippets/`, `layout/`, `assets/`, `templates/`, `config/`, `locales/`) não é alterado. Tudo do simulador fica em `simulador/`.

## Como gerar o site

Pré-requisito: Node 20 ou mais novo.

```
cd simulador
npm install
npm run gerar     # lê as imagens, monta o catálogo em dados/saida/ (uma vez)
npm run build     # escreve o site em dist/
```

- `npm run gerar` usa as imagens de `C:/Users/david/Downloads/Projetos/Titular - Ecommerce` (o `origem_padrao` de `dados/catalogo.json`). Em outra pasta: `SIM_ASSETS=<pasta> npm run gerar`. Se `dados/saida/imagens.json` já existe, as imagens não são reprocessadas; use `node dados/gerar.mjs --refazer` para forçar.
- `dados/saida/` e `dist/` não vão para o git. Para mudar nomes, preços, estoque, cupons ou textos, edite `dados/catalogo.json` e `dados/conteudo.json` e rode os dois comandos de novo.
- Depois de mudar o tema, rode só `npm run build`.

## Como testar

```
npm test          # testes de unidade (motor Liquid, carrinho, busca, conta, checkout, build)
npm run e2e       # roteiro no Chrome a 390px e 1440px; precisa de dist/ e do Chrome instalado
```

O e2e percorre home → clube → filtro de versão → produto → tamanho → carrinho → cupom `TITULAR10` → checkout em 3 passos → pedido `#TIT-1001` → criar conta → Meus pedidos. Sai com código 1 se um passo falhar ou se aparecer erro no console. Outro caminho para o Chrome: `CHROME_PATH=...`.

Para olhar o site localmente: `node testes/servidor.mjs` e abra o endereço impresso. Esse servidor imita as regras do `.htaccess`.

## Como publicar na Hostinger (Business)

1. Rode `npm run build`.
2. No hPanel, abra o Gerenciador de Arquivos, entre em `public_html` e apague o conteúdo antigo.
3. Envie **todo o conteúdo** de `simulador/dist/` (cerca de 22 MB), incluindo o arquivo oculto `.htaccess`. Sem ele, as páginas de pedido (`/account/orders/<número>`), os links de desconto (`/discount/<código>`) e as coleções filtradas dão 404. Se o gerenciador não mostrar arquivos ocultos, ative "mostrar arquivos ocultos" ou envie um `.zip` e extraia no servidor.
4. Abra o domínio e passe pelo fluxo de compra para conferir.

Não precisa de PHP, banco de dados nem Node na hospedagem. Se o site ficar em subpasta (`dominio.com/titular/`), os links absolutos (`/collections/...`) quebram: use um domínio ou subdomínio próprio.

## Como publicar na Vercel

O `build` também escreve `dist/vercel.json` com as mesmas regras do `.htaccess` (pedido, desconto, coleção com tag desconhecida).

```
npm run build
cd dist
npx vercel --prod
```

Publique a pasta `dist/` já pronta. Não conecte o repositório do git para a Vercel fazer o build: `dados/saida/` (catálogo e imagens) não vai para o git e o build falharia lá. Na primeira vez, o `vercel` pergunta login e nome do projeto; responda "Other" como framework e deixe o diretório de saída como `.`.

## O que é simulado

| Shopify | Simulador |
|---|---|
| Páginas de loja, coleções, produtos, busca | HTML pré-gerado pelo motor Liquid; filtros, ordenação e busca recalculados no navegador |
| `/cart.js`, `/cart/add.js`, `/cart/change.js`, `/cart/update.js` | Respostas geradas no navegador a partir do estado local |
| Cupom | `TITULAR10` (10%), pela gaveta ou por `/discount/TITULAR10?redirect=/` |
| Conta de cliente, endereços, pedidos | Cadastro e login locais; senha nunca é guardada; pedidos ficam no navegador |
| Checkout | `/checkout` em 3 passos (dados, entrega, pagamento) e `/checkout/confirmado`; frete e prazo por região do CEP; pedidos numerados a partir de `#TIT-1001` |
| Pagamento | Nada é cobrado. Pix e cartão só mudam o texto do pedido. Dados de cartão não são guardados |
| Formulários de contato, avaliação e newsletter | Aceitos no navegador, sem envio |

Proteções: `noindex` (meta e cabeçalho `X-Robots-Tag` na Vercel) e `robots.txt` com `Disallow: /`. Não há faixa nem aviso de demonstração nas páginas.

## Limites

- O estado vive no `localStorage` do navegador: trocar de navegador ou limpar os dados zera carrinho, conta e pedidos.
- Nenhum e-mail é enviado. O código de rastreio e a página "Rastrear pedido" são só texto.
- O catálogo tem só imagens. Preços, tamanhos, estoque e descrições vêm de `dados/catalogo.json` e são inventados para o estudo.
