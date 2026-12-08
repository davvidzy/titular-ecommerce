// Objetos Liquid da Shopify (product, collection, cart, search, shop, routes...), montados a partir dos JSONs de dados.
import { handleize, esc } from './filtros.mjs';

export const semAcento = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const lista = (q, k) => (q && q[k] !== undefined ? [].concat(q[k]).filter((v) => v !== '') : []);

// ---------- memória por conjunto de dados ----------
const memos = new WeakMap();
function memo(dados) {
  if (!memos.has(dados)) memos.set(dados, { produtos: new Map(), colecoes: new Map(), indice: null });
  return memos.get(dados);
}

/** Propriedade que não entra em JSON (evita ciclo produto → variante → produto). */
function oculta(obj, nome, fn) {
  Object.defineProperty(obj, nome, { get: fn, enumerable: false, configurable: true });
  return obj;
}

function indice(dados) {
  const m = memo(dados);
  if (!m.indice) {
    m.indice = {
      produtoPorHandle: new Map(dados.produtos.map((p) => [p.handle, p])),
      produtoPorVariante: new Map(dados.produtos.flatMap((p) => p.variantes.map((v) => [v.id, p]))),
      produtoPorId: new Map(dados.produtos.map((p) => [p.id, p])),
      colecaoPorHandle: new Map(dados.colecoes.map((c) => [c.handle, c]))
    };
  }
  return m.indice;
}

// ---------- imagens e mídia ----------
export function montarImagem(i, id = 0) {
  if (!i) return null;
  return {
    id,
    nome: i.nome,
    alt: i.alt || '',
    width: i.largura,
    height: i.altura,
    aspect_ratio: i.largura / i.altura,
    src: `/imagens/${i.nome}-${Math.min(1024, i.largura)}.webp`
  };
}

// ---------- produto ----------
export function montarProduto(p, dados) {
  const m = memo(dados);
  if (m.produtos.has(p.handle)) return m.produtos.get(p.handle);
  const imagens = p.imagens.map((i, n) => montarImagem(i, p.id * 10 + n));
  const media = imagens.map((img, n) => ({
    id: img.id, media_type: 'image', alt: img.alt, position: n + 1,
    preview_image: img, src: img.src, width: img.width, height: img.height, aspect_ratio: img.aspect_ratio
  }));
  const variantes = p.variantes.map((v, n) => {
    const out = {
      id: v.id, title: v.tamanho, name: `${p.titulo} - ${v.tamanho}`, sku: v.sku,
      option1: v.tamanho, option2: null, option3: null, options: [v.tamanho], position: n + 1,
      price: v.preco, compare_at_price: v.comparar_em || null,
      available: v.estoque > 0, inventory_quantity: v.estoque,
      inventory_management: 'shopify', inventory_policy: 'deny', requires_shipping: true,
      featured_media: media[0], url: `/products/${p.handle}?variant=${v.id}`, selected: false
    };
    return oculta(out, 'product', () => produto);
  });
  const precos = variantes.map((v) => v.price);
  const comparar = variantes.map((v) => v.compare_at_price).filter(Boolean);
  const disponiveis = variantes.filter((v) => v.available);
  const primeira = disponiveis[0] || variantes[0];
  const mf = {};
  for (const [k, v] of Object.entries(p.metafields)) mf[k] = { value: v, type: 'single_line_text_field' };
  const produto = {
    id: p.id, handle: p.handle, title: p.titulo, url: `/products/${p.handle}`, type: p.tipo, vendor: p.vendor,
    tags: p.tags.slice(), description: p.descricao_html, content: p.descricao_html,
    price: Math.min(...precos), price_min: Math.min(...precos), price_max: Math.max(...precos),
    price_varies: Math.min(...precos) !== Math.max(...precos),
    compare_at_price: comparar.length ? Math.min(...comparar) : null,
    compare_at_price_min: comparar.length ? Math.min(...comparar) : null,
    compare_at_price_max: comparar.length ? Math.max(...comparar) : null,
    available: disponiveis.length > 0,
    variants: variantes,
    options: ['Tamanho'],
    options_with_values: [{ name: 'Tamanho', position: 1, values: variantes.map((v) => v.option1), selected_value: primeira.option1 }],
    has_only_default_variant: false,
    selected_variant: null,
    selected_or_first_available_variant: primeira,
    first_available_variant: disponiveis[0] || null,
    images: imagens, media, featured_image: imagens[0], featured_media: media[0],
    created_at: p.criado_em, published_at: p.criado_em, template_suffix: '',
    metafields: { titular: mf },
    // não-enumeráveis para o JSON do carrinho não crescer
    _bruto: undefined
  };
  m.produtos.set(p.handle, produto);
  return produto;
}

