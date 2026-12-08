import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { carregarDados, carregarPaginasSim, listarRotas } from '../construir.mjs';
import { fonteDisco, sobrepor } from '../engine/fonte.mjs';
import { criarMotorDaLoja, estadoVazio } from '../engine/loja.mjs';
import { normalizar } from '../runtime/estado.mjs';
import {
  REGIOES, regiaoDoCep, validarPasso, opcoesDeFrete, finalizarPedido, guardaDeCheckout, formulariosCheckout, focarEtapa
} from '../runtime/checkout.mjs';

const aqui = path.dirname(fileURLToPath(import.meta.url));
const raizTema = path.resolve(aqui, '../..');
const dadosDir = path.join(aqui, '../dados/saida');
const pronto = existsSync(path.join(dadosDir, 'produtos.json'));
let dados; let motor; let variante; let prep;

before(async () => {
  if (!pronto) return;
  dados = carregarDados(dadosDir);
  const conteudo = JSON.parse(readFileSync(path.join(aqui, '../dados/conteudo.json'), 'utf8'));
  motor = await criarMotorDaLoja({ fonte: sobrepor(fonteDisco(raizTema), carregarPaginasSim()), dados, conteudo });
  variante = dados.produtos[0].variantes[1];
  prep = dados.produtos[0].metafields.prazo_dias; // dias de preparo do produto, somados ao prazo da região
});

const t = (nome, fn) => test(nome, (c) => (pronto ? fn() : c.skip('rode: node dados/gerar.mjs')));
const comItem = (extra = {}) => ({ ...estadoVazio(), carrinho: { itens: [{ variant_id: 4002, quantidade: 2, propriedades: {} }], cupom: null, nota: '' }, ...extra });
const DADOS_OK = { email: 'ana@exemplo.com', nome: 'Ana Souza', cep: '01310-100', endereco: 'Av. Paulista, 1000', cidade: 'São Paulo', uf: 'SP' };
const AGORA = new Date('2026-12-07T15:00:00Z');

t('as regiões e prazos são os mesmos do bloco "Prazo por CEP" do tema', () => {
  const fonte = readFileSync(path.join(raizTema, 'sections/main-product.liquid'), 'utf8');
  const m = fonte.match(/"id": "regions",[\s\S]*?"default": "((?:[^"\\]|\\.)*)"/);
  assert.ok(m, 'não achei o default de regions');
  assert.deepEqual(REGIOES, JSON.parse(JSON.parse(`"${m[1]}"`)));
});

t('região pelo primeiro dígito do CEP, como no produto.js', () => {
  assert.equal(regiaoDoCep('01310100'), 'sudeste');
  assert.equal(regiaoDoCep('40010-000'), 'nordeste');
  assert.equal(regiaoDoCep('69000000'), 'norte');
  assert.equal(regiaoDoCep('70000000'), 'centro-oeste');
  assert.equal(regiaoDoCep('90000000'), 'sul');
  assert.equal(regiaoDoCep('123'), null);
});

t('validarPasso dados: e-mail sem @, CEP com 7 dígitos e campos vazios geram erro por campo', () => {
  const r = validarPasso('dados', { email: 'x', cep: '1234567' });
  assert.equal(r.ok, false);
  for (const c of ['email', 'nome', 'cep', 'endereco', 'cidade', 'uf']) assert.ok(r.erros[c], c);
  assert.equal(validarPasso('dados', { ...DADOS_OK, cep: '0131010' }).erros.cep.length > 0, true);
  assert.deepEqual(validarPasso('dados', DADOS_OK), { ok: true, erros: {} });
  assert.ok(validarPasso('dados', { ...DADOS_OK, uf: 'XX' }).erros.uf);
});

t('validarPasso entrega: precisa de opção conhecida', () => {
  assert.ok(validarPasso('entrega', {}).erros.entrega);
  assert.ok(validarPasso('entrega', { entrega: 'drone' }).erros.entrega);
  assert.equal(validarPasso('entrega', { entrega: 'padrao' }).ok, true);
});

