import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { gerar, listaDeImagens } from '../dados/gerar.mjs';
import {
  montarProduto, montarColecao, acharColecao, acharProduto, montarCarrinho, buscar, ROTAS,
  montarGlobais, resolverTipoSetting, montarCliente
} from '../engine/objetos.mjs';

const aqui = path.dirname(fileURLToPath(import.meta.url));
const cat = JSON.parse(readFileSync(path.join(aqui, '../dados/catalogo.json'), 'utf8'));
const manifesto = Object.fromEntries(
  listaDeImagens(cat).map((i) => [i.nome, { larguras: [320, 640, 1024], largura: 1024, altura: 1366 }])
);
const dados = gerar(cat, manifesto);
const vazio = () => ({ carrinho: { itens: [], cupom: null, nota: '' }, cliente: null, pedidos: [] });

test('produto: price é o menor preço, available false só se tudo esgotado, url e metafields', () => {
  const bruto = structuredClone(dados.produtos[0]);
  const p = montarProduto(bruto, { ...dados, produtos: [bruto] });
  assert.equal(p.price, Math.min(...bruto.variantes.map((v) => v.preco)));
  assert.equal(p.available, true);
  assert.equal(p.url, `/products/${bruto.handle}`);
  assert.equal(p.metafields.titular.clube.value, bruto.metafields.clube);
  const esgotado = structuredClone(bruto);
  esgotado.handle = 'x-esgotado';
  esgotado.variantes.forEach((v) => { v.estoque = 0; });
  assert.equal(montarProduto(esgotado, { ...dados, produtos: [esgotado] }).available, false);
});

test('produto: variante tem option1 = tamanho e o produto não vira JSON circular', () => {
  const p = acharProduto(dados, dados.produtos[0].handle);
  assert.equal(p.variants[0].option1, p.variants[0].title);
  assert.equal(p.options_with_values[0].name, 'Tamanho');
  assert.doesNotThrow(() => JSON.stringify(p));
  assert.equal(p.variants[0].product, p);
});

test('coleção: filtro por clube só devolve o clube e marca active', () => {
  const c = acharColecao(dados, 'all', { 'filter.p.m.titular.clube': 'Flamengo' });
  assert.ok(c.products.length >= 1);
  assert.ok(c.products.every((p) => p.metafields.titular.clube.value === 'Flamengo'));
  const f = c.filters.find((x) => x.param_name === 'filter.p.m.titular.clube');
  assert.equal(f.active_values.length, 1);
  assert.equal(f.active_values[0].label, 'Flamengo');
  assert.equal(f.active_values[0].url_to_remove, '/collections/all');
});

test('coleção: sort_by price-ascending ordena e price_range existe', () => {
  const c = acharColecao(dados, 'all', { sort_by: 'price-ascending' });
  const precos = c.products.map((p) => p.price);
  assert.deepEqual(precos, [...precos].sort((a, b) => a - b));
  assert.ok(c.filters.some((f) => f.type === 'price_range'));
  assert.equal(c.sort_by, 'price-ascending');
  assert.equal(c.default_sort_by, 'best-selling');
});

test('coleção: faixa de preço usa reais no parâmetro e centavos no valor', () => {
  const c = acharColecao(dados, 'all', { 'filter.v.price.gte': '300' });
  assert.ok(c.products.every((p) => p.price >= 30000));
  const f = c.filters.find((x) => x.type === 'price_range');
  assert.equal(f.min_value.value, 30000);
});

test('coleção: tag restringe a lista e Retrô só tem versão retrô', () => {
  const c = acharColecao(dados, 'all', {}, 'retro');
  assert.ok(c.products.length >= 3);
  assert.ok(c.products.every((p) => p.metafields.titular.versao.value === 'Retrô'));
  assert.ok(acharColecao(dados, 'retro').products.length >= 3);
  assert.equal(acharColecao(dados, 'nao-existe'), null);
});