export function acharProduto(dados, handle) {
  const p = indice(dados).produtoPorHandle.get(handle);
  return p ? montarProduto(p, dados) : null;
}

export function acharVariante(dados, variantId) {
  const p = indice(dados).produtoPorVariante.get(Number(variantId));
  if (!p) return null;
  const produto = montarProduto(p, dados);
  return { produto, variante: produto.variants.find((v) => v.id === Number(variantId)) };
}

// ---------- coleção ----------
export const SORTS = [
  { name: 'Mais vendidos', value: 'best-selling' },
  { name: 'Lançamentos', value: 'created-descending' },
  { name: 'Menor preço', value: 'price-ascending' },
  { name: 'Maior preço', value: 'price-descending' }
];

const FILTROS = [
  { id: 'clube', label: 'Clube', param: 'filter.p.m.titular.clube', valores: (p) => [p.metafields.titular.clube.value] },
  { id: 'liga', label: 'Liga', param: 'filter.p.m.titular.liga', valores: (p) => [p.metafields.titular.liga.value] },
  { id: 'versao', label: 'Versão', param: 'filter.p.m.titular.versao', valores: (p) => [p.metafields.titular.versao.value] },
  { id: 'uniforme', label: 'Uniforme', param: 'filter.p.m.titular.uniforme', valores: (p) => [p.metafields.titular.uniforme.value] },
  { id: 'modelagem', label: 'Modelagem', param: 'filter.p.m.titular.modelagem', valores: (p) => [p.metafields.titular.modelagem.value] },
  { id: 'tamanho', label: 'Tamanho', param: 'filter.v.option.tamanho', valores: (p) => p.variants.filter((v) => v.available).map((v) => v.option1) }
];
const PRECO_MIN = 'filter.v.price.gte';
const PRECO_MAX = 'filter.v.price.lte';

function pertence(c, p) {
  const { campo, valor } = c.regra;
  const vals = [].concat(valor ?? []);
  switch (campo) {
    case 'todos': return true;
    case 'liga': return vals.includes(p.metafields.titular.liga.value);
    case 'clube': return vals.includes(p.metafields.titular.clube.value);
    case 'versao': return vals.includes(p.metafields.titular.versao.value);
    case 'temporada': return vals.includes(p.metafields.titular.temporada.value);
    case 'tag': return vals.some((t) => p.tags.includes(t));
    default: return false;
  }
}

function passaFiltro(p, f, q) {
  const sel = lista(q, f.param);
  return sel.length === 0 || f.valores(p).some((v) => sel.includes(v));
}
// Valor de preço da URL em reais: só número finito e não negativo; lixo vira undefined (filtro ignorado).
const reais = (v) => { const n = v === undefined || v === '' ? NaN : Number(v); return Number.isFinite(n) && n >= 0 ? n : undefined; };
function passaPreco(p, q) {
  const min = reais(lista(q, PRECO_MIN)[0]); const max = reais(lista(q, PRECO_MAX)[0]);
  if (min !== undefined && p.price < Math.round(Number(min) * 100)) return false;
  if (max !== undefined && p.price > Math.round(Number(max) * 100)) return false;
  return true;
}

function ordenar(produtos, sortBy) {
  const a = produtos.slice();
  const ranking = (p) => (p.tags.includes('mais-vendido') ? 0 : 1);
  const porData = (x, y) => (x.created_at < y.created_at ? 1 : -1);
  switch (sortBy) {
    case 'created-descending': return a.sort(porData);
    case 'price-ascending': return a.sort((x, y) => x.price - y.price || porData(x, y));
    case 'price-descending': return a.sort((x, y) => y.price - x.price || porData(x, y));
    default: return a.sort((x, y) => ranking(x) - ranking(y) || porData(x, y));
  }
}

function montarUrl(base, q, { sem, semValor } = {}) {
  const partes = [];
  for (const [k, v] of Object.entries(q)) {
    if (k === 'page') continue;
    for (const val of [].concat(v)) {
      if (val === '' || val === undefined) continue;
      if (sem && (Array.isArray(sem) ? sem.includes(k) : sem === k) && (semValor === undefined || semValor === val)) continue;
      partes.push(`${encodeURIComponent(k)}=${encodeURIComponent(val)}`);
    }
  }
  return partes.length ? `${base}?${partes.join('&')}` : base;
}

