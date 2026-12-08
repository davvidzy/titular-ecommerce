import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { carregarDados } from '../construir.mjs';
import { fonteDisco } from '../engine/fonte.mjs';
import { criarMotorDaLoja, estadoVazio } from '../engine/loja.mjs';
import { sugestoes, rotasBusca, recursoDeColecao } from '../runtime/busca.mjs';
import { instalarFetch } from '../runtime/roteador.mjs';

const aqui = path.dirname(fileURLToPath(import.meta.url));
const raizTema = path.resolve(aqui, '../..');
const dadosDir = path.join(aqui, '../dados/saida');
const pronto = existsSync(path.join(dadosDir, 'produtos.json'));
let dados; let motor; let rotaSugestao; let rotaColecao;

before(async () => {
  if (!pronto) return;
  dados = carregarDados(dadosDir);
  const conteudo = JSON.parse(readFileSync(path.join(aqui, '../dados/conteudo.json'), 'utf8'));
  motor = await criarMotorDaLoja({ fonte: fonteDisco(raizTema), dados, conteudo });
  rotaSugestao = rotasBusca.find((r) => r.caminho === '/search/suggest').handler;
  rotaColecao = rotasBusca.find((r) => r.caminho instanceof RegExp).handler;
});

const t = (nome, fn) => test(nome, (c) => (pronto ? fn() : c.skip('rode: node dados/gerar.mjs')));
const sugerir = (q) => rotaSugestao({
  motor, dados, estado: estadoVazio(), metodo: 'GET', corpo: {},
  url: new URL('http://x/search/suggest'), query: { q, section_id: 'predictive-search', 'resources[limit]': '6' }
});
const handlesDe = (html) => [...html.matchAll(/data-product-grid[\s\S]*?<\/ul>/g)].flatMap((m) => [...m[0].matchAll(/href="\/products\/([^"?]+)/g)].map((x) => x[1]));
const precoMin = (handle) => Math.min(...dados.produtos.find((p) => p.handle === handle).variantes.map((v) => v.preco));

t('sugestões: "gremio" (sem acento) acha a coleção e o produto do Grêmio', async () => {
  const r = await sugerir('gremio');
  assert.equal(r.status, 200);
  assert.match(r.html, /data-predictive-search-payload/);
  assert.match(r.html, /href="\/collections\/gremio"/);
  assert.match(r.html, /href="\/products\/[^"]*gremio/);
  assert.match(r.html, /Grêmio/);
});

t('sugestões: vazio e 1 letra não dão erro nem lista quebrada (seção não executada)', async () => {
  for (const q of ['', 'g', ' g ', undefined]) {
    const r = await sugerir(q);
    assert.equal(r.status, 200);
    assert.match(r.html, /data-predictive-search-payload/);
    assert.doesNotMatch(r.html, /<ul|Não achamos|undefined|Translation missing/);
  }
  assert.equal(sugestoes('g', dados).performed, false);
  assert.equal(sugestoes('gr', dados).performed, true);
});