test('coleção: brasão vira a imagem da coleção do clube', () => {
  const c = acharColecao(dados, 'flamengo');
  assert.equal(c.image.nome, 'brasao-flamengo');
  assert.equal(c.products_count, c.products.length);
});

test('carrinho: soma linhas, aplica TITULAR10 e vazio zera', () => {
  const v = dados.produtos[0].variantes[0];
  const estado = vazio();
  estado.carrinho.itens.push({ variant_id: v.id, quantidade: 2, propriedades: {} });
  let c = montarCarrinho(estado, dados);
  assert.equal(c.item_count, 2);
  assert.equal(c.items[0].line_price, v.preco * 2);
  assert.equal(c.total_price, v.preco * 2);
  assert.equal(c.total_discount, 0);
  estado.carrinho.cupom = 'titular10';
  c = montarCarrinho(estado, dados);
  assert.equal(c.total_discount, Math.round(v.preco * 2 * 0.1));
  assert.equal(c.total_price, v.preco * 2 - c.total_discount);
  assert.equal(c.cart_level_discount_applications[0].title, 'TITULAR10');
  const vazioC = montarCarrinho(vazio(), dados);
  assert.equal(vazioC.item_count, 0);
  assert.equal(vazioC.total_price, 0);
  assert.doesNotThrow(() => JSON.stringify(c));
});

test('busca: sem acento, vazia e coleções de clube', () => {
  assert.ok(buscar('gremio', dados).produtos.some((p) => p.metafields.titular.clube.value === 'Grêmio'));
  assert.ok(buscar('gremio', dados).colecoes.some((c) => c.handle === 'gremio'));
  assert.deepEqual(buscar('', dados), { produtos: [], colecoes: [] });
  assert.equal(buscar('zzzzzz', dados).produtos.length, 0);
});

test('rotas', () => {
  assert.equal(ROTAS.cart_add_url, '/cart/add');
  assert.equal(ROTAS.predictive_search_url, '/search/suggest');
  assert.equal(ROTAS.account_url, '/account');
});

test('globais: shop.metaobjects.avaliacao, linklists, collections.all e request.page_type', () => {
  const g = montarGlobais(dados, vazio(), { template: 'product', url: '/products/x', recurso: { tipo: 'product', handle: dados.produtos[0].handle } });
  assert.equal(g.shop.metaobjects.avaliacao.values.length, dados.avaliacoes.length);
  assert.equal(g.shop.metaobjects.avaliacao.values[0].nota.value, dados.avaliacoes[0].nota);
  assert.equal(g.linklists['main-menu'].links.length, 5);
  assert.ok(g.collections.all.products.length >= 16);
  assert.equal(g.collections.flamengo.handle, 'flamengo');
  assert.equal(g.request.page_type, 'product');
  assert.equal(g.product.handle, dados.produtos[0].handle);
  assert.equal(g.customer, null);
});

test('settings tipados viram objetos', () => {
  assert.equal(resolverTipoSetting('collection', 'mais-vendidos', dados).handle, 'mais-vendidos');
  assert.equal(resolverTipoSetting('collection_list', ['flamengo', 'palmeiras'], dados).length, 2);
  assert.equal(resolverTipoSetting('link_list', 'main-menu', dados).links.length, 5);
  assert.equal(resolverTipoSetting('page', 'guia-de-tamanhos', dados).title, 'Guia de tamanhos');
  assert.equal(resolverTipoSetting('collection', '', dados), '');
  assert.equal(resolverTipoSetting('text', 'x', dados), 'x');
});

test('cliente: nome e pedidos', () => {
  const cli = montarCliente({ id: 1, email: 'a@b.c', first_name: 'Ana', last_name: 'Silva', addresses: [] }, [], dados);
  assert.equal(cli.name, 'Ana Silva');
  assert.equal(cli.orders.length, 0);
  assert.equal(montarCliente(null, [], dados), null);
});