const ORDEM_TAMANHO = ['P', 'M', 'G', 'GG', '2GG', '3GG'];

export function montarColecao(c, dados, query = {}, tag = '') {
  const todos = dados.produtos.map((p) => montarProduto(p, dados));
  const nela = todos.filter((p) => pertence(c, p));
  const url = `/collections/${c.handle}`;
  const sortPedido = lista(query, 'sort_by')[0] || '';
  const sortBy = SORTS.some((s) => s.value === sortPedido) ? sortPedido : ''; // valor desconhecido na URL não é repetido
  const sortAtual = sortBy || 'best-selling';
  const tagHandle = tag ? handleize(tag) : '';
  const base = tagHandle ? nela.filter((p) => p.tags.some((t) => handleize(t) === tagHandle)) : nela;

  const filtros = FILTROS.map((f) => {
    // contagem considera os outros filtros ativos, como a Shopify
    const outros = base.filter((p) => FILTROS.every((g) => g === f || passaFiltro(p, g, query)) && passaPreco(p, query));
    const contagem = new Map();
    for (const p of base) for (const v of f.valores(p)) if (!contagem.has(v)) contagem.set(v, 0);
    for (const p of outros) for (const v of new Set(f.valores(p))) contagem.set(v, (contagem.get(v) || 0) + 1);
    const ativos = lista(query, f.param);
    let valores = [...contagem.keys()];
    valores = f.id === 'tamanho'
      ? valores.sort((x, y) => (ORDEM_TAMANHO.indexOf(x) + 1 || 99) - (ORDEM_TAMANHO.indexOf(y) + 1 || 99) || x.localeCompare(y, 'pt', { numeric: true }))
      : valores.sort((x, y) => x.localeCompare(y, 'pt'));
    const objs = valores.map((v) => ({
      label: v, value: v, count: contagem.get(v) || 0, active: ativos.includes(v), param_name: f.param,
      url_to_remove: montarUrl(url, query, { sem: f.param, semValor: v })
    }));
    return {
      label: f.label, param_name: f.param, type: 'list', presentation: 'text',
      values: objs, active_values: objs.filter((o) => o.active),
      url_to_remove: montarUrl(url, query, { sem: f.param })
    };
  }).filter((f) => f.values.length > 1 || f.active_values.length > 0);

  const precoMax = base.length ? Math.max(...base.map((p) => p.price)) : 0;
  const minQ = reais(lista(query, PRECO_MIN)[0]); const maxQ = reais(lista(query, PRECO_MAX)[0]);
  filtros.push({
    label: 'Preço', param_name: PRECO_MIN, type: 'price_range', values: [], active_values: [],
    min_value: { param_name: PRECO_MIN, value: minQ !== undefined ? Math.round(Number(minQ) * 100) : null },
    max_value: { param_name: PRECO_MAX, value: maxQ !== undefined ? Math.round(Number(maxQ) * 100) : null },
    range_min: 0, range_max: precoMax,
    url_to_remove: montarUrl(url, query, { sem: [PRECO_MIN, PRECO_MAX] })
  });

  const filtrados = base.filter((p) => FILTROS.every((f) => passaFiltro(p, f, query)) && passaPreco(p, query));
  const produtos = ordenar(filtrados, sortAtual);
  const imagem = c.imagem ? montarImagem({ nome: c.imagem, alt: c.titulo, ...dados.imagens[c.imagem], largura: dados.imagens[c.imagem]?.largura, altura: dados.imagens[c.imagem]?.altura }, c.id) : null;

  return {
    id: c.id, handle: c.handle, title: c.titulo, description: c.descricao, url,
    image: imagem, featured_image: imagem,
    products: produtos, products_count: nela.length, all_products_count: nela.length,
    filters: filtros, sort_options: SORTS, sort_by: sortBy, default_sort_by: c.ordem_padrao || 'best-selling',
    all_tags: [...new Set(nela.flatMap((p) => p.tags))], template_suffix: '', current_vendor: null, current_type: null
  };
}

