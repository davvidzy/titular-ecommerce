import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { promises as fs } from 'node:fs';
import { fonteMemoria, fonteDisco } from '../engine/fonte.mjs';
import { createEngine } from '../engine/index.mjs';

const dados = { shop: {}, produtos: [], colecoes: [], menus: {}, paginas: [], avaliacoes: [], politicas: [], cupons: [] };
const imagens = { foto: { larguras: [320, 640, 1000], largura: 1000, altura: 1500 } };
const foto = { nome: 'foto', alt: 'Camisa "Santos"', width: 1000, height: 1500 };

async function render(tpl, vars = {}) {
  const e = await createEngine({
    fonte: fonteMemoria({ 'locales/pt-BR.default.json': '{}', 'templates/x.liquid': tpl }),
    dados,
    extras: { imagens },
    globais: () => vars
  });
  return (await e.renderizarTemplate({ template: 'x', url: '/' })).trim();
}

test('money formata centavos em reais', async () => {
  assert.equal(await render('{{ 150000 | money }}'), 'R$ 1.500,00');
  assert.equal(await render('{{ 24990 | money }}'), 'R$ 249,90');
  assert.equal(await render('{{ 0 | money }}'), 'R$ 0,00');
});

test('money_without_currency e money_with_currency', async () => {
  assert.equal(await render('{{ 24990 | money_without_currency }}'), '249,90');
  assert.equal(await render('{{ 24990 | money_with_currency }}'), 'R$ 249,90 BRL');
});

test('image_url escolhe a menor largura gerada que cobre o pedido', async () => {
  assert.equal(await render('{{ foto | image_url: width: 240 }}', { foto }), '/imagens/foto-320.webp');
  assert.equal(await render('{{ foto | image_url: width: 500 }}', { foto }), '/imagens/foto-640.webp');
  assert.equal(await render('{{ foto | image_url: width: 5000 }}', { foto }), '/imagens/foto-1000.webp');
});

test('image_url aceita mídia com preview_image', async () => {
  const media = { media_type: 'image', preview_image: foto };
  assert.equal(await render('{{ m | image_url: width: 240 }}', { m: media }), '/imagens/foto-320.webp');
});

test('image_tag devolve img com srcset, width, height, alt escapado e loading', async () => {
  const html = await render("{{ foto | image_url: width: 320 | image_tag: loading: 'lazy' }}", { foto });
  assert.match(html, /^<img /);
  assert.match(html, /src="\/imagens\/foto-320\.webp"/);
  assert.match(html, /srcset="\/imagens\/foto-320\.webp 320w, \/imagens\/foto-640\.webp 640w, \/imagens\/foto-1000\.webp 1000w"/);
  assert.match(html, /width="320"/);
  assert.match(html, /height="480"/);
  assert.match(html, /alt="Camisa &quot;Santos&quot;"/);
  assert.match(html, /loading="lazy"/);
});

test('image_tag respeita alt informado e class', async () => {
  const html = await render("{{ foto | image_url: width: 320 | image_tag: alt: '', class: 'x' }}", { foto });
  assert.match(html, /alt=""/);
  assert.match(html, /class="x"/);
});

test('handleize tira acento e pontuação', async () => {
  assert.equal(await render("{{ 'Camisa Santos II 2026/27' | handleize }}"), 'camisa-santos-ii-2026-27');
  assert.equal(await render("{{ 'Grêmio Retrô' | handle }}"), 'gremio-retro');
});

test('divided_by faz divisão inteira só com inteiros', async () => {
  assert.equal(await render('{{ 7 | divided_by: 2 }}'), '3');
  assert.equal(await render('{{ 7 | divided_by: 2.0 }}'), '3.5');
});

test('json escapa </script>', async () => {
  const out = await render('{{ x | json }}', { x: { a: '</script><b>' } });
  assert.doesNotMatch(out, /<\/script>/);
  assert.equal(JSON.parse(out).a, '</script><b>');
});

test('date com valor inválido devolve o original e com data válida usa strftime', async () => {
  assert.equal(await render("{{ 'nada' | date: '%d/%m/%Y' }}"), 'nada');
  assert.equal(await render("{{ '2026-03-05' | date: '%d/%m/%Y' }}"), '05/03/2026');
});

test('asset_url, stylesheet_tag e script_tag', async () => {
  assert.equal(await render("{{ 'base.css' | asset_url }}"), '/assets/base.css');
  assert.equal(await render("{{ 'base.css' | asset_url | stylesheet_tag }}"),
    '<link href="/assets/base.css" rel="stylesheet" type="text/css" media="all">');
  assert.equal(await render("{{ 'a.js' | asset_url | script_tag }}"), '<script src="/assets/a.js"></script>');
});

test('placeholder_svg_tag devolve svg', async () => {
  assert.match(await render("{{ 'product-1' | placeholder_svg_tag: 'ph' }}"), /^<svg class="ph[^"]*"/);
});

test('t com argumentos nomeados e plural', async () => {
  const e = await createEngine({
    fonte: fonteMemoria({
      'locales/pt-BR.default.json': '{"c":{"n":{"one":"1 item","many":"{{count}} itens","other":"{{count}} itens"},"h":"Oi {{ nome }}"}}',
      'templates/x.liquid': "{{ 'c.n' | t: count: 3 }}|{{ 'c.h' | t: nome: 'Ana' }}"
    }),
    dados
  });
  assert.equal((await e.renderizarTemplate({ template: 'x', url: '/' })).trim(), '3 itens|Oi Ana');
});

test('todo filtro usado pelo tema está registrado', async () => {
  const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
  const e = await createEngine({ fonte: fonteDisco(raiz), dados, extras: { imagens } });
  const usados = new Set();
  for (const dir of ['sections', 'snippets', 'layout', 'templates']) {
    for (const nome of await fs.readdir(path.join(raiz, dir))) {
      if (!nome.endsWith('.liquid')) continue;
      const src = await fs.readFile(path.join(raiz, dir, nome), 'utf8');
      for (const seg of src.match(/\{\{[\s\S]*?\}\}|\{%[\s\S]*?%\}/g) || []) {
        for (const m of seg.matchAll(/(?<!\|)\|(?!\|)\s*([a-z_0-9]+)/g)) usados.add(m[1]);
      }
    }
  }
  const faltam = [...usados].filter((n) => !(n in e.liquid.filters));
  assert.deepEqual(faltam, []);
});

test('escape não escapa de novo o HTML de image_tag (como a Shopify: a galeria do produto encadeia | escape)', async () => {
  const html = await render("{{ foto | image_url: width: 320 | image_tag: loading: 'eager' | default: 'x' | escape }}", { foto });
  assert.match(html, /^<img /);
  assert.doesNotMatch(html, /&lt;/);
});

test('escape continua escapando texto comum', async () => {
  assert.equal(await render("{{ x | escape }}", { x: '<b>"a"</b>' }), '&lt;b&gt;&quot;a&quot;&lt;/b&gt;');
});

test('default_errors junta as mensagens de form.errors no formato da Shopify (lista de campos + messages)', async () => {
  const erros = Object.assign(['form', 'email'], { messages: { form: 'Preencha tudo.', email: 'não é válido.' }, translated_fields: { email: 'e-mail' } });
  assert.equal(await render('{{ errs | default_errors }}', { errs: erros }), 'Preencha tudo. E-mail não é válido.');
  assert.equal(await render('{{ errs | default_errors }}', { errs: false }), '');
  assert.equal(await render('{{ errs | default_errors }}', { errs: { messages: { a: 'x <b>' } } }), 'x &lt;b&gt;');
});
