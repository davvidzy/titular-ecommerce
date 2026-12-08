// Carrinho simulado: imita /cart.js, /cart/add.js, /cart/change.js, /cart/update.js e /cart/clear.js da Shopify.
// Os tratadores de regra são funções puras: (corpo, estado, dados) => { status, json, estado }.
import { montarCarrinho, acharVariante, chaveLinha } from '../engine/objetos.mjs';

const clonar = (o) => JSON.parse(JSON.stringify(o));
const SECAO = 'cart-drawer';

/** Carrinho no formato do cart.js da Shopify (JSON puro: imagem em URL, moeda em texto). */
export function jsonCarrinho(estado, dados) {
  const c = montarCarrinho(estado, dados);
  const url = (img) => (img && (img.src || img.url)) || null;
  return {
    ...c,
    currency: 'BRL',
    items: c.items.map((i) => ({ ...i, image: url(i.image), featured_image: i.featured_image ? { url: url(i.featured_image), alt: i.featured_image.alt } : null })),
    discount_codes: (estado.carrinho.cupom ? [{ code: estado.carrinho.cupom, applicable: c.total_discount > 0 }] : [])
  };
}

const erro422 = (estado, description) => ({ status: 422, json: { status: 422, message: 'Cart Error', description }, estado });
const naoAchou = (estado) => ({ status: 404, json: { status: 404, message: 'Not Found', description: 'Produto não encontrado.' }, estado });

function propriedadesLimpas(p) {
  const out = {};
  if (p && typeof p === 'object' && !Array.isArray(p)) {
    for (const [k, v] of Object.entries(p)) if (v !== '' && v !== null && v !== undefined) out[k] = String(v);
  }
  return out;
}

const inteiro = (v) => (typeof v === 'number' || (typeof v === 'string' && v.trim() !== '') ? Number(v) : NaN);
const noCarrinho = (estado, variantId, ignorarChave) =>
  estado.carrinho.itens.reduce((s, l) => s + (l.variant_id === variantId && chaveLinha(l.variant_id, l.propriedades) !== ignorarChave ? l.quantidade : 0), 0);

/** Confere estoque: devolve a mensagem de erro ou null. `outras` = unidades da mesma variante em outras linhas. */
function checarEstoque({ produto, variante }, quantidade, outras) {
  if (variante.inventory_quantity <= 0) return `Esgotado: ${produto.title} - ${variante.title}.`;
  if (outras + quantidade > variante.inventory_quantity) return `Todos os ${variante.inventory_quantity} de ${produto.title} estão no seu carrinho.`;
  return null;
}

/** POST /cart/add.js: `id`/`quantity`/`properties`, ou `items: [...]`. */
export function adicionar(corpo, estadoAtual, dados) {
  const pedidos = Array.isArray(corpo?.items) ? corpo.items : [corpo || {}];
  const estado = clonar(estadoAtual);
  const adicionados = [];
  for (const p of pedidos) {
    const id = inteiro(p.id);
    const qtd = p.quantity === undefined || p.quantity === '' ? 1 : inteiro(p.quantity);
    if (!Number.isInteger(id)) return erro422(estadoAtual, 'Informe a variante (id) a adicionar.');
    if (!Number.isInteger(qtd) || qtd < 1) return erro422(estadoAtual, 'A quantidade precisa ser um número maior que zero.');
    const achado = acharVariante(dados, id);
    if (!achado) return naoAchou(estadoAtual);
    const props = propriedadesLimpas(p.properties);
    const chave = chaveLinha(id, props);
    const msg = checarEstoque(achado, qtd, noCarrinho(estado, id));
    if (msg) return erro422(estadoAtual, msg);
    const linha = estado.carrinho.itens.find((l) => chaveLinha(l.variant_id, l.propriedades) === chave);
    if (linha) linha.quantidade += qtd; else estado.carrinho.itens.push({ variant_id: id, quantidade: qtd, propriedades: props });
    adicionados.push(chave);
  }
  const cart = jsonCarrinho(estado, dados);
  const itens = adicionados.map((k) => cart.items.find((i) => i.key === k));
  return { status: 200, json: Array.isArray(corpo?.items) ? { items: itens } : itens[0], estado };
}

/** Acha o índice da linha por `line` (1-based) ou `id` (chave "<variante>:<hash>" ou id da variante). */
function indiceDaLinha(corpo, estado) {
  const itens = estado.carrinho.itens;
  if (corpo.line !== undefined) return Number(corpo.line) - 1;
  const id = String(corpo.id ?? '');
  const porChave = itens.findIndex((l) => chaveLinha(l.variant_id, l.propriedades) === id);
  if (porChave >= 0) return porChave;
  return itens.findIndex((l) => String(l.variant_id) === id);
}

function aplicarQuantidade(estado, indice, qtd, dados) {
  const linha = estado.carrinho.itens[indice];
  if (!linha) return null; // linha inexistente: carrinho fica igual
  if (qtd === 0) { estado.carrinho.itens.splice(indice, 1); return null; }
  const achado = acharVariante(dados, linha.variant_id);
  if (achado) {
    const msg = checarEstoque(achado, qtd, noCarrinho(estado, linha.variant_id, chaveLinha(linha.variant_id, linha.propriedades)));
    if (msg) return msg;
  }
  linha.quantidade = qtd;
  return null;
}