export function acharColecao(dados, handle, query = {}, tag = '') {
  if (handle === 'all') {
    return montarColecao({ id: 1, handle: 'all', titulo: 'Todas as camisas', descricao: 'O catálogo completo da Titular.', regra: { campo: 'todos' }, ordem_padrao: 'best-selling' }, dados, query, tag);
  }
  const c = indice(dados).colecaoPorHandle.get(handle);
  return c ? montarColecao(c, dados, query, tag) : null;
}

// ---------- carrinho ----------
export function montarCarrinho(estado, dados) {
  const itens = (estado?.carrinho?.itens || []).map((l) => {
    const achado = acharVariante(dados, l.variant_id);
    if (!achado) return null;
    const { produto, variante } = achado;
    const props = l.propriedades || {};
    const preco = variante.price;
    const item = {
      key: chaveLinha(l.variant_id, props),
      id: variante.id, variant_id: variante.id, product_id: produto.id,
      quantity: l.quantidade, price: preco, original_price: preco, final_price: preco,
      line_price: preco * l.quantidade, original_line_price: preco * l.quantidade, final_line_price: preco * l.quantidade,
      title: `${produto.title} - ${variante.title}`, product_title: produto.title, variant_title: variante.title,
      url: `/products/${produto.handle}?variant=${variante.id}`, handle: produto.handle, sku: variante.sku,
      vendor: produto.vendor, product_type: produto.type, image: produto.images[0], featured_image: produto.images[0],
      options_with_values: [{ name: 'Tamanho', value: variante.option1 }],
      properties: props, line_level_discount_allocations: [], discounts: [],
      selling_plan_allocation: null, unit_price: null, unit_price_measurement: null, requires_shipping: true, gift_card: false
    };
    oculta(item, 'product', () => produto);
    oculta(item, 'variant', () => variante);
    return item;
  }).filter(Boolean);

  const subtotal = itens.reduce((s, i) => s + i.line_price, 0);
  const cupom = dados.cupons.find((c) => c.codigo === (estado?.carrinho?.cupom || '').toUpperCase());
  const desconto = cupom && subtotal > 0 ? Math.round((subtotal * cupom.valor) / 100) : 0;
  return {
    token: 'simulado', note: estado?.carrinho?.nota || '', attributes: {},
    items: itens, item_count: itens.reduce((s, i) => s + i.quantity, 0),
    items_subtotal_price: subtotal, original_total_price: subtotal, total_price: subtotal - desconto,
    total_discount: desconto, total_weight: 0, requires_shipping: itens.length > 0,
    currency: { iso_code: 'BRL', symbol: 'R$', name: 'Real brasileiro' },
    cart_level_discount_applications: desconto
      ? [{ type: 'discount_code', title: cupom.codigo, total_allocated_amount: desconto, value: cupom.valor, value_type: 'percentage' }]
      : [],
    discount_code: desconto ? cupom.codigo : null,
    checkout_url: '/checkout'
  };
}

export function chaveLinha(variantId, propriedades = {}) {
  const ks = Object.keys(propriedades).sort();
  if (ks.length === 0) return `${variantId}:`;
  const txt = ks.map((k) => `${k}=${propriedades[k]}`).join('&');
  let h = 0;
  for (const ch of txt) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return `${variantId}:${h.toString(16)}`;
}

// ---------- busca ----------
export function buscar(q, dados, { tipos = ['product', 'collection'], limite = 50 } = {}) {
  const termos = semAcento(q).split(/\s+/).filter(Boolean);
  if (termos.length === 0) return { produtos: [], colecoes: [] };
  const casa = (txt) => termos.every((t) => semAcento(txt).includes(t));
  const produtos = tipos.includes('product')
    ? dados.produtos.filter((p) => casa([p.titulo, p.metafields.clube, p.metafields.liga, p.metafields.temporada, p.metafields.versao, p.tags.join(' ')].join(' ')))
      .slice(0, limite).map((p) => montarProduto(p, dados))
    : [];
  const colecoes = tipos.includes('collection')
    ? dados.colecoes.filter((c) => c.regra.campo === 'clube' && casa(c.titulo)).slice(0, limite).map((c) => montarColecao(c, dados))
    : [];
  return { produtos, colecoes };
}

// ---------- menus, páginas, loja ----------
function montarMenu(menu, urlAtual) {
  const links = menu.links.map((l) => ({
    ...l, url: l.url, current: l.url === urlAtual, active: Boolean(urlAtual && urlAtual.startsWith(l.url) && l.url !== '/'),
    type: 'http_link', links: l.links || []
  }));
  return { handle: menu.handle, title: menu.title, links, levels: 1 };
}

