// Checkout simulado: três passos (dados, entrega, pagamento), pedido confirmado e regras de frete.
// Nada é cobrado nem enviado. Dados de cartão são lidos só para conferir que não estão vazios e descartados:
// o pedido guarda apenas o tipo de pagamento ('pix' ou 'cartao').
import { montarCarrinho, montarPedido } from '../engine/objetos.mjs';

export const PASSOS = ['dados', 'entrega', 'pagamento'];
export const ENTREGAS = ['padrao', 'expresso'];
export const CAMPOS_DADOS = ['email', 'nome', 'telefone', 'cep', 'endereco', 'complemento', 'cidade', 'uf'];
export const UFS = ['AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG', 'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO'];

// Dias úteis [mínimo, máximo] por região: os mesmos valores do bloco "Prazo por CEP" de sections/main-product.liquid
// (um teste confere). A região vem do primeiro dígito do CEP, como em assets/produto.js.
export const REGIOES = { sudeste: [3, 5], sul: [4, 6], 'centro-oeste': [5, 8], nordeste: [6, 9], norte: [8, 12] };
const POR_DIGITO = { 0: 'sudeste', 1: 'sudeste', 2: 'sudeste', 3: 'sudeste', 4: 'nordeste', 5: 'nordeste', 6: 'norte', 7: 'centro-oeste', 8: 'sul', 9: 'sul' };
// Frete padrão por região, em centavos. O expresso custa o dobro e chega na metade do prazo.
export const PRECO_PADRAO = { sudeste: 1990, sul: 2490, 'centro-oeste': 2990, nordeste: 3490, norte: 3990 };

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const texto = (v) => (typeof v === 'string' ? v.trim() : '');
const soDigitos = (v) => String(v ?? '').replace(/\D/g, '');

export function regiaoDoCep(cep) {
  const d = soDigitos(cep);
  return d.length === 8 ? POR_DIGITO[d[0]] : null;
}

/** Valida um passo. Devolve { ok, erros: { campo: mensagem } }. Número de cartão: só confere que não está vazio. */
export function validarPasso(passo, campos = {}) {
  const erros = {};
  const c = (n) => texto(campos[n]);
  if (passo === 'dados') {
    if (!EMAIL.test(c('email'))) erros.email = 'Informe um e-mail válido.';
    if (!c('nome')) erros.nome = 'Informe seu nome.';
    if (soDigitos(c('cep')).length !== 8) erros.cep = 'O CEP tem 8 dígitos.';
    if (!c('endereco')) erros.endereco = 'Informe a rua e o número.';
    if (!c('cidade')) erros.cidade = 'Informe a cidade.';
    if (!UFS.includes(c('uf').toUpperCase())) erros.uf = 'Escolha o estado.';
  } else if (passo === 'entrega') {
    if (!ENTREGAS.includes(c('entrega'))) erros.entrega = 'Escolha uma forma de entrega.';
  } else if (passo === 'pagamento') {
    const forma = c('pagamento');
    if (forma !== 'pix' && forma !== 'cartao') erros.pagamento = 'Escolha Pix ou cartão.';
    if (forma === 'cartao') {
      if (!c('cartao_numero')) erros.cartao_numero = 'Preencha o número do cartão.';
      if (!c('cartao_nome')) erros.cartao_nome = 'Preencha o nome impresso no cartão.';
      if (!c('cartao_validade')) erros.cartao_validade = 'Preencha a validade.';
      if (!c('cartao_cvv')) erros.cartao_cvv = 'Preencha o código de segurança.';
    }
  }
  return { ok: Object.keys(erros).length === 0, erros };
}

/**
 * Opções de entrega para um CEP, da mais barata para a mais cara.
 * `limiteGratis` em reais (setting free_shipping_threshold; 0 desliga). `preparo` = dias de preparo do produto.
 */
export function opcoesDeFrete(cep, subtotal, { limiteGratis = 0, preparo = 0 } = {}) {
  const regiao = regiaoDoCep(cep);
  if (!regiao) return [];
  const [min, max] = REGIOES[regiao];
  const gratis = limiteGratis > 0 && subtotal >= limiteGratis * 100;
  const base = PRECO_PADRAO[regiao];
  return [
    { id: 'padrao', nome: 'Padrão', prazo_min: min + preparo, prazo_dias: max + preparo, preco: gratis ? 0 : base },
    { id: 'expresso', nome: 'Expresso', prazo_min: Math.max(1, Math.ceil((min + preparo) / 2)), prazo_dias: Math.max(1, Math.ceil((max + preparo) / 2)), preco: base * 2 }
  ].sort((a, b) => a.preco - b.preco);
}