t('validarPasso pagamento: Pix não pede nada; cartão só exige campos não vazios (sem validar o número)', () => {
  assert.ok(validarPasso('pagamento', {}).erros.pagamento);
  assert.equal(validarPasso('pagamento', { pagamento: 'pix' }).ok, true);
  const vazio = validarPasso('pagamento', { pagamento: 'cartao' });
  for (const c of ['cartao_numero', 'cartao_nome', 'cartao_validade', 'cartao_cvv']) assert.ok(vazio.erros[c], c);
  assert.equal(validarPasso('pagamento', { pagamento: 'cartao', cartao_numero: '1', cartao_nome: 'A', cartao_validade: '1', cartao_cvv: '1' }).ok, true);
});

t('opcoesDeFrete: ao menos 2 opções, em ordem de preço, prazo pela região; frete grátis acima do limite', () => {
  const o = opcoesDeFrete('01310100', 34990);
  assert.ok(o.length >= 2);
  assert.deepEqual(o.map((x) => x.preco), [...o.map((x) => x.preco)].sort((a, b) => a - b));
  assert.deepEqual(o.map((x) => x.id), ['padrao', 'expresso']);
  assert.equal(o.find((x) => x.id === 'padrao').prazo_dias, REGIOES.sudeste[1]);
  assert.ok(o.find((x) => x.id === 'expresso').prazo_dias < o.find((x) => x.id === 'padrao').prazo_dias);
  const norte = opcoesDeFrete('69000000', 34990);
  assert.ok(norte[0].preco > o[0].preco, 'norte custa mais que sudeste');
  const gratis = opcoesDeFrete('01310100', 34990, { limiteGratis: 300 });
  assert.equal(gratis[0].preco, 0);
  assert.ok(gratis[1].preco > 0);
  assert.equal(opcoesDeFrete('01310100', 29999, { limiteGratis: 300 })[0].preco > 0, true);
  assert.equal(opcoesDeFrete('01310100', 34990, { limiteGratis: 0 })[0].preco > 0, true);
  assert.deepEqual(opcoesDeFrete('123', 100), []);
  assert.equal(opcoesDeFrete('01310100', 100, { preparo: 7 })[0].prazo_dias, REGIOES.sudeste[1] + 7);
});

t('finalizarPedido esvazia o carrinho, numera a partir de 1001 e guarda só o tipo de pagamento', () => {
  const campos = { ...DADOS_OK, entrega: 'padrao', pagamento: 'cartao', cartao_numero: '4111111111111111', cartao_cvv: '737', cartao_nome: 'ANA S', cartao_validade: '12/30' };
  const a = finalizarPedido(comItem(), campos, dados, AGORA);
  assert.equal(a.pedido.name, '#TIT-1001');
  assert.equal(a.pedido.numero, 1001);
  assert.equal(a.estado.carrinho.itens.length, 0);
  assert.equal(a.estado.pedidos[0].name, '#TIT-1001');
  assert.equal(a.estado.ultimoPedido, 1001);
  assert.equal(a.pedido.pagamento, 'cartao');
  assert.equal(a.pedido.criado_em, '2026-12-07T15:00:00.000Z');
  const b = finalizarPedido({ ...comItem(), pedidos: a.estado.pedidos }, campos, dados, AGORA);
  assert.equal(b.pedido.name, '#TIT-1002');
  assert.equal(b.estado.pedidos.length, 2);
  const tudo = JSON.stringify(b.estado) + JSON.stringify(b.pedido);
  assert.doesNotMatch(tudo, /4111/);
  assert.doesNotMatch(tudo, /737/);
  assert.doesNotMatch(tudo, /cartao_|cvv/i);
});

t('finalizarPedido soma subtotal, desconto do cupom e frete', () => {
  const estado = comItem(); estado.carrinho.cupom = 'TITULAR10';
  const { pedido } = finalizarPedido(estado, { ...DADOS_OK, entrega: 'padrao', pagamento: 'pix' }, dados, AGORA);
  const sub = variante.preco * 2;
  assert.equal(pedido.subtotal, sub);
  assert.equal(pedido.desconto, Math.round(sub * 0.1));
  assert.equal(pedido.frete, opcoesDeFrete('01310100', sub)[0].preco);
  assert.equal(pedido.total, pedido.subtotal - pedido.desconto + pedido.frete);
  assert.equal(pedido.itens.length, 1);
  assert.equal(pedido.itens[0].quantidade, 2);
  assert.equal(pedido.endereco.zip, '01310100');
  assert.equal(pedido.endereco.province, 'SP');
  assert.equal(pedido.email, 'ana@exemplo.com');
});