t('sugestões: termo sem resultado mostra "Não achamos" e os mais vendidos', async () => {
  const r = await sugerir('zzzz');
  assert.match(r.html, /Não achamos "zzzz"\./);
  assert.ok((r.html.match(/href="\/products\//g) || []).length >= 4, 'esperava 4 camisas mais vendidas');
});

t('sugestões: HTML do termo é escapado', async () => {
  const r = await sugerir('<img src=x onerror=alert(1)>');
  assert.doesNotMatch(r.html, /<img src=x/);
  assert.match(r.html, /&lt;img src=x/);
});

t('página de busca e filtros de coleção com HTML na URL não injetam marcação (link malicioso em ?q= ou ?filter=)', async () => {
  const lixo = '"><img src=x onerror=alert(1)>';
  const busca = await motor.renderizarTemplate({ template: 'search', url: '/search', query: { q: lixo }, recurso: { tipo: 'search' }, titulo: '', estado: estadoVazio() });
  assert.doesNotMatch(busca, /<img src=x/);
  const colecao = await motor.renderizarTemplate({
    template: 'collection', url: '/collections/all', query: { 'filter.p.m.titular.versao': lixo, 'filter.v.price.gte': lixo, sort_by: lixo, page: lixo },
    recurso: { tipo: 'collection', handle: 'all' }, titulo: '', estado: estadoVazio()
  });
  assert.doesNotMatch(colecao, /<img src=x/);
});

t('coleção com filtro de versão Retrô lista só retrôs', async () => {
  const r = await rotaColecao({
    motor, dados, estado: estadoVazio(), metodo: 'GET', corpo: {},
    url: new URL('http://x/collections/all?page=1'), query: { page: '1', 'filter.p.m.titular.versao': 'Retrô' }
  });
  const handles = handlesDe(r.html);
  assert.ok(handles.length > 0);
  for (const h of handles) assert.equal(dados.produtos.find((p) => p.handle === h).metafields.versao, 'Retrô', h);
  assert.equal(handles.length, dados.produtos.filter((p) => p.metafields.versao === 'Retrô').length);
});

t('coleção ordenada por maior preço vem em ordem decrescente', async () => {
  const r = await rotaColecao({
    motor, dados, estado: estadoVazio(), metodo: 'GET', corpo: {},
    url: new URL('http://x/collections/all'), query: { page: '1', sort_by: 'price-descending' }
  });
  const precos = handlesDe(r.html).map(precoMin);
  assert.ok(precos.length > 1);
  assert.deepEqual(precos, [...precos].sort((a, b) => b - a));
});

t('?page=2 numa coleção com menos de uma página devolve lista vazia, sem erro e sem "Carregar mais"', async () => {
  const r = await rotaColecao({
    motor, dados, estado: estadoVazio(), metodo: 'GET', corpo: {},
    url: new URL('http://x/collections/all?page=2'), query: { page: '2' }
  });
  assert.equal(r.status, 200);
  assert.equal(handlesDe(r.html).length, 0);
  assert.doesNotMatch(r.html, /data-load-more(?!-)/);
  assert.doesNotMatch(r.html, /Liquid error|undefined|NaN/);
});

t('coleção com tag de versão na URL respeita a tag', async () => {
  const r = await rotaColecao({
    motor, dados, estado: estadoVazio(), metodo: 'GET', corpo: {},
    url: new URL('http://x/collections/all/retro?page=1'), query: { page: '1' }
  });
  const handles = handlesDe(r.html);
  assert.ok(handles.length > 0);
  for (const h of handles) assert.ok(dados.produtos.find((p) => p.handle === h).tags.includes('retro'), h);
});

t('rota de coleção sem ?page= ou de coleção inexistente devolve null (segue o fetch original)', async () => {
  const base = { motor, dados, estado: estadoVazio(), metodo: 'GET', corpo: {} };
  assert.equal(await rotaColecao({ ...base, url: new URL('http://x/collections/all'), query: {} }), null);
  assert.equal(await rotaColecao({ ...base, url: new URL('http://x/collections/nao-existe?page=2'), query: { page: '2' } }), null);
});

t('recursoDeColecao lê handle e tag da URL', () => {
  assert.deepEqual(recursoDeColecao('/collections/flamengo'), { tipo: 'collection', handle: 'flamengo' });
  assert.deepEqual(recursoDeColecao('/collections/flamengo/retro/'), { tipo: 'collection', handle: 'flamengo', tag: 'retro' });
  assert.equal(recursoDeColecao('/products/x'), null);
});

t('instalarFetch: tratador que devolve null deixa o pedido seguir para o fetch original', async () => {
  const chamadas = [];
  const janela = {
    location: { href: 'http://x/', origin: 'http://x' },
    fetch: async (u) => { chamadas.push(String(u)); return new Response('original'); }
  };
  const rotas = [{ metodo: 'GET', caminho: '/a', handler: async () => null }, { metodo: 'GET', caminho: '/b', handler: async () => ({ status: 200, html: 'simulado' }) }];
  instalarFetch(janela, { armazenamento: { ler: () => estadoVazio(), gravar() {} } }, rotas);
  assert.equal(await (await janela.fetch('/a')).text(), 'original');
  assert.equal(await (await janela.fetch('/b')).text(), 'simulado');
  assert.deepEqual(chamadas, ['/a']);
});
