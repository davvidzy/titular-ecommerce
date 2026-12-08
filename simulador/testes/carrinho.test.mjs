import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { carregarDados } from '../construir.mjs';
import { fonteDisco } from '../engine/fonte.mjs';
import { criarMotorDaLoja, estadoVazio } from '../engine/loja.mjs';
import { adicionar, alterar, atualizar, jsonCarrinho, comSecoes, rotasCarrinho, guardaDeDesconto } from '../runtime/carrinho.mjs';

const aqui = path.dirname(fileURLToPath(import.meta.url));
const raizTema = path.resolve(aqui, '../..');
const dadosDir = path.join(aqui, '../dados/saida');
const pronto = existsSync(path.join(dadosDir, 'produtos.json'));
let dados; let motor; let esgotada; let normal;

before(async () => {
  if (!pronto) return;
  dados = carregarDados(dadosDir);
  const conteudo = JSON.parse(readFileSync(path.join(aqui, '../dados/conteudo.json'), 'utf8'));
  motor = await criarMotorDaLoja({ fonte: fonteDisco(raizTema), dados, conteudo });
  const p = dados.produtos.find((x) => x.variantes.some((v) => v.estoque === 0));
  esgotada = p.variantes.find((v) => v.estoque === 0);
  normal = dados.produtos[0].variantes[1]; // estoque 12
});

const t = (nome, fn) => test(nome, (c) => (pronto ? fn() : c.skip('rode: node dados/gerar.mjs')));

t('adicionar 2 vezes o mesmo id soma na mesma linha', () => {
  let r = adicionar({ id: String(normal.id), quantity: '1' }, estadoVazio(), dados);
  assert.equal(r.status, 200);
  r = adicionar({ id: String(normal.id), quantity: '1' }, r.estado, dados);
  assert.equal(r.estado.carrinho.itens.length, 1);
  assert.equal(r.estado.carrinho.itens[0].quantidade, 2);
  assert.equal(jsonCarrinho(r.estado, dados).item_count, 2);
});

t('propriedades diferentes criam outra linha', () => {
  let r = adicionar({ id: normal.id, quantity: 1 }, estadoVazio(), dados);
  r = adicionar({ id: normal.id, quantity: 1, properties: { Nome: 'Ana', Numero: '10' } }, r.estado, dados);
  assert.equal(r.estado.carrinho.itens.length, 2);
  const chaves = jsonCarrinho(r.estado, dados).items.map((i) => i.key);
  assert.equal(new Set(chaves).size, 2);
  assert.ok(chaves[0].startsWith(`${normal.id}:`));
});

t('variante esgotada devolve 422 "Esgotado" e não muda o estado', () => {
  const antes = estadoVazio();
  const r = adicionar({ id: esgotada.id, quantity: 1 }, antes, dados);
  assert.equal(r.status, 422);
  assert.equal(r.json.status, 422);
  assert.match(r.json.description, /Esgotado/);
  assert.deepEqual(r.estado, antes);
});

t('quantidade acima do estoque devolve 422 e não muda o estado', () => {
  const r1 = adicionar({ id: normal.id, quantity: normal.estoque }, estadoVazio(), dados);
  assert.equal(r1.status, 200);
  const r2 = adicionar({ id: normal.id, quantity: 1 }, r1.estado, dados);
  assert.equal(r2.status, 422);
  assert.match(r2.json.description, new RegExp(`Todos os ${normal.estoque} de .+ estão no seu carrinho\\.`));
  assert.deepEqual(r2.estado, r1.estado);
});

t('id inexistente e quantidade inválida não quebram', () => {
  assert.equal(adicionar({ id: 999999, quantity: 1 }, estadoVazio(), dados).status, 404);
  assert.equal(adicionar({ id: normal.id, quantity: 0 }, estadoVazio(), dados).status, 422);
  assert.equal(adicionar({ id: normal.id, quantity: 'abc' }, estadoVazio(), dados).status, 422);
  assert.equal(adicionar({}, estadoVazio(), dados).status, 422);
});

t('items[] adiciona várias linhas', () => {
  const r = adicionar({ items: [{ id: normal.id, quantity: 1 }, { id: dados.produtos[1].variantes[0].id, quantity: 2 }] }, estadoVazio(), dados);
  assert.equal(r.status, 200);
  assert.equal(r.json.items.length, 2);
  assert.equal(jsonCarrinho(r.estado, dados).item_count, 3);
});

t('change com quantity 0 remove a linha; a última deixa item_count 0', () => {
  const r1 = adicionar({ id: normal.id, quantity: 2 }, estadoVazio(), dados);
  const chave = jsonCarrinho(r1.estado, dados).items[0].key;
  const r2 = alterar({ id: chave, quantity: 0 }, r1.estado, dados);
  assert.equal(r2.status, 200);
  assert.equal(r2.json.item_count, 0);
  assert.equal(r2.estado.carrinho.itens.length, 0);
});

t('change por chave e por line (1-based) ajusta a quantidade; acima do estoque dá 422', () => {
  const r1 = adicionar({ id: normal.id, quantity: 1 }, estadoVazio(), dados);
  const chave = jsonCarrinho(r1.estado, dados).items[0].key;
  assert.equal(alterar({ id: chave, quantity: 3 }, r1.estado, dados).json.item_count, 3);
  assert.equal(alterar({ line: 1, quantity: 4 }, r1.estado, dados).json.item_count, 4);
  assert.equal(alterar({ id: chave, quantity: normal.estoque + 1 }, r1.estado, dados).status, 422);
  // linha que não existe: carrinho igual, sem erro
  const r = alterar({ id: '1:zzz', quantity: 0 }, r1.estado, dados);
  assert.equal(r.status, 200);
  assert.equal(r.json.item_count, 1);
});