t('o estado salvo descarta campos desconhecidos do checkout (cartão não entra nem por adulteração)', () => {
  const sujo = {
    carrinho: { itens: [], cupom: null, nota: '' },
    checkout: { passo: 'pagamento', dados: { ...DADOS_OK, cartao_numero: '4111111111111111' }, entrega: 'padrao', cartao_cvv: '737' },
    ultimoPedido: 1001
  };
  const n = normalizar(sujo);
  assert.equal(n.checkout.dados.email, 'ana@exemplo.com');
  assert.doesNotMatch(JSON.stringify(n), /4111|737|cartao/);
  assert.equal(n.ultimoPedido, 1001);
  assert.equal(normalizar({ checkout: { passo: 'hack' } }).checkout.passo, 'dados');
  assert.equal(normalizar({}).checkout, null);
});

t('guarda: /checkout com carrinho vazio vai para /cart; /checkout/confirmado sem pedido vai para /', () => {
  const rota = (tipo) => ({ recurso: { tipo } });
  assert.equal(guardaDeCheckout(rota('checkout'), estadoVazio()).redirect, '/cart');
  assert.equal(guardaDeCheckout(rota('checkout'), comItem()), null);
  assert.equal(guardaDeCheckout(rota('confirmado'), estadoVazio()).redirect, '/');
  assert.equal(guardaDeCheckout(rota('confirmado'), { ...estadoVazio(), ultimoPedido: 1001, pedidos: [] }).redirect, '/');
  assert.equal(guardaDeCheckout(rota('confirmado'), { ...estadoVazio(), ultimoPedido: 1001, pedidos: [{ numero: 1001 }] }), null);
  assert.equal(guardaDeCheckout(rota('collection'), estadoVazio()), null);
});

t('as rotas /checkout e /checkout/confirmado existem com layout próprio', () => {
  const rotas = listarRotas(dados);
  for (const url of ['/checkout', '/checkout/confirmado']) {
    const r = rotas.find((x) => x.url === url);
    assert.ok(r, url);
    assert.equal(r.layout, 'layout/checkout.liquid');
  }
});

// ---------- fluxo pelos tratadores de formulário ----------

const ctx = (corpo, estado, extra = {}) => ({ corpo, estado, dados, ...extra });

t('fluxo: dados → entrega → pagamento cria o pedido e manda para a confirmação', () => {
  let r = formulariosCheckout.checkout_dados(ctx({ ...DADOS_OK, telefone: '' }, comItem()));
  assert.equal(r.estado.checkout.passo, 'entrega');
  assert.equal(r.formState.tipo, 'checkout');
  r = formulariosCheckout.checkout_entrega(ctx({ entrega: 'expresso' }, r.estado));
  assert.equal(r.estado.checkout.passo, 'pagamento');
  assert.equal(r.estado.checkout.entrega, 'expresso');
  r = formulariosCheckout.checkout_pagamento(ctx({ pagamento: 'pix' }, r.estado));
  assert.equal(r.redirect, '/checkout/confirmado');
  assert.equal(r.estado.pedidos[0].name, '#TIT-1001');
  assert.equal(r.estado.carrinho.itens.length, 0);
  assert.equal(r.estado.checkout, null);
});

t('fluxo: erro de validação volta com errors e os valores digitados, sem avançar; cartão não volta no formulário', () => {
  const r = formulariosCheckout.checkout_dados(ctx({ ...DADOS_OK, email: 'x' }, comItem()));
  assert.ok(r.formState.errors.email);
  assert.equal(r.formState.values.nome, 'Ana Souza');
  assert.equal(r.estado, undefined);
  const base = comItem({ checkout: { passo: 'pagamento', dados: DADOS_OK, entrega: 'padrao' } });
  const p = formulariosCheckout.checkout_pagamento(ctx({ pagamento: 'cartao', cartao_numero: '4111111111111111', cartao_nome: '', cartao_validade: '', cartao_cvv: '' }, base));
  assert.ok(p.formState.errors.cartao_nome);
  assert.doesNotMatch(JSON.stringify(p.formState.values || {}), /4111/);
  assert.equal(p.redirect, undefined);
});

