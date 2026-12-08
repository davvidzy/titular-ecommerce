import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ajustarRota, reaplicarAncora, tipoDoFormulario } from '../runtime/roteador.mjs';

test('ajustarRota aplica o número do pedido e a tag da URL à casca servida', () => {
  const pedido = ajustarRota({ template: 'customers/order', recurso: { tipo: 'order', numero: '_' } }, '/account/orders/TIT-1001');
  assert.equal(pedido.recurso.numero, 'TIT-1001');
  const colecao = ajustarRota({ template: 'collection', recurso: { tipo: 'collection', handle: 'flamengo' } }, '/collections/flamengo/retro');
  assert.deepEqual(colecao.recurso, { tipo: 'collection', handle: 'flamengo', tag: 'retro' });
  assert.equal(ajustarRota(null, '/x'), null);
});

test('reaplicarAncora refaz a navegação ao #fragmento (o :target some quando o conteúdo é re-renderizado)', () => {
  const chamadas = [];
  const janela = {
    location: { pathname: '/account/login', search: '?a=1', hash: '#recover', replace: (u) => chamadas.push(['replace', u]) },
    history: { replaceState: (...a) => chamadas.push(['estado', a[2]]) }
  };
  reaplicarAncora(janela);
  assert.deepEqual(chamadas, [['estado', '/account/login?a=1'], ['replace', '#recover']]);
  chamadas.length = 0;
  reaplicarAncora({ ...janela, location: { ...janela.location, hash: '' } });
  assert.deepEqual(chamadas, []);
});

test('tipoDoFormulario: usa data-sim-form e reconhece o form simples da gaveta (POST /cart)', () => {
  const form = (attrs) => ({ getAttribute: (n) => attrs[n] ?? null });
  assert.equal(tipoDoFormulario(form({ 'data-sim-form': 'contact', action: '/contact' })), 'contact');
  assert.equal(tipoDoFormulario(form({ action: '/cart', method: 'post' })), 'cart');
  assert.equal(tipoDoFormulario(form({ action: 'https://x.test/cart', method: 'post' })), 'cart');
  assert.equal(tipoDoFormulario(form({ action: '/cart', method: 'get' })), null);
  assert.equal(tipoDoFormulario(form({ action: '/search', method: 'get' })), null);
  assert.equal(tipoDoFormulario(form({})), null);
});
