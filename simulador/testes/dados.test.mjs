import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { gerar, listaDeImagens } from '../dados/gerar.mjs';
import { resolverArquivo } from '../imagens/processar.mjs';

const aqui = path.dirname(fileURLToPath(import.meta.url));
const catalogo = JSON.parse(readFileSync(path.join(aqui, '../dados/catalogo.json'), 'utf8'));
const manifesto = Object.fromEntries(
  listaDeImagens(catalogo).map((i) => [i.nome, { larguras: [320, 640, 1024], largura: 1024, altura: 1366 }])
);
const d = gerar(catalogo, manifesto);

test('todo produto tem pelo menos 1 imagem e todas existem no manifesto', () => {
  assert.ok(d.produtos.length >= 16);
  for (const p of d.produtos) {
    assert.ok(p.imagens.length >= 1, p.handle);
    for (const i of p.imagens) assert.ok(manifesto[i.nome], `${p.handle}: ${i.nome}`);
  }
});

test('handles são únicos e seguem o padrão da arquitetura §5.4', () => {
  const hs = d.produtos.map((p) => p.handle);
  assert.equal(new Set(hs).size, hs.length);
  for (const p of d.produtos) {
    assert.match(p.handle, /^camisa-[a-z0-9-]+-(masculina|feminina|infantil)$/);
    assert.ok(p.handle.includes(p.metafields.versao.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()));
  }
  const bar = d.produtos.find((p) => p.handle === 'camisa-barcelona-i-2024-25-torcedor-masculina');
  assert.ok(bar);
  assert.equal(bar.titulo, 'Camisa Barcelona I 2024/25 Torcedor Masculina');
});

test('cobre ligas, versões, modelagens, personalizável, esgotado e promoção', () => {
  const mf = (k) => new Set(d.produtos.map((p) => p.metafields[k]));
  assert.ok(mf('liga').size >= 3);
  assert.deepEqual([...mf('versao')].sort(), ['Jogador', 'Retrô', 'Torcedor']);
  assert.deepEqual([...mf('modelagem')].sort(), ['Feminina', 'Infantil', 'Masculina']);
  assert.equal(d.produtos.filter((p) => p.metafields.personalizavel).length, 1);
  assert.ok(d.produtos.some((p) => p.variantes.some((v) => v.estoque === 0)));
  assert.ok(d.produtos.some((p) => p.variantes.some((v) => v.comparar_em > v.preco)));
});

test('nenhum produto de Alemanha, França, Espanha ou Portugal', () => {
  for (const p of d.produtos) assert.doesNotMatch(p.metafields.clube, /Alemanha|França|Espanha|Portugal/);
  const hs = d.colecoes.map((c) => c.handle);
  for (const h of ['alemanha', 'franca', 'espanha', 'portugal']) assert.ok(!hs.includes(h));
});

test('coleções por clube só existem para clubes com produto, com brasão', () => {
  const clubesComProduto = new Set(d.produtos.map((p) => p.metafields.clube));
  const porClube = d.colecoes.filter((c) => c.regra.campo === 'clube');
  assert.ok(porClube.length >= 10);
  for (const c of porClube) {
    assert.ok(clubesComProduto.has(c.regra.valor), c.handle);
    assert.ok(c.imagem, `${c.handle} sem brasão`);
  }
});

test('Retrô contém Barcelona 98/99, Real Madrid retrô e Brasil 2002', () => {
  const retro = d.produtos.filter((p) => p.metafields.versao === 'Retrô').map((p) => p.handle);
  assert.ok(retro.includes('camisa-barcelona-ii-1998-99-retro-masculina'));
  assert.ok(retro.includes('camisa-real-madrid-i-2011-12-retro-masculina'));
  assert.ok(retro.includes('camisa-brasil-i-2002-retro-masculina'));
});

test('preços dentro das faixas e tags de versão', () => {
  const faixa = { Torcedor: [21990, 29990], Jogador: [34990, 39990], Retrô: [28990, 34990] };
  for (const p of d.produtos) {
    const [min, max] = faixa[p.metafields.versao];
    const preco = Math.min(...p.variantes.map((v) => v.preco));
    // infantil e feminina podem ficar abaixo do piso do torcedor adulto (R$ 249,90)
    assert.ok(preco >= min && preco <= max, `${p.handle} ${preco}`);
    const tag = { Torcedor: 'camisa-torcedor', Jogador: 'camisa-jogador', Retrô: 'retro' }[p.metafields.versao];
    assert.ok(p.tags.includes(tag), p.handle);
  }
  assert.equal(d.produtos.filter((p) => p.tags.includes('mais-vendido')).length, 9);
});

test('avaliações, cupom, menus e páginas', () => {
  assert.ok(d.avaliacoes.length >= 8);
  for (const a of d.avaliacoes) {
    assert.equal(a.exemplo, true);
    assert.ok(d.produtos.some((p) => p.handle === a.produto_handle));
    assert.ok(a.nota >= 1 && a.nota <= 5);
  }
  assert.deepEqual(d.cupons, [{ codigo: 'TITULAR10', tipo: 'percentual', valor: 10 }]);
  assert.equal(d.menus['main-menu'].links.length, 5);
  assert.equal(d.menus.ajuda.links.length, 6);
  assert.ok(d.menus.footer.links.length >= 3);
  assert.ok(d.paginas.some((p) => p.handle === 'guia-de-tamanhos' && p.template === 'page.guia-tamanhos'));
  assert.equal(d.loja.name, 'Titular');
});

test('os trechos de nome do catálogo apontam para exatamente um arquivo da pasta de fotos', (t) => {
  const origem = process.env.SIM_ASSETS || catalogo.origem_padrao;
  if (!existsSync(origem)) return t.skip('pasta de fotos ausente');
  for (const i of listaDeImagens(catalogo)) {
    const arq = resolverArquivo(origem, i.fragmento);
    assert.ok(existsSync(arq), `${i.nome} (${i.fragmento})`);
  }
});