t('fluxo: não dá para pular etapas (entrega sem dados, pagamento sem entrega)', () => {
  const sem = formulariosCheckout.checkout_entrega(ctx({ entrega: 'padrao' }, comItem()));
  assert.equal(sem.estado.checkout?.passo ?? 'dados', 'dados');
  const semEntrega = formulariosCheckout.checkout_pagamento(ctx({ pagamento: 'pix' }, comItem({ checkout: { passo: 'entrega', dados: DADOS_OK, entrega: null } })));
  assert.equal(semEntrega.redirect, undefined);
  assert.equal(semEntrega.estado === undefined || semEntrega.estado.pedidos.length === 0, true);
});

t('fluxo: "Alterar" volta para uma etapa já concluída, nunca avança', () => {
  const base = comItem({ checkout: { passo: 'pagamento', dados: DADOS_OK, entrega: 'padrao' } });
  assert.equal(formulariosCheckout.checkout_voltar(ctx({ passo: 'dados' }, base)).estado.checkout.passo, 'dados');
  const dadosSo = comItem({ checkout: { passo: 'dados', dados: {}, entrega: null } });
  assert.equal(formulariosCheckout.checkout_voltar(ctx({ passo: 'pagamento' }, dadosSo)).estado.checkout.passo, 'dados');
});

t('cart form: "Finalizar compra" vai para /checkout e a observação do pedido é salva', () => {
  const r = formulariosCheckout.cart(ctx({ checkout: '', note: 'Embrulhar' }, comItem()));
  assert.equal(r.redirect, '/checkout');
  assert.equal(r.estado.carrinho.nota, 'Embrulhar');
  assert.equal(formulariosCheckout.cart(ctx({ update: '' }, comItem())).redirect, '/cart');
});

// ---------- páginas ----------