t('update.js com TITULAR10 aplica 10%; código inválido é ignorado sem erro', () => {
  const r1 = adicionar({ id: normal.id, quantity: 1 }, estadoVazio(), dados);
  const ok = atualizar({ discount: 'titular10' }, r1.estado, dados);
  assert.equal(ok.status, 200);
  assert.equal(ok.json.total_discount, Math.round(normal.preco * 0.1));
  assert.equal(ok.json.total_price, normal.preco - Math.round(normal.preco * 0.1));
  const ruim = atualizar({ discount: 'XXX' }, r1.estado, dados);
  assert.equal(ruim.status, 200);
  assert.equal(ruim.json.total_discount, 0);
  assert.equal(ruim.estado.carrinho.cupom, null);
  // código inválido também limpa um cupom antes aplicado (sem erro)
  assert.equal(atualizar({ discount: '' }, ok.estado, dados).json.total_discount, 0);
});

t('update.js: updates em lista, nota e itens', () => {
  const r1 = adicionar({ id: normal.id, quantity: 1 }, estadoVazio(), dados);
  const r = atualizar({ updates: [3], note: 'Embrulhar' }, r1.estado, dados);
  assert.equal(r.json.item_count, 3);
  assert.equal(r.json.note, 'Embrulhar');
  const chave = jsonCarrinho(r.estado, dados).items[0].key;
  assert.equal(atualizar({ updates: { [chave]: 0 } }, r.estado, dados).json.item_count, 0);
  assert.equal(atualizar({}, r.estado, dados).json.item_count, 3);
});

t('cart.js tem o formato da Shopify: imagem como URL, preços em centavos, JSON puro', () => {
  const r = adicionar({ id: normal.id, quantity: 1 }, estadoVazio(), dados);
  const c = JSON.parse(JSON.stringify(jsonCarrinho(r.estado, dados)));
  assert.equal(c.items.length, 1);
  assert.equal(typeof c.items[0].image, 'string');
  assert.match(c.items[0].image, /^\/imagens\//);
  assert.equal(c.items[0].price, normal.preco);
  assert.equal(c.currency, 'BRL');
});

t('HTML da gaveta com carrinho vazio traz o texto de sections.cart.empty', async () => {
  const r = await comSecoes({ status: 200, json: {}, estado: estadoVazio() }, { sections: 'cart-drawer' }, { motor, dados, url: new URL('http://x/') });
  assert.match(r.json.sections['cart-drawer'], /Seu carrinho está vazio\./);
});

t('gaveta com item mostra o produto; sem "sections" no pedido nada é renderizado; erro não renderiza', async () => {
  const r1 = adicionar({ id: normal.id, quantity: 1 }, estadoVazio(), dados);
  const ctx = { motor, dados, url: new URL('http://x/') };
  const com = await comSecoes(r1, { sections: 'cart-drawer' }, ctx);
  assert.match(com.json.sections['cart-drawer'], /data-line-key/);
  const sem = await comSecoes(r1, {}, ctx);
  assert.equal(sem.json.sections, undefined);
  const erro = await comSecoes({ status: 422, json: { status: 422 }, estado: estadoVazio() }, { sections: 'cart-drawer' }, ctx);
  assert.equal(erro.json.sections, undefined);
});

t('rotasCarrinho: GET /cart.js e POST add/change/update respondem pelo roteador', async () => {
  const rotas = Object.fromEntries(rotasCarrinho.map((r) => [`${r.metodo} ${r.caminho}`, r.handler]));
  assert.deepEqual(Object.keys(rotas).sort(), ['GET /cart.js', 'POST /cart/add.js', 'POST /cart/change.js', 'POST /cart/clear.js', 'POST /cart/update.js']);
  const base = { motor, dados, url: new URL('http://x/'), query: {}, metodo: 'POST' };
  const add = await rotas['POST /cart/add.js']({ ...base, corpo: { id: normal.id, quantity: 1, sections: 'cart-drawer' }, estado: estadoVazio() });
  assert.equal(add.status, 200);
  assert.ok(add.json.sections['cart-drawer']);
  const get = await rotas['GET /cart.js']({ ...base, metodo: 'GET', corpo: {}, estado: add.estado });
  assert.equal(get.json.item_count, 1);
  assert.equal(get.estado, undefined);
  const limpo = await rotas['POST /cart/clear.js']({ ...base, corpo: {}, estado: add.estado });
  assert.equal(limpo.json.item_count, 0);
});

t('/discount/<código>: aplica o cupom no carrinho e segue para o redirect (só caminhos do próprio site)', () => {
  const rota = { recurso: { tipo: 'discount' } };
  const janela = (caminho, busca) => ({ location: { pathname: caminho, search: busca } });
  const ok = guardaDeDesconto(rota, estadoVazio(), janela('/discount/titular10', '?redirect=/collections/all'), { dados });
  assert.equal(ok.estado.carrinho.cupom, 'TITULAR10');
  assert.equal(ok.redirect, '/collections/all');
  const invalido = guardaDeDesconto(rota, estadoVazio(), janela('/discount/XXX', ''), { dados });
  assert.equal(invalido.estado.carrinho.cupom, null);
  assert.equal(invalido.redirect, '/');
  for (const mau of ['https://evil.example/', '//evil.example', '/\\evil.example', 'javascript:alert(1)']) {
    assert.equal(guardaDeDesconto(rota, estadoVazio(), janela('/discount/TITULAR10', `?redirect=${encodeURIComponent(mau)}`), { dados }).redirect, '/', mau);
  }
  assert.equal(guardaDeDesconto({ recurso: { tipo: 'cart' } }, estadoVazio(), janela('/cart', ''), { dados }), null);
});
