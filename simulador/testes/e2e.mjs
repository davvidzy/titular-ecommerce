// Roteiro de ponta a ponta no Chrome, em 390px e 1440px, contra simulador/dist servido como na Hostinger.
// Uso: npm run build && npm run e2e. Sai com código 1 se um passo falhar ou se aparecer erro no console.
import puppeteer from 'puppeteer-core';
import path from 'node:path';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { servir } from './servidor.mjs';
import { CHROME } from './captura.mjs';

const aqui = path.dirname(fileURLToPath(import.meta.url));
const dist = path.resolve(aqui, '../dist');
if (!existsSync(path.join(dist, 'index.html'))) { console.error('Rode "npm run build" antes: simulador/dist não existe.'); process.exit(1); }

const TELAS = [{ nome: 'celular 390px', largura: 390, altura: 844 }, { nome: 'desktop 1440px', largura: 1440, altura: 900 }];
const CLUBE = 'barcelona';
const FILTRO_RETRO = `/collections/${CLUBE}?filter.p.m.titular.versao=${encodeURIComponent('Retrô')}`;
const falhas = [];
let total = 0;

function afirmar(cond, msg) { if (!cond) throw new Error(msg); }
const pausa = (ms) => new Promise((r) => setTimeout(r, ms));

async function esperar(page, fn, arg, msg, timeout = 8000) {
  try { await page.waitForFunction(fn, { timeout }, arg); } catch {
    const visto = await page.evaluate(() => `${location.pathname} · ${document.body.innerText.replace(/\s+/g, ' ').slice(0, 160)}`).catch(() => '?');
    throw new Error(`Tempo esgotado: ${msg} (página: ${visto})`);
  }
}

async function ir(page, base, caminho) {
  await page.goto(base + caminho, { waitUntil: 'networkidle0' });
  await pausa(250);
}

/** Clica via DOM (vale para links escondidos no menu do celular) e espera a navegação completa. */
async function clicarEIr(page, seletor) {
  await Promise.all([page.waitForNavigation({ waitUntil: 'networkidle0' }), page.evaluate((s) => document.querySelector(s).click(), seletor)]);
  await pausa(150);
}

async function digitar(page, seletor, valor) {
  await page.$eval(seletor, (el) => { el.value = ''; });
  await page.type(seletor, valor);
}

const caminho = (page) => new URL(page.url()).pathname;
const texto = (page, sel = 'body') => page.$eval(sel, (el) => el.innerText);