const req = (template, recurso, estado, extras = {}) => ({ template, url: `/${template}`, query: {}, recurso, titulo: '', estado, extras });
const RUINS = /Liquid error|Translation missing|undefined|NaN|\[object/;

t('/checkout etapa 1: formulário de dados, resumo com itens e total, sem botão final', async () => {
  const html = await motor.renderizarTemplate(req('checkout', { tipo: 'checkout' }, comItem()));
  assert.match(html, /data-sim-form="checkout_dados"/);
  assert.match(html, /name="email"/);
  assert.match(html, /name="cep"/);
  assert.match(html, /aria-current="step"/);
  assert.match(html, new RegExp(dados.produtos[0].titulo.replace(/[()]/g, '.')));
  assert.match(html, /R\$ 559,80/);
  assert.doesNotMatch(html, /Finalizar pedido \(simulação\)/);
  assert.doesNotMatch(html, RUINS);
});

t('/checkout erro de campo: mensagem em role="alert" e campo aria-invalid; valores digitados voltam', async () => {
  const html = await motor.renderizarTemplate(req('checkout', { tipo: 'checkout' }, comItem(), {
    form_state: { tipo: 'checkout', errors: { email: 'Informe um e-mail válido.' }, values: { email: 'x', nome: 'Ana <b>' } }
  }));
  assert.match(html, /role="alert"[\s\S]*?Informe um e-mail válido\./);
  assert.match(html, /aria-invalid="true"/);
  assert.match(html, /value="x"/);
  assert.doesNotMatch(html, /Ana <b>/);
});

t('/checkout etapa 2: opções de frete com prazo e preço; etapa 1 vira resumo com "Alterar"', async () => {
  const estado = comItem({ checkout: { passo: 'entrega', dados: DADOS_OK, entrega: null } });
  const html = await motor.renderizarTemplate(req('checkout', { tipo: 'checkout' }, estado));
  assert.match(html, /data-sim-form="checkout_entrega"/);
  assert.match(html, /type="radio" name="entrega" value="padrao"/);
  assert.match(html, /type="radio" name="entrega" value="expresso"/);
  assert.match(html, new RegExp(`${3 + prep} a ${5 + prep} dias úteis`));
  assert.match(html, /data-sim-form="checkout_voltar"/);
  assert.match(html, /ana@exemplo\.com/);
  assert.doesNotMatch(html, RUINS);
});

t('/checkout etapa 3: Pix e cartão; campos do cartão sem autocomplete e marcados como não guardados; botão final', async () => {
  const estado = comItem({ checkout: { passo: 'pagamento', dados: DADOS_OK, entrega: 'padrao' } });
  const html = await motor.renderizarTemplate(req('checkout', { tipo: 'checkout' }, estado));
  assert.match(html, /data-sim-form="checkout_pagamento"/);
  assert.match(html, /name="pagamento" value="pix"/);
  assert.match(html, /name="pagamento" value="cartao"/);
  for (const n of ['cartao_numero', 'cartao_nome', 'cartao_validade', 'cartao_cvv']) {
    assert.match(html, new RegExp(`name="${n}"[^>]*autocomplete="off"[^>]*data-sim-nostore|name="${n}"[^>]*data-sim-nostore[^>]*autocomplete="off"`), n);
  }
  assert.match(html, /Finalizar pedido \(simulação\)/);
  assert.doesNotMatch(html, RUINS);
});

t('/checkout/confirmado: nome do pedido, prazo, rastreio e convite para criar conta só sem sessão', async () => {
  const { estado } = finalizarPedido(comItem(), { ...DADOS_OK, entrega: 'padrao', pagamento: 'pix' }, dados, AGORA);
  const sem = await motor.renderizarTemplate(req('confirmado', { tipo: 'confirmado' }, estado));
  assert.match(sem, /#TIT-1001/);
  assert.match(sem, /ana@exemplo\.com/);
  assert.match(sem, new RegExp(`${3 + prep} a ${5 + prep} dias úteis`));
  assert.match(sem, /rastreio/i);
  assert.match(sem, /href="\/account\/register"/);
  assert.match(sem, /R\$ 559,80/);
  const com = await motor.renderizarTemplate(req('confirmado', { tipo: 'confirmado' }, { ...estado, cliente: { id: 1, email: 'ana@exemplo.com', first_name: 'Ana', last_name: '', addresses: [] } }));
  assert.doesNotMatch(com, /href="\/account\/register"/);
  assert.match(com, /href="\/account"/);
  assert.doesNotMatch(sem + com, RUINS);
});

t('layout do checkout tem a logo, o título e nenhum menu da loja', async () => {
  const { html } = await motor.renderizarPagina({ ...req('checkout', { tipo: 'checkout' }, comItem()), layout: 'layout/checkout.liquid', titulo: 'Finalizar compra' });
  assert.match(html, /titular-horizontal\.svg/);
  assert.match(html, /<main id="MainContent"/);
  assert.match(html, /<title>[\s\S]*Finalizar compra/);
  assert.doesNotMatch(html, /predictive-search|data-cart-count|Liquid error/);
});

t('focarEtapa leva o foco ao primeiro campo inválido ou ao título da etapa, só depois de re-renderizar uma seção', () => {
  const foco = [];
  const el = (nome) => ({ focus: () => foco.push(nome) });
  const raiz = (invalido) => ({ querySelector: (s) => (s === '[aria-invalid="true"]' ? (invalido ? el('campo') : null) : s === '[data-checkout-foco]' ? el('titulo') : null) });
  const rota = { recurso: { tipo: 'checkout' } };
  focarEtapa(raiz(true), rota, {}, 'secao');
  focarEtapa(raiz(false), rota, {}, 'secao');
  focarEtapa(raiz(true), rota, {}, 'main');
  focarEtapa(raiz(true), { recurso: { tipo: 'cart' } }, {}, 'secao');
  assert.deepEqual(foco, ['campo', 'titulo']);
});

t('a data do pedido mostra o dia no horário de Brasília (1h UTC ainda é o dia anterior)', async () => {
  const { estado } = finalizarPedido(comItem(), { ...DADOS_OK, entrega: 'padrao', pagamento: 'pix' }, dados, new Date('2026-12-08T01:00:00Z'));
  assert.equal(estado.pedidos[0].criado_em, '2026-12-08T01:00:00.000Z', 'o dado guardado segue em UTC');
  const logado = { ...estado, cliente: { id: 1, email: 'a@b.co', first_name: 'Ana', last_name: '', addresses: [] } };
  const html = await motor.renderizarTemplate(req('customers/account', { tipo: 'account' }, logado));
  assert.match(html, /07\/12\/2026/);
  const tarde = finalizarPedido(comItem(), { ...DADOS_OK, entrega: 'padrao', pagamento: 'pix' }, dados, new Date('2026-12-08T15:00:00Z'));
  const html2 = await motor.renderizarTemplate(req('customers/account', { tipo: 'account' }, { ...tarde.estado, cliente: logado.cliente }));
  assert.match(html2, /08\/12\/2026/);
});
