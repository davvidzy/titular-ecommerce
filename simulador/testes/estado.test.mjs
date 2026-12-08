import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarArmazenamento } from '../runtime/estado.mjs';
import { estadoVazio } from '../engine/loja.mjs';

const memoria = (inicial) => {
  const m = new Map(inicial ? Object.entries(inicial) : []);
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k), _m: m };
};

test('sem storage (null) devolve estado vazio e gravar não lança', () => {
  const a = criarArmazenamento(null);
  assert.deepEqual(a.ler(), estadoVazio());
  assert.doesNotThrow(() => a.gravar(estadoVazio()));
});

test('storage que lança exceção ao ler ou gravar não derruba o site', () => {
  const ruim = { getItem() { throw new Error('bloqueado'); }, setItem() { throw new Error('cheio'); }, removeItem() { throw new Error('x'); } };
  const a = criarArmazenamento(ruim);
  assert.deepEqual(a.ler(), estadoVazio());
  assert.doesNotThrow(() => a.gravar(estadoVazio()));
  assert.doesNotThrow(() => a.limpar());
});

test('JSON corrompido ou de tipo errado devolve estado vazio', () => {
  for (const lixo of ['{', 'null', '[]', '"x"', '42']) {
    const a = criarArmazenamento(memoria({ 'titular-sim-v1': lixo }));
    assert.deepEqual(a.ler(), estadoVazio(), lixo);
  }
});

test('gravar e ler devolvem o mesmo estado', () => {
  const a = criarArmazenamento(memoria());
  const e = estadoVazio();
  e.carrinho.itens.push({ variant_id: 4001, quantidade: 2, propriedades: {} });
  e.carrinho.cupom = 'TITULAR10';
  a.gravar(e);
  assert.deepEqual(a.ler(), e);
});

test('estado com campos faltando ou de versão antiga é completado com os padrões', () => {
  const a = criarArmazenamento(memoria({ 'titular-sim-v1': JSON.stringify({ carrinho: { itens: [{ variant_id: 1, quantidade: 1 }] } }) }));
  const e = a.ler();
  assert.equal(e.carrinho.itens[0].variant_id, 1);
  assert.deepEqual(e.carrinho.itens[0].propriedades, {});
  assert.equal(e.carrinho.cupom, null);
  assert.equal(e.carrinho.nota, '');
  assert.equal(e.cliente, null);
  assert.deepEqual(e.pedidos, []);
});

test('itens inválidos (quantidade 0, id texto) são descartados', () => {
  const bruto = { carrinho: { itens: [{ variant_id: 1, quantidade: 0 }, { variant_id: 'x', quantidade: 1 }, { variant_id: 2, quantidade: 3 }] } };
  const a = criarArmazenamento(memoria({ 'titular-sim-v1': JSON.stringify(bruto) }));
  assert.deepEqual(a.ler().carrinho.itens.map((i) => i.variant_id), [2]);
});

test('limpar apaga o estado salvo', () => {
  const m = memoria();
  const a = criarArmazenamento(m);
  a.gravar(estadoVazio());
  a.limpar();
  assert.equal(m.getItem('titular-sim-v1'), null);
});