async function roteiro(page, base) {
  const passo = async (nome, fn) => {
    try { await fn(); console.log(`ok    ${nome}`); total += 1; } catch (e) { console.log(`FALHA ${nome}: ${e.message}`); falhas.push(`${nome}: ${e.message}`); throw e; }
  };

  await passo('home mostra o cabeçalho por cima do destaque e nenhuma faixa de loja fictícia', async () => {
    await ir(page, base, '/');
    afirmar(!/Loja fictícia/i.test(await texto(page)), 'a faixa de loja fictícia não devia aparecer');
    const coberto = await page.evaluate(() => {
      const cab = document.querySelector('header');
      const alvos = [...cab.querySelectorAll('a, button')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; });
      if (!alvos.length) return 'cabeçalho sem links visíveis';
      const r = alvos[0].getBoundingClientRect();
      const topo = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      return cab.contains(topo) ? '' : `cabeçalho coberto por ${topo?.className}`;
    });
    afirmar(!coberto, coberto);
  });

  await passo('home leva à coleção do clube', async () => {
    await clicarEIr(page, `a[href="/collections/${CLUBE}"]`);
    afirmar(caminho(page) === `/collections/${CLUBE}`, `foi para ${caminho(page)}`);
    afirmar((await page.$$('a[href^="/products/"]')).length >= 2, 'a coleção devia listar 2 ou mais camisas');
  });

  await passo('filtro de versão deixa só a camisa retrô e sobrevive ao F5', async () => {
    await ir(page, base, FILTRO_RETRO);
    const contar = () => page.evaluate(() => new Set([...document.querySelectorAll('main a[href^="/products/"]')].map((a) => a.getAttribute('href'))).size);
    afirmar((await contar()) === 1, `esperava 1 camisa com o filtro, veio ${await contar()}`);
    await page.reload({ waitUntil: 'networkidle0' });
    await pausa(300);
    afirmar((await contar()) === 1, 'depois do F5 a lista voltou sem filtro');
    afirmar(new URL(page.url()).search.includes('filter.p.m.titular.versao'), 'o F5 perdeu o filtro da URL');
  });

  await passo('abre o produto, escolhe o tamanho e adiciona ao carrinho', async () => {
    await clicarEIr(page, 'main a[href^="/products/"]');
    afirmar(caminho(page).startsWith('/products/'), `foi para ${caminho(page)}`);
    await page.evaluate(() => {
      const rotulo = [...document.querySelectorAll('.size-picker__label')].find((l) => !l.classList.contains('is-sold-out'));
      rotulo.click();
    });
    await pausa(200);
    await page.evaluate(() => document.querySelector('.product__add-to-cart').click());
    await esperar(page, () => document.querySelectorAll('[data-line-key]').length === 1, null, 'a gaveta mostrar 1 item');
  });

  await passo('gaveta aceita o cupom TITULAR10', async () => {
    await page.evaluate(() => { document.querySelector('#CartDiscount').scrollIntoView(); });
    await digitar(page, '#CartDiscount', 'TITULAR10');
    await page.evaluate(() => document.querySelector('[data-cart-discount] button[type="submit"]').click());
    await esperar(page, () => /TITULAR10/i.test(document.querySelector('.cart-drawer')?.innerText || ''), null, 'o cupom aparecer na gaveta');
  });

  await passo('Finalizar compra leva ao checkout', async () => {
    await Promise.all([
      page.waitForFunction(() => location.pathname === '/checkout', { timeout: 8000 }),
      page.evaluate(() => document.querySelector('button[name="checkout"]').click())
    ]);
    await esperar(page, () => document.querySelector('[data-sim-form="checkout_dados"]'), null, 'o passo de dados aparecer');
  });

  await passo('passo 1: dados inválidos mostram erro e válidos avançam', async () => {
    await page.evaluate(() => document.querySelector('[data-sim-form="checkout_dados"] button[type="submit"]').click());
    await esperar(page, () => document.querySelector('[role="alert"]'), null, 'o erro de campo aparecer');
    await digitar(page, '[name="email"]', 'ana@exemplo.com');
    await digitar(page, '[name="nome"]', 'Ana Souza');
    await digitar(page, '[name="cep"]', '01310-100');
    await digitar(page, '[name="endereco"]', 'Avenida Paulista, 1000');
    await digitar(page, '[name="cidade"]', 'São Paulo');
    await page.select('select[name="uf"]', 'SP');
    await page.evaluate(() => document.querySelector('[data-sim-form="checkout_dados"] button[type="submit"]').click());
    await esperar(page, () => document.querySelector('[data-sim-form="checkout_entrega"]'), null, 'o passo de entrega aparecer');
  });

  await passo('passo 2: entrega mostra prazo e preço e avança', async () => {
    afirmar(/dias úteis/.test(await texto(page, 'main')), 'sem prazo em dias úteis');
    await page.evaluate(() => document.querySelector('input[name="entrega"]').click());
    await page.evaluate(() => document.querySelector('[data-sim-form="checkout_entrega"] button[type="submit"]').click());
    await esperar(page, () => document.querySelector('[data-sim-form="checkout_pagamento"]'), null, 'o passo de pagamento aparecer');
  });

  await passo('passo 3: Pix finaliza o pedido #TIT-1001', async () => {
    await page.evaluate(() => document.querySelector('#Pagamento-pix').click());
    await page.evaluate(() => document.querySelector('[data-sim-form="checkout_pagamento"] button[type="submit"]').click());
    await esperar(page, () => location.pathname === '/checkout/confirmado', null, 'a página de pedido confirmado');
    await esperar(page, () => /#TIT-1001/.test(document.body.innerText), null, 'o número #TIT-1001 aparecer');
  });

  await passo('nenhum dado de cartão ou senha fica no navegador', async () => {
    const guardado = await page.evaluate(() => JSON.stringify({ ...localStorage }));
    afirmar(!/cartao_|cvv|password|senha/i.test(guardado), 'o localStorage tem campo sensível');
  });

  await passo('Criar conta leva ao cadastro e a conta lista o pedido', async () => {
    await clicarEIr(page, 'a[href="/account/register"]');
    await digitar(page, '[name="customer[first_name]"]', 'Ana');
    await digitar(page, '[name="customer[email]"]', 'ana@exemplo.com');
    await digitar(page, '[name="customer[password]"]', 'senha-de-teste-123');
    await page.evaluate(() => document.querySelector('#RegisterEmail').form.querySelector('button').click());
    await esperar(page, () => location.pathname === '/account', null, 'abrir /account depois do cadastro');
    await esperar(page, () => /#TIT-1001/.test(document.body.innerText), null, 'Meus pedidos listar #TIT-1001');
  });

  await passo('pedido inexistente mostra "Pedido não encontrado"', async () => {
    await ir(page, base, '/account/orders/TIT-9999');
    await esperar(page, () => /Pedido não encontrado/i.test(document.body.innerText), null, 'a mensagem de pedido não encontrado');
  });

  await passo('limpar o localStorage no meio do fluxo não quebra o checkout', async () => {
    await ir(page, base, '/');
    await page.evaluate(() => localStorage.clear());
    await ir(page, base, '/checkout');
    await esperar(page, () => location.pathname === '/cart', null, '/checkout vazio voltar para /cart');
    await ir(page, base, '/checkout/confirmado');
    await esperar(page, () => location.pathname !== '/checkout/confirmado', null, 'confirmação sem pedido sair da página');
  });

}

const { porta, fechar } = await servir(dist);
const base = `http://localhost:${porta}`;
const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox'] });
try {
  for (const tela of TELAS) {
    const ctx = await browser.createBrowserContext();
    const page = await ctx.newPage();
    const erros = [];
    page.on('console', (m) => { if (m.type() === 'error') erros.push(m.text()); });
    page.on('pageerror', (e) => erros.push(String(e)));
    await page.setViewport({ width: tela.largura, height: tela.altura });
    console.log(`\n== ${tela.nome} ==`);
    try { await roteiro(page, base); } catch { /* a falha já foi registrada pelo passo */ }
    if (erros.length) { for (const e of erros) falhas.push(`${tela.nome}: erro no console: ${e}`); console.log(`erros no console:\n${erros.join('\n')}`); }
    await ctx.close();
  }
} finally {
  await browser.close();
  await fechar();
}

if (falhas.length) { console.error(`\n${falhas.length} falha(s):\n- ${falhas.join('\n- ')}`); process.exit(1); }
console.log(`\ne2e ok: ${total} passos nas duas telas, sem erro no console.`);
