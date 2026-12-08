import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { carregarDados } from '../construir.mjs';
import { fonteDisco } from '../engine/fonte.mjs';
import { criarMotorDaLoja, estadoVazio } from '../engine/loja.mjs';
import { entrar, cadastrar, sair, adicionarEndereco, recuperar, contato, assinarNovidades, guardaDeConta, ligarOferta } from '../runtime/conta.mjs';

const aqui = path.dirname(fileURLToPath(import.meta.url));
const raizTema = path.resolve(aqui, '../..');
const dadosDir = path.join(aqui, '../dados/saida');
const pronto = existsSync(path.join(dadosDir, 'produtos.json'));
let dados; let motor;

before(async () => {
  if (!pronto) return;
  dados = carregarDados(dadosDir);
  const conteudo = JSON.parse(readFileSync(path.join(aqui, '../dados/conteudo.json'), 'utf8'));
  motor = await criarMotorDaLoja({ fonte: fonteDisco(raizTema), dados, conteudo });
});

const t = (nome, fn) => test(nome, (c) => (pronto ? fn() : c.skip('rode: node dados/gerar.mjs')));
const comCarrinho = () => ({ ...estadoVazio(), carrinho: { itens: [{ variant_id: 4001, quantidade: 2, propriedades: {} }], cupom: 'TITULAR10', nota: '' } });
const logado = () => ({ ...comCarrinho(), cliente: { id: 1, email: 'ana@exemplo.com', first_name: 'Ana', last_name: '', addresses: [] } });

t('login com e-mail válido cria o cliente; o nome vem da parte antes do @', () => {
  const r = entrar({ customer: { email: ' maria.silva@exemplo.com ', password: 'qualquer' } }, estadoVazio(), dados);
  assert.equal(r.redirect, '/account');
  assert.equal(r.estado.cliente.email, 'maria.silva@exemplo.com');
  assert.equal(r.estado.cliente.first_name, 'Maria');
});

t('login com campo vazio ou e-mail sem @ devolve erros e não cria sessão', () => {
  for (const customer of [{ email: '', password: 'x' }, { email: 'a@b.c', password: '' }, { email: 'sem-arroba', password: 'x' }, undefined]) {
    const r = entrar({ customer }, estadoVazio(), dados);
    assert.equal(r.redirect, undefined);
    assert.equal(r.estado, undefined);
    assert.equal(r.formState.tipo, 'customer_login');
    assert.ok(Object.values(r.formState.errors.messages).join(' ').length > 5);
  }
});

t('a senha nunca é guardada (login e cadastro)', () => {
  const a = entrar({ customer: { email: 'a@b.co', password: 'segredo-123' } }, estadoVazio(), dados);
  assert.doesNotMatch(JSON.stringify(a.estado), /segredo-123/);
  const c = cadastrar({ customer: { first_name: 'Beto', email: 'beto@b.co', password: 'outra-senha-9' } }, estadoVazio(), dados);
  assert.doesNotMatch(JSON.stringify(c), /outra-senha-9/);
});

t('cadastro guarda nome e e-mail; sem e-mail ou senha dá erro', () => {
  const r = cadastrar({ customer: { first_name: 'Beto', email: 'beto@b.co', password: 'x' } }, estadoVazio(), dados);
  assert.equal(r.estado.cliente.first_name, 'Beto');
  assert.equal(r.estado.cliente.email, 'beto@b.co');
  assert.equal(r.redirect, '/account');
  assert.equal(cadastrar({ customer: { email: '', password: 'x' } }, estadoVazio(), dados).formState.tipo, 'create_customer');
  assert.ok(cadastrar({ customer: { email: 'a@b.co', password: '' } }, estadoVazio(), dados).formState.errors);
});

t('entrar de novo com o mesmo e-mail mantém endereços e pedidos', () => {
  const antes = { ...logado(), pedidos: [{ name: '#TIT-1001' }] };
  antes.cliente.addresses = [{ id: 1, address1: 'Rua A' }];
  const r = entrar({ customer: { email: 'ana@exemplo.com', password: 'x' } }, antes, dados);
  assert.equal(r.estado.cliente.addresses.length, 1);
  assert.equal(r.estado.pedidos.length, 1);
});

t('logout zera o cliente e mantém carrinho e pedidos', () => {
  const r = sair({}, { ...logado(), pedidos: [{ name: '#TIT-1001' }] }, dados);
  assert.equal(r.estado.cliente, null);
  assert.equal(r.estado.carrinho.itens.length, 1);
  assert.equal(r.estado.carrinho.cupom, 'TITULAR10');
  assert.equal(r.estado.pedidos.length, 1);
});

t('endereço novo entra na lista; sem logradouro dá erro; sem sessão manda para o login', () => {
  const r = adicionarEndereco({ address: { first_name: 'Ana', zip: '01001-000', address1: 'Rua A, 10', city: 'São Paulo', country: 'Brazil' } }, logado(), dados);
  assert.equal(r.estado.cliente.addresses.length, 1);
  assert.equal(r.estado.cliente.addresses[0].city, 'São Paulo');
  assert.equal(r.redirect, '/account/addresses');
  assert.ok(adicionarEndereco({ address: { address1: '  ' } }, logado(), dados).formState.errors);
  assert.equal(adicionarEndereco({ address: { address1: 'x' } }, estadoVazio(), dados).redirect, '/account/login');
});

