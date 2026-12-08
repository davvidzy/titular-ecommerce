import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { fonteDisco, fonteMemoria, lerJson } from '../engine/fonte.mjs';
import { criarT } from '../engine/locale.mjs';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

test('fonteDisco lê o locale do tema como JSON válido', async () => {
  const f = fonteDisco(raiz);
  const j = await lerJson(f, 'locales/pt-BR.default.json');
  assert.equal(typeof j, 'object');
  assert.ok(j.general);
});

test('fonteDisco.existe devolve false para arquivo ausente', async () => {
  const f = fonteDisco(raiz);
  assert.equal(await f.existe('sections/nao-existe.liquid'), false);
  assert.equal(await f.existe('sections/nav.liquid'), true);
});

test('fonteDisco.listar acha templates/customers/login.json', async () => {
  const f = fonteDisco(raiz);
  const l = await f.listar('templates/customers/');
  assert.ok(l.includes('templates/customers/login.json'));
});

test('fonteMemoria responde igual', async () => {
  const f = fonteMemoria({ 'a/b.txt': 'x', 'a/c.txt': 'y' });
  assert.equal(await f.ler('a/b.txt'), 'x');
  assert.equal(await f.existe('a/z.txt'), false);
  assert.deepEqual((await f.listar('a/')).sort(), ['a/b.txt', 'a/c.txt']);
});

test('criarT escolhe plural pelo count', () => {
  const t = criarT({ a: { b: { one: '1 item', many: '{{count}} itens', other: '{{count}} itens' } } });
  assert.equal(t('a.b', { count: 1 }), '1 item');
  assert.equal(t('a.b', { count: 5 }), '5 itens');
});

test('criarT interpola variáveis', () => {
  const t = criarT({ x: 'Olá, {{ nome }}' });
  assert.equal(t('x', { nome: 'Ana' }), 'Olá, Ana');
});

test('criarT chave ausente devolve Translation missing', () => {
  const t = criarT({});
  assert.equal(t('x.y'), 'Translation missing: pt-BR.x.y');
});