const preparoDoCarrinho = (cart) => cart.items.reduce((m, i) => Math.max(m, Number(i.product?.metafields?.titular?.prazo_dias?.value) || 0), 0);
const limiteGratisDe = (settings) => Number(settings?.free_shipping_threshold) || 0;

function escolherOpcao(cart, dadosEntrega, entrega, limiteGratis) {
  const opcoes = opcoesDeFrete(dadosEntrega?.cep, cart.items_subtotal_price - cart.total_discount, { limiteGratis, preparo: preparoDoCarrinho(cart) });
  return { opcoes, escolhida: opcoes.find((o) => o.id === entrega) || null };
}

/** Cria o pedido a partir do carrinho e dos campos validados, esvazia o carrinho e guarda só o tipo de pagamento. */
export function finalizarPedido(estado, campos, dados, agora = new Date(), limiteGratis = 0) {
  const cart = montarCarrinho(estado, dados);
  if (cart.items.length === 0) throw new Error('Carrinho vazio.');
  const c = (n) => texto(campos[n]);
  const { escolhida } = escolherOpcao(cart, campos, c('entrega'), limiteGratis);
  if (!escolhida) throw new Error('Entrega não escolhida.');
  const numero = (estado.pedidos || []).reduce((m, p) => Math.max(m, p.numero || 0), 1000) + 1;
  const [primeiro, ...resto] = c('nome').split(/\s+/);
  const pedido = {
    numero, name: `#TIT-${numero}`, criado_em: agora.toISOString(), email: c('email'),
    itens: cart.items.map((i) => ({ variant_id: i.variant_id, titulo: i.title, quantidade: i.quantity, preco: i.price, propriedades: i.properties })),
    subtotal: cart.items_subtotal_price, desconto: cart.total_discount, frete: escolhida.preco,
    total: cart.items_subtotal_price - cart.total_discount + escolhida.preco,
    entrega: { id: escolhida.id, nome: escolhida.nome, prazo_min: escolhida.prazo_min, prazo_dias: escolhida.prazo_dias },
    endereco: {
      first_name: primeiro || '', last_name: resto.join(' '), address1: c('endereco'), address2: c('complemento'), city: c('cidade'),
      province: c('uf').toUpperCase(), zip: soDigitos(c('cep')), country: 'Brazil', phone: c('telefone')
    },
    pagamento: c('pagamento') === 'cartao' ? 'cartao' : 'pix'
  };
  return {
    pedido,
    estado: { ...estado, carrinho: { itens: [], cupom: null, nota: '' }, pedidos: [...(estado.pedidos || []), pedido], checkout: null, ultimoPedido: numero }
  };
}

// ---------- objetos para o Liquid ----------

/** Etapa em que o cliente realmente está: nunca à frente do que já foi preenchido. */
function etapaAtual(estado) {
  const k = estado.checkout;
  if (!k || !validarPasso('dados', k.dados).ok) return 'dados';
  if (k.passo === 'dados') return 'dados';
  if (!ENTREGAS.includes(k.entrega)) return 'entrega';
  return k.passo;
}

export function montarCheckout(estado, dados, settings, formState) {
  const cart = montarCarrinho(estado, dados);
  const passo = etapaAtual(estado);
  const salvos = estado.checkout?.dados || {};
  const fs = formState && formState.tipo === 'checkout' ? formState : null;
  const { opcoes, escolhida } = escolherOpcao(cart, salvos, estado.checkout?.entrega, limiteGratisDe(settings));
  const apos = cart.items_subtotal_price - cart.total_discount;
  return {
    passo, indice: PASSOS.indexOf(passo) + 1, dados: salvos, valores: { ...salvos, ...(fs?.values || {}) }, erros: fs?.errors || {},
    entrega: escolhida ? escolhida.id : null, opcoes, escolhida, ufs: UFS,
    subtotal: cart.items_subtotal_price, desconto: cart.total_discount, frete: escolhida ? escolhida.preco : null,
    total: apos + (escolhida ? escolhida.preco : 0)
  };
}

export function montarConfirmacao(estado, dados) {
  const bruto = (estado.pedidos || []).find((p) => p.numero === estado.ultimoPedido);
  if (!bruto) return null;
  const base = montarPedido(bruto, dados);
  return {
    ...base,
    entrega_nome: bruto.entrega?.nome || '', prazo_min: bruto.entrega?.prazo_min ?? 0, prazo_max: bruto.entrega?.prazo_dias ?? 0,
    pagamento_nome: bruto.pagamento === 'cartao' ? 'Cartão' : 'Pix', tem_sessao: Boolean(estado.cliente)
  };
}