export function montarPagina(pg) {
  return { id: pg.id, handle: pg.handle, title: pg.title, url: `/pages/${pg.handle}`, content: pg.content, template_suffix: pg.template.replace(/^page\.?/, '') };
}

export function montarLoja(dados, estado = {}) {
  const pol = (h) => {
    const p = dados.politicas.find((x) => x.handle === h);
    return p ? { title: p.title, url: `/policies/${p.handle}`, body: p.body, handle: p.handle } : null;
  };
  const avaliacoes = dados.avaliacoes.map((a) => {
    const produto = indice(dados).produtoPorHandle.get(a.produto_handle);
    return {
      id: a.id, type: 'avaliacao',
      nome: { value: a.nome }, tamanho: { value: a.tamanho }, caimento: { value: a.caimento },
      texto: { value: a.texto }, data: { value: a.data }, nota: { value: a.nota }, foto: { value: null },
      produto: { value: produto ? montarProduto(produto, dados) : null }
    };
  });
  return {
    ...dados.loja,
    domain: 'titular.example', permanent_domain: 'titular.example', money_format: 'R$ {{amount_with_comma_separator}}',
    privacy_policy: pol('privacy-policy'), refund_policy: pol('refund-policy'),
    shipping_policy: pol('shipping-policy'), terms_of_service: pol('terms-of-service'),
    policies: dados.politicas.map((p) => pol(p.handle)),
    password_message: '', address: { country: 'Brasil' },
    metaobjects: { avaliacao: { values: avaliacoes } },
    products_count: dados.produtos.length, collections_count: dados.colecoes.length
  };
}

export const ROTAS = {
  root_url: '/', account_url: '/account', account_login_url: '/account/login', account_logout_url: '/account/logout',
  account_register_url: '/account/register', account_addresses_url: '/account/addresses',
  collections_url: '/collections', all_products_collection_url: '/collections/all',
  search_url: '/search', predictive_search_url: '/search/suggest', product_recommendations_url: '/recommendations/products',
  cart_url: '/cart', cart_add_url: '/cart/add', cart_change_url: '/cart/change', cart_update_url: '/cart/update', cart_clear_url: '/cart/clear'
};

// ---------- cliente e pedido ----------
/** O filtro date do motor formata em UTC; recuar 3h faz ele mostrar o dia que o cliente vê (UTC-3). */
const horarioDeBrasilia = (iso) => { const ms = Date.parse(iso); return Number.isNaN(ms) ? iso : new Date(ms - 3 * 3600 * 1000).toISOString(); };

export function montarPedido(ped, dados) {
  return {
    id: ped.numero, order_number: ped.numero, name: ped.name, created_at: horarioDeBrasilia(ped.criado_em), email: ped.email,
    total_price: ped.total, subtotal_price: ped.subtotal, shipping_price: ped.frete, total_discounts: ped.desconto,
    financial_status: 'paid', financial_status_label: 'Pago', fulfillment_status: 'unfulfilled', fulfillment_status_label: 'Não enviado',
    customer_url: `/account/orders/${ped.name.replace('#', '')}`, cancelled: false,
    shipping_address: ped.endereco,
    line_items: ped.itens.map((i) => {
      const a = acharVariante(dados, i.variant_id);
      return {
        title: a ? a.produto.title : i.titulo, variant_title: a ? a.variante.title : '', quantity: i.quantidade,
        price: i.preco, line_price: i.preco * i.quantidade, final_line_price: i.preco * i.quantidade,
        image: a ? a.produto.images[0] : null, url: a ? a.produto.url : '#', properties: i.propriedades || {}, sku: a ? a.variante.sku : ''
      };
    })
  };
}

export function montarCliente(cli, pedidos, dados) {
  if (!cli) return null;
  const orders = (pedidos || []).map((p) => montarPedido(p, dados)).reverse();
  const addresses = cli.addresses || [];
  return {
    id: cli.id, email: cli.email, first_name: cli.first_name, last_name: cli.last_name || '',
    name: [cli.first_name, cli.last_name].filter(Boolean).join(' '), phone: cli.phone || '',
    addresses, addresses_count: addresses.length, default_address: addresses[0] || null,
    orders, orders_count: orders.length, has_account: true, tags: [], accepts_marketing: false
  };
}

// ---------- globais por página ----------
const TIPO_PAGINA = (t) => (t.startsWith('customers/') ? t : t.split('.')[0]);