/** POST /cart/change.js: `id` (chave) ou `line`, e `quantity` (0 remove). */
export function alterar(corpo, estadoAtual, dados) {
  const qtd = inteiro(corpo?.quantity);
  if (!Number.isInteger(qtd) || qtd < 0) return erro422(estadoAtual, 'A quantidade precisa ser um número maior ou igual a zero.');
  const estado = clonar(estadoAtual);
  const msg = aplicarQuantidade(estado, indiceDaLinha(corpo, estado), qtd, dados);
  if (msg) return erro422(estadoAtual, msg);
  return { status: 200, json: jsonCarrinho(estado, dados), estado };
}

/** POST /cart/update.js: `updates` (lista por posição ou objeto por chave/id), `note`, `discount`. */
export function atualizar(corpo, estadoAtual, dados) {
  const estado = clonar(estadoAtual);
  const ups = corpo?.updates;
  if (ups !== undefined && ups !== null) {
    // Posições e chaves se referem ao carrinho como estava antes das mudanças.
    const base = clonar(estado.carrinho.itens);
    const pares = Array.isArray(ups)
      ? ups.map((q, i) => [i, q])
      : Object.entries(ups).map(([k, q]) => [base.findIndex((l) => chaveLinha(l.variant_id, l.propriedades) === k || String(l.variant_id) === k), q]);
    const remover = [];
    for (const [i, q] of pares) {
      const qtd = inteiro(q);
      if (!Number.isInteger(qtd) || qtd < 0) return erro422(estadoAtual, 'A quantidade precisa ser um número maior ou igual a zero.');
      const linha = estado.carrinho.itens[i];
      if (!linha) continue;
      if (qtd === 0) { remover.push(linha); continue; }
      const msg = aplicarQuantidade(estado, i, qtd, dados);
      if (msg) return erro422(estadoAtual, msg);
    }
    estado.carrinho.itens = estado.carrinho.itens.filter((l) => !remover.includes(l));
  }
  if (typeof corpo?.note === 'string') estado.carrinho.nota = corpo.note;
  if (typeof corpo?.discount === 'string') {
    const codigo = corpo.discount.trim().toUpperCase();
    // Código que não existe é ignorado, como na Shopify: o carrinho segue sem desconto.
    estado.carrinho.cupom = dados.cupons.some((c) => c.codigo === codigo) ? codigo : null;
  }
  return { status: 200, json: jsonCarrinho(estado, dados), estado };
}

export function limpar(_corpo, estadoAtual, dados) {
  const estado = clonar(estadoAtual);
  estado.carrinho = { itens: [], cupom: null, nota: '' };
  return { status: 200, json: jsonCarrinho(estado, dados), estado };
}

/** Se o pedido trouxe `sections=cart-drawer`, junta o HTML novo da gaveta à resposta (só em sucesso). */
export async function comSecoes(resp, corpo, ctx) {
  const pedidas = String(corpo?.sections ?? '').split(',').map((s) => s.trim());
  if (resp.status !== 200 || !pedidas.includes(SECAO)) return resp;
  const html = await ctx.motor.renderizarSecao(SECAO, {
    template: 'cart', url: String(corpo.sections_url || ctx.url?.pathname || '/'), query: {}, estado: resp.estado
  });
  return { ...resp, json: { ...resp.json, sections: { [SECAO]: html } } };
}

const escrever = (fn) => async (ctx) => comSecoes(fn(ctx.corpo, ctx.estado, ctx.dados), ctx.corpo, ctx);

export const rotasCarrinho = [
  { metodo: 'GET', caminho: '/cart.js', handler: async (ctx) => ({ status: 200, json: jsonCarrinho(ctx.estado, ctx.dados) }) },
  { metodo: 'POST', caminho: '/cart/add.js', handler: escrever(adicionar) },
  { metodo: 'POST', caminho: '/cart/change.js', handler: escrever(alterar) },
  { metodo: 'POST', caminho: '/cart/update.js', handler: escrever(atualizar) },
  { metodo: 'POST', caminho: '/cart/clear.js', handler: escrever(limpar) }
];

/** Página /discount/<código>?redirect=...: aplica o cupom (se existir) e segue para um caminho do próprio site. */
export function guardaDeDesconto(rota, estado, janela, ctx) {
  if (rota.recurso?.tipo !== 'discount') return null;
  const codigo = decodeURIComponent(janela.location.pathname.split('/').filter(Boolean).pop() || '').trim().toUpperCase();
  const destino = new URLSearchParams(janela.location.search).get('redirect') || '/';
  const seguro = /^\/(?![/\\])/.test(destino) ? destino : '/';
  const cupom = ctx.dados.cupons.some((c) => c.codigo === codigo) ? codigo : null;
  return { estado: { ...estado, carrinho: { ...estado.carrinho, cupom: cupom ?? estado.carrinho.cupom } }, redirect: seguro };
}