/** Globais extras das páginas de checkout (somados aos de montarGlobais). */
export function montarGlobaisCheckout(req, estado, dados, settings) {
  const tipo = req.recurso?.tipo;
  if (tipo === 'checkout') return { checkout: montarCheckout(estado, dados, settings, req.extras?.form_state) };
  if (tipo === 'confirmado') return { confirmacao: montarConfirmacao(estado, dados) };
  return {};
}

// ---------- regras de acesso ----------

export function guardaDeCheckout(rota, estado) {
  const tipo = rota.recurso?.tipo;
  if (tipo === 'checkout' && !(estado.carrinho?.itens || []).length) return { redirect: '/cart' };
  if (tipo === 'confirmado' && !(estado.pedidos || []).some((p) => p.numero === estado.ultimoPedido)) return { redirect: '/' };
  return null;
}

// ---------- tratadores de formulário ----------

const escolher = (corpo, nomes) => Object.fromEntries(nomes.map((n) => [n, texto(corpo?.[n])]));
const refazer = (estado, checkout, extra = {}) => ({ estado: { ...estado, checkout }, formState: { tipo: 'checkout', ...extra } });
const semItens = (estado) => !(estado.carrinho?.itens || []).length;
const limiteDe = (c) => limiteGratisDe(c.motor?.settings);

function passoDados(c) {
  if (semItens(c.estado)) return { redirect: '/cart' };
  const campos = escolher(c.corpo, CAMPOS_DADOS);
  const { ok, erros } = validarPasso('dados', campos);
  if (!ok) return { formState: { tipo: 'checkout', errors: erros, values: campos } };
  return refazer(c.estado, { passo: 'entrega', dados: campos, entrega: null });
}

function passoEntrega(c) {
  if (semItens(c.estado)) return { redirect: '/cart' };
  const k = c.estado.checkout;
  if (!k || !validarPasso('dados', k.dados).ok) return refazer(c.estado, { passo: 'dados', dados: k?.dados || {}, entrega: null });
  const { ok, erros } = validarPasso('entrega', c.corpo);
  if (!ok) return { formState: { tipo: 'checkout', errors: erros } };
  return refazer(c.estado, { passo: 'pagamento', dados: k.dados, entrega: texto(c.corpo.entrega) });
}

function passoPagamento(c) {
  if (semItens(c.estado)) return { redirect: '/cart' };
  const k = c.estado.checkout;
  if (!k || !validarPasso('dados', k.dados).ok) return refazer(c.estado, { passo: 'dados', dados: k?.dados || {}, entrega: null });
  if (!ENTREGAS.includes(k.entrega)) return refazer(c.estado, { passo: 'entrega', dados: k.dados, entrega: null });
  const { ok, erros } = validarPasso('pagamento', c.corpo);
  // Só o tipo de pagamento volta ao formulário: número, nome, validade e código do cartão nunca são devolvidos nem guardados.
  if (!ok) return { formState: { tipo: 'checkout', errors: erros, values: { pagamento: texto(c.corpo.pagamento) } } };
  const { estado } = finalizarPedido(c.estado, { ...k.dados, entrega: k.entrega, pagamento: texto(c.corpo.pagamento) }, c.dados, new Date(), limiteDe(c));
  return { estado, redirect: '/checkout/confirmado' };
}

/** "Alterar": só volta para uma etapa anterior à atual. */
function voltar(c) {
  const k = c.estado.checkout || { passo: 'dados', dados: {}, entrega: null };
  const atual = etapaAtual(c.estado);
  const alvo = texto(c.corpo?.passo);
  const passo = PASSOS.includes(alvo) && PASSOS.indexOf(alvo) < PASSOS.indexOf(atual) ? alvo : atual;
  return refazer(c.estado, { ...k, passo });
}

/** Formulário do carrinho (`{% form 'cart' %}`): "Finalizar compra" vai ao checkout; o resto volta ao carrinho. */
function formularioCarrinho(c) {
  const estado = typeof c.corpo?.note === 'string' ? { ...c.estado, carrinho: { ...c.estado.carrinho, nota: c.corpo.note } } : c.estado;
  return { estado, redirect: c.corpo?.checkout !== undefined ? '/checkout' : '/cart' };
}

export const formulariosCheckout = {
  checkout_dados: passoDados,
  checkout_entrega: passoEntrega,
  checkout_pagamento: passoPagamento,
  checkout_voltar: voltar,
  cart: formularioCarrinho
};

/** Depois de trocar de etapa, leva o foco ao primeiro campo com erro ou ao título da nova etapa (leitor de tela e teclado). */
export function focarEtapa(raiz, rota, _janela, origem) {
  if (rota.recurso?.tipo !== 'checkout' || origem !== 'secao') return;
  const alvo = raiz.querySelector('[aria-invalid="true"]') || raiz.querySelector('[data-checkout-foco]');
  if (alvo && alvo.focus) alvo.focus();
}
