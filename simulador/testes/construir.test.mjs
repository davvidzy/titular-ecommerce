import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, mkdtempSync, readdirSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { construir } from '../construir.mjs';

const aqui = path.dirname(fileURLToPath(import.meta.url));
const raizTema = path.resolve(aqui, '../..');
const dadosDir = path.join(aqui, '../dados/saida');
const pronto = existsSync(path.join(dadosDir, 'produtos.json'));
let saida; let resultado; let produtos;

before(async () => {
  if (!pronto) return;
  saida = mkdtempSync(path.join(tmpdir(), 'titular-dist-'));
  produtos = JSON.parse(readFileSync(path.join(dadosDir, 'produtos.json'), 'utf8'));
  resultado = await construir({ raizTema, dados: dadosDir, saida });
});

const ler = (rel) => readFileSync(path.join(saida, rel), 'utf8');
const t = (nome, fn) => test(nome, (c) => (pronto ? fn() : c.skip('rode: node dados/gerar.mjs')));

function htmls(dir) {
  const out = [];
  for (const n of readdirSync(dir)) {
    const p = path.join(dir, n);
    if (statSync(p).isDirectory()) out.push(...htmls(p));
    else if (n.endsWith('.html')) out.push(p);
  }
  return out;
}

t('home tem noindex e tokens.css, sem a faixa de loja fictícia', () => {
  const h = ler('index.html');
  assert.match(h, /<meta name="robots" content="noindex">/);
  assert.doesNotMatch(h, /data-sim-faixa/);
  assert.match(h, /<link href="\/assets\/tokens\.css"/);
  assert.match(h, /<script type="module" src="\/assets\/simulador\.js"><\/script>/);
  assert.match(h, /id="sim-rota"/);
});

t('gera uma página para cada produto e cada coleção', () => {
  for (const p of produtos) assert.ok(existsSync(path.join(saida, 'products', p.handle, 'index.html')), p.handle);
  for (const h of ['flamengo', 'retro', 'lancamentos', 'all']) assert.ok(existsSync(path.join(saida, 'collections', h, 'index.html')), h);
  assert.ok(existsSync(path.join(saida, 'collections', 'all', 'retro', 'index.html')));
  assert.ok(existsSync(path.join(saida, 'pages', 'guia-de-tamanhos', 'index.html')));
  assert.ok(existsSync(path.join(saida, 'policies', 'privacy-policy', 'index.html')));
  assert.ok(existsSync(path.join(saida, '404.html')));
});

t('gera as cascas das rotas dinâmicas', () => {
  for (const r of ['cart', 'search', 'account', 'account/login', 'account/register', 'account/logout', 'discount/_', 'account/addresses', 'account/orders/_']) {
    assert.ok(existsSync(path.join(saida, r, 'index.html')), r);
  }
});

t('vercel.json repete as regras do .htaccess (pedido, desconto e coleção com tag desconhecida)', () => {
  const v = JSON.parse(ler('vercel.json'));
  const destino = (origem) => v.rewrites.find((r) => r.source === origem)?.destination;
  assert.equal(destino('/account/orders/:numero'), '/account/orders/_/index.html');
  assert.equal(destino('/discount/:codigo'), '/discount/_/index.html');
  assert.equal(destino('/collections/:handle/:tag'), '/collections/:handle/index.html');
});

t('robots.txt bloqueia tudo e .htaccess existe', () => {
  assert.match(ler('robots.txt'), /Disallow: \//);
  assert.match(ler('.htaccess'), /RewriteEngine On/);
});

t('nenhum HTML tem Liquid error, Translation missing ou valores quebrados visíveis', () => {
  for (const f of htmls(saida)) {
    const h = readFileSync(f, 'utf8');
    assert.doesNotMatch(h, /Liquid error|Translation missing|\[object Object\]/, f);
  }
  assert.deepEqual(resultado.avisos, []);
});

t('assets do tema, imagens e tema.json para o navegador', () => {
  assert.ok(existsSync(path.join(saida, 'assets', 'base.css')));
  assert.ok(existsSync(path.join(saida, 'imagens', `${produtos[0].imagens[0].nome}-320.webp`)));
  const tema = JSON.parse(ler('assets/tema.json'));
  assert.ok(tema['sections/main-product.liquid']);
  assert.ok(tema['templates/index.json']);
  assert.ok(existsSync(path.join(saida, 'dados', 'dados.json')));
});

t('home mostra clubes, modelos e mais vendidos com produtos reais', () => {
  const h = ler('index.html');
  assert.match(h, /class="clubs__item"/);
  assert.match(h, /models__card/);
  assert.match(h, /card-product/);
  assert.match(h, new RegExp(produtos.find((p) => p.tags.includes('mais-vendido')).handle));
});

t('produto mostra título, preço em reais, tamanhos e botão de adicionar', () => {
  const p = produtos[0];
  const h = ler(`products/${p.handle}/index.html`);
  assert.match(h, new RegExp(p.titulo.replace('/', '\\/')));
  assert.match(h, /R\$ \d+,\d{2}/);
  assert.match(h, new RegExp(`value="${p.variantes[0].id}"`));
  assert.match(h, /\/cart\/add/);
});

t('coleção do Flamengo lista só produtos do Flamengo', () => {
  const h = ler('collections/flamengo/index.html');
  assert.match(h, /camisa-flamengo-i-2025-26-jogador-masculina/);
  assert.doesNotMatch(h, /\/products\/camisa-palmeiras/);
});

t('o <head> carrega o atalho que segura pedidos da loja até o simulador ligar', () => {
  for (const rel of ['index.html', 'cart/index.html']) {
    const html = ler(rel);
    const i = html.indexOf('__simPronto');
    assert.ok(i > 0 && i < html.indexOf('</head>'), `${rel}: atalho fora do head`);
    assert.ok(i < html.indexOf('<link'), `${rel}: atalho depois de outros recursos`);
  }
});