t('recuperar senha mostra confirmação; sem e-mail dá erro', () => {
  const r = recuperar({ email: 'a@b.co' }, estadoVazio(), dados);
  assert.deepEqual({ tipo: r.formState.tipo, ok: r.formState.posted_successfully }, { tipo: 'recover_customer_password', ok: true });
  assert.ok(recuperar({ email: '' }, estadoVazio(), dados).formState.errors);
});

t('contato e novidades simulam envio; e-mail inválido na newsletter volta com erro e o valor digitado', () => {
  const ok = contato({ contact: { email: 'a@b.co', body: 'Oi' }, form_type: 'contact' }, estadoVazio(), dados, { id: 'ContactForm' });
  assert.equal(ok.formState.posted_successfully, true);
  assert.equal(ok.formState.id, 'ContactForm');
  assert.equal(assinarNovidades({ contact: { email: 'a@b.co' } }, estadoVazio(), dados).formState.posted_successfully, true);
  const ruim = assinarNovidades({ contact: { email: 'xx' } }, estadoVazio(), dados);
  assert.ok(ruim.formState.errors.messages.email);
  assert.equal(ruim.formState.values.email, 'xx');
  assert.equal(ruim.estado, undefined);
});

t('guarda de rota: /account sem sessão vai para o login; login com sessão vai para a conta', () => {
  const rota = (tipo, extra = {}) => ({ recurso: { tipo, ...extra } });
  assert.equal(guardaDeConta(rota('account'), estadoVazio()).redirect, '/account/login');
  assert.equal(guardaDeConta(rota('addresses'), estadoVazio()).redirect, '/account/login');
  assert.equal(guardaDeConta(rota('order', { numero: 'TIT-1' }), estadoVazio()).redirect, '/account/login');
  assert.equal(guardaDeConta(rota('login'), logado()).redirect, '/account');
  assert.equal(guardaDeConta(rota('register'), logado()).redirect, '/account');
  assert.equal(guardaDeConta(rota('account'), logado()), null);
  assert.equal(guardaDeConta(rota('collection'), estadoVazio()), null);
});

t('/account/logout limpa a sessão e volta para a loja', () => {
  const r = guardaDeConta({ recurso: { tipo: 'logout' } }, logado());
  assert.equal(r.redirect, '/');
  assert.equal(r.estado.cliente, null);
  assert.equal(r.estado.carrinho.itens.length, 1);
});

t('pedido que não existe mostra "Pedido não encontrado" com link para a conta; HTML do número é escapado', () => {
  const r = guardaDeConta({ recurso: { tipo: 'order', numero: 'TIT-9999' } }, logado());
  assert.match(r.main, /Pedido não encontrado/);
  assert.match(r.main, /href="\/account"/);
  assert.match(r.main, /TIT-9999/);
  const xss = guardaDeConta({ recurso: { tipo: 'order', numero: '<img src=x>' } }, logado());
  assert.doesNotMatch(xss.main, /<img src=x/);
  const existe = { ...logado(), pedidos: [{ name: '#TIT-1001' }] };
  assert.equal(guardaDeConta({ recurso: { tipo: 'order', numero: 'TIT-1001' } }, existe), null);
});

t('páginas de conta renderizam: login mostra o campo de senha; pedido mostra #TIT-1001', async () => {
  const req = (template, recurso, estado) => ({ template, url: '/x', query: {}, recurso, titulo: '', estado });
  const login = await motor.renderizarTemplate(req('customers/login', { tipo: 'login' }, estadoVazio()));
  assert.match(login, /name="customer\[password\]"/);
  const pedido = {
    numero: 1001, name: '#TIT-1001', criado_em: '2026-12-07T12:00:00Z', email: 'ana@exemplo.com', total: 27990, subtotal: 27990, frete: 0, desconto: 0,
    itens: [{ variant_id: 4001, quantidade: 1, preco: 27990, propriedades: {} }], endereco: null
  };
  const estado = { ...logado(), pedidos: [pedido] };
  const html = await motor.renderizarTemplate(req('customers/order', { tipo: 'order', numero: 'TIT-1001' }, estado));
  assert.match(html, /#TIT-1001/);
  const conta = await motor.renderizarTemplate(req('customers/account', { tipo: 'account' }, estado));
  assert.match(conta, /href="\/account\/orders\/TIT-1001"/);
  assert.doesNotMatch(conta + html + login, /Liquid error|Translation missing|undefined|NaN/);
});

t('pop-up de oferta inscrito: marca como inscrito e o botão de copiar copia o cupom', async () => {
  const guardado = {}; const copiados = [];
  let aoClicar;
  const botao = { getAttribute: () => 'Copiado', set textContent(v) { this.texto = v; }, addEventListener: (_e, fn) => { aoClicar = fn; } };
  const popup = {
    querySelector: (s) => (s === '[data-offer-copy]' ? botao : s === '[data-offer-code]' ? { textContent: ' TITULAR10 ' } : null)
  };
  const raiz = { querySelector: (s) => (s === '[data-offer-popup][data-offer-subscribed]' ? popup : null) };
  const janela = { localStorage: { setItem: (k, v) => { guardado[k] = v; } }, navigator: { clipboard: { writeText: async (c) => { copiados.push(c); } } } };
  ligarOferta(raiz, { recurso: { tipo: 'product' } }, janela);
  assert.deepEqual(JSON.parse(guardado['titular-offer']), { subscribed: true });
  aoClicar();
  await new Promise((r) => setTimeout(r, 5));
  assert.deepEqual(copiados, ['TITULAR10']);
  assert.equal(botao.texto, 'Copiado');
  assert.doesNotThrow(() => ligarOferta({ querySelector: () => null }, {}, janela));
});