/**
 * Objetos globais de uma página.
 * req: { template, url, query?, recurso?: {tipo,handle,tag?,termos?,numero?} }
 */
export function montarGlobais(dados, estado, req) {
  const query = req.query || {};
  const recurso = req.recurso || {};
  const linklists = {};
  for (const [h, m] of Object.entries(dados.menus)) linklists[h] = montarMenu(m, req.url);
  const colecoes = dados.colecoes.map((c) => montarColecao(c, dados));
  const todas = acharColecao(dados, 'all');
  const collections = colecoes.slice();
  Object.defineProperty(collections, 'all', { value: todas, enumerable: false });
  for (const c of colecoes) Object.defineProperty(collections, c.handle, { value: c, enumerable: false });

  const g = {
    shop: montarLoja(dados, estado),
    routes: ROTAS,
    request: {
      design_mode: false, visual_preview_mode: false, page_type: TIPO_PAGINA(req.template || ''),
      path: req.url || '/', host: 'titular.example', origin: 'https://titular.example',
      locale: { iso_code: 'pt-BR', language: 'pt-BR', endonym_name: 'Português (Brasil)' }
    },
    linklists, collections, all_products: Object.fromEntries(dados.produtos.map((p) => [p.handle, montarProduto(p, dados)])),
    cart: montarCarrinho(estado, dados),
    customer: montarCliente(estado?.cliente, estado?.pedidos, dados),
    current_tags: recurso.tag ? [recurso.tag] : null,
    current_page: Math.max(1, parseInt(lista(query, 'page')[0], 10) || 1),
    canonical_url: `https://titular.example${req.url || '/'}`,
    page_title: req.titulo || 'Titular',
    page_description: req.descricao || '',
    localization: { country: { iso_code: 'BR', currency: { iso_code: 'BRL', symbol: 'R$' } }, available_countries: [], available_languages: [] },
    form: undefined
  };

  switch (recurso.tipo) {
    case 'product': {
      g.product = acharProduto(dados, recurso.handle);
      g.page_title = g.product?.title || g.page_title;
      break;
    }
    case 'collection': {
      g.collection = acharColecao(dados, recurso.handle, query, recurso.tag || '');
      g.page_title = g.collection?.title || g.page_title;
      break;
    }
    case 'page': {
      const pg = dados.paginas.find((x) => x.handle === recurso.handle);
      g.page = pg ? montarPagina(pg) : null;
      g.page_title = pg?.title || g.page_title;
      break;
    }
    case 'search': {
      const termos = lista(query, 'q')[0] || '';
      const r = buscar(termos, dados, { tipos: ['product'] });
      g.search = {
        performed: termos !== '', terms: esc(termos), // a Shopify entrega search.terms já escapado results: r.produtos.map((p) => Object.assign(p, { object_type: 'product' })),
        results_count: r.produtos.length, filters: [], default_sort_by: 'relevance'
      };
      break;
    }
    case 'order': {
      const ped = (estado?.pedidos || []).find((p) => p.name === `#${recurso.numero}`);
      g.order = ped ? montarPedido(ped, dados) : null;
      break;
    }
    default: break;
  }
  if (req.extras) Object.assign(g, req.extras);
  return g;
}

/** Resolve o valor de um setting do schema para o objeto Liquid correspondente. */
export function resolverTipoSetting(tipo, valor, dados) {
  if (valor === null || valor === undefined || valor === '') return tipo === 'collection_list' || tipo === 'product_list' ? [] : valor === '' ? valor : null;
  switch (tipo) {
    case 'collection': return acharColecao(dados, String(valor));
    case 'collection_list': return [].concat(valor).map((h) => acharColecao(dados, String(h))).filter(Boolean);
    case 'product': return acharProduto(dados, String(valor));
    case 'product_list': return [].concat(valor).map((h) => acharProduto(dados, String(h))).filter(Boolean);
    case 'link_list': {
      const m = dados.menus[String(valor)];
      return m ? montarMenu(m, null) : null;
    }
    case 'page': {
      const pg = dados.paginas.find((x) => x.handle === valor);
      return pg ? montarPagina(pg) : null;
    }
    case 'image_picker': {
      const nome = String(valor);
      const r = dados.imagens[nome];
      return r ? montarImagem({ nome, alt: '', largura: r.largura, altura: r.altura }) : null;
    }
    default: return valor;
  }
}
