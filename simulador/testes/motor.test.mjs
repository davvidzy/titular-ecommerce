import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fonteMemoria } from '../engine/fonte.mjs';
import { createEngine } from '../engine/index.mjs';

const dados = { shop: {}, produtos: [], colecoes: [], menus: {}, paginas: [], avaliacoes: [], politicas: [], cupons: [] };

const tema = {
  'locales/pt-BR.default.json': '/* gerado */\n{"a":{"b":"Olá"}}',
  'config/settings_schema.json': '[{"name":"x","settings":[{"type":"text","id":"cor","default":"preto"}]}]',
  'config/settings_data.json': '/* c */ {"current":{}}',
  'layout/theme.liquid':
    '<html><head>{{ content_for_header }}</head><body>{% sections \'topo\' %}<main>{{ content_for_layout }}</main></body></html>',
  'sections/topo.json': '/* g */ {"type":"header","sections":{"nav":{"type":"nav","settings":{}}},"order":["nav"]}',
  'sections/nav.liquid':
    '<nav>{{ \'a.b\' | t }}|{{ section.id }}</nav>{% stylesheet %}.nav{margin:0}{% endstylesheet %}{% javascript %}console.log(1){% endjavascript %}' +
    '{% schema %}{"name":"Nav","class":"section-header","settings":[]}{% endschema %}',
  'sections/hero.liquid':
    '<h1>{{ section.settings.titulo }}</h1><i>{{ section.settings.sub }}</i>' +
    '{% for b in section.blocks %}<b data-t="{{ b.type }}">{{ b.settings.txt }}{{ b.shopify_attributes }}</b>{% endfor %}' +
    '{% render \'ic\', n: 5 %}{{ n }}' +
    '{% stylesheet %}.hero{margin:0}{% endstylesheet %}' +
    '{% schema %}{"name":"Hero","settings":[{"type":"text","id":"titulo","default":"Padrão"},{"type":"text","id":"sub"}],"blocks":[{"type":"item","settings":[{"type":"text","id":"txt","default":"bloco"}]}]}{% endschema %}',
  'snippets/ic.liquid': '<svg data-n="{{ n }}" data-outer="{{ visivel }}"></svg>',
  'templates/index.json':
    '/* t */ {"sections":{"hero":{"type":"hero","settings":{"titulo":"Oi"},"blocks":{"b1":{"type":"item","settings":{}},"b2":{"type":"item","settings":{"txt":"dois"}}},"block_order":["b1","b2"]},"h2":{"type":"hero","settings":{}}},"order":["hero","h2"]}',
  'templates/page.especial.json': '{"sections":{"x":{"type":"hero","settings":{}}},"order":["x"]}',
  'templates/cart.liquid': '{%- liquid\n  # comentário dentro de liquid\n  assign a = 1\n  echo a\n-%}',
  'templates/bad.liquid': '{% tagquenaoexiste %}'
};

async function motor() {
  return createEngine({ fonte: fonteMemoria(tema), dados, globais: () => ({ visivel: 'sim' }) });
}

test('t usa o locale', async () => {
  const e = await motor();
  const { html } = await e.renderizarPagina({ template: 'index', url: '/' });
  assert.match(html, /<nav>Olá\|nav<\/nav>/);
});

test('render de snippet tem escopo isolado mas vê globais', async () => {
  const e = await motor();
  const { html } = await e.renderizarPagina({ template: 'index', url: '/' });
  assert.match(html, /<svg data-n="5" data-outer="sim"><\/svg>/);
  assert.doesNotMatch(html, /<\/svg>5/);
});

test('setting sem valor usa default do schema e sem default fica vazio', async () => {
  const e = await motor();
  const { html } = await e.renderizarPagina({ template: 'index', url: '/' });
  assert.match(html, /<h1>Oi<\/h1><i><\/i>/);
  assert.match(html, /<h1>Padrão<\/h1>/);
});

test('seções renderizam na ordem de order, com blocks e shopify_attributes', async () => {
  const e = await motor();
  const { html } = await e.renderizarPagina({ template: 'index', url: '/' });
  const i1 = html.indexOf('id="shopify-section-hero"');
  const i2 = html.indexOf('id="shopify-section-h2"');
  assert.ok(i1 > 0 && i2 > i1);
  assert.match(html, /<b data-t="item">bloco<\/b><b data-t="item">dois<\/b>/);
});

test('comentário no topo do JSON é aceito', async () => {
  const e = await motor();
  const { html } = await e.renderizarPagina({ template: 'page.especial', url: '/pages/x' });
  assert.match(html, /<h1>Padrão<\/h1>/);
});

test('stylesheet e javascript vão para o head, deduplicados, e não ficam no corpo', async () => {
  const e = await motor();
  const { html } = await e.renderizarPagina({ template: 'index', url: '/' });
  const head = html.slice(0, html.indexOf('</head>'));
  assert.equal(head.split('.hero{margin:0}').length - 1, 1);
  assert.match(head, /\.nav\{margin:0\}/);
  assert.match(head, /console\.log\(1\)/);
  const corpo = html.slice(html.indexOf('<body>'));
  assert.doesNotMatch(corpo, /margin:0|console\.log/);
});

test('tag liquid com comentário # funciona', async () => {
  const e = await motor();
  const { html } = await e.renderizarPagina({ template: 'cart', url: '/cart' });
  assert.match(html, /<main>1<\/main>/);
});

test('tag desconhecida lança erro com o nome', async () => {
  const e = await motor();
  await assert.rejects(() => e.renderizarPagina({ template: 'bad', url: '/' }), /tagquenaoexiste/);
});

test('renderizarSecao devolve a seção embrulhada pelo id e com a classe do schema (o tema usa .section-header no cabeçalho)', async () => {
  const e = await motor();
  const html = await e.renderizarSecao('nav', { template: 'index', url: '/' });
  assert.match(html, /^<div id="shopify-section-nav" class="shopify-section section-header">/);
  assert.match(html, /<nav>Olá\|nav<\/nav>/);
});
