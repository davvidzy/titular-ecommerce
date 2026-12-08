// Roteador do simulador no navegador: intercepta fetch (endpoints da Shopify), envio de formulários e hidrata a página.

/** Lê o corpo de um fetch (FormData, URLSearchParams, JSON ou texto) como objeto simples. */
export function normalizarCorpo(body) {
  if (body === undefined || body === null) return {};
  if (typeof FormData !== 'undefined' && body instanceof FormData) return paraObjeto(body.entries());
  if (typeof URLSearchParams !== 'undefined' && body instanceof URLSearchParams) return paraObjeto(body.entries());
  if (typeof body === 'string') {
    try { return JSON.parse(body); } catch { return paraObjeto(new URLSearchParams(body).entries()); }
  }
  return {};
}

/** Converte pares chave/valor: `properties[Nome]=X` vira { properties: { Nome: 'X' } }. */
export function paraObjeto(pares) {
  const o = {};
  for (const [k, v] of pares) {
    const m = String(k).match(/^([\w]+)\[(.+)\]$/);
    if (m) { (o[m[1]] = o[m[1]] || {})[m[2]] = v; } else { o[k] = v; }
  }
  return o;
}

/** Query string → { chave: valor | [valores] } (parâmetros repetidos viram lista). */
export function lerQuery(search) {
  const q = {};
  for (const [k, v] of new URLSearchParams(search)) {
    if (k in q) q[k] = [].concat(q[k], v); else q[k] = v;
  }
  return q;
}

const acharRota = (rotas, metodo, caminho) =>
  rotas.find((r) => r.metodo === metodo && (typeof r.caminho === 'string' ? r.caminho === caminho : r.caminho.test(caminho)));

export function criarContexto({ motor, dados, armazenamento }) {
  return { motor, dados, armazenamento };
}

function respostaDe(r) {
  const corpo = r.html !== undefined ? r.html : JSON.stringify(r.json ?? {});
  return new Response(corpo, { status: r.status ?? 200, headers: { 'Content-Type': r.html !== undefined ? 'text/html' : 'application/json' } });
}

/** Troca window.fetch: rotas simuladas respondem aqui, o resto segue para o fetch original. */
export function instalarFetch(janela, ctx, rotas) {
  const original = janela.fetch.bind(janela);
  janela.fetch = async (input, init = {}) => {
    const url = new URL(typeof input === 'string' ? input : input.url, janela.location.href);
    const metodo = String(init.method || (typeof input !== 'string' && input.method) || 'GET').toUpperCase();
    const rota = url.origin === janela.location.origin ? acharRota(rotas, metodo, url.pathname) : null;
    if (!rota) return original(input, init);
    const corpo = metodo === 'GET' ? {} : normalizarCorpo(init.body);
    const r = await rota.handler({ ...ctx, metodo, url, query: lerQuery(url.search), corpo, estado: ctx.armazenamento.ler() });
    if (!r) return original(input, init); // tratador sem resposta: o pedido segue para o servidor
    if (r.estado) ctx.armazenamento.gravar(r.estado);
    return respostaDe(r);
  };
  return original;
}

// ---------- hidratação ----------

export function lerRota(doc) {
  const el = doc.getElementById('sim-rota');
  if (!el) return null;
  try { return JSON.parse(el.textContent); } catch { return null; }
}

/** Ajusta recurso (tag, número do pedido) pela URL atual, que pode diferir da casca servida. */
export function recursoDaUrl(rota, pathname) {
  const r = { ...rota.recurso };
  let m = pathname.match(/^\/collections\/([^/]+)\/([^/]+)\/?$/);
  if (rota.recurso.tipo === 'collection' && m) { r.handle = m[1]; r.tag = m[2]; }
  m = pathname.match(/^\/account\/orders\/([^/]+)\/?$/);
  if (rota.recurso.tipo === 'order' && m) r.numero = m[1];
  return r;
}

/** Aplica ao recurso da casca o que vem da URL real (número do pedido, tag da coleção). */
export function ajustarRota(rota, pathname) {
  return rota ? { ...rota, recurso: recursoDaUrl(rota, pathname) } : rota;
}

/** Depois de trocar o conteúdo, refaz a navegação ao #fragmento: o :target do CSS (ex.: #recover) se perde na troca. */
export function reaplicarAncora(janela) {
  const hash = janela.location.hash;
  if (!hash) return;
  janela.history.replaceState(null, '', janela.location.pathname + janela.location.search);
  janela.location.replace(hash);
}

const PRECISA_RERENDER = new Set(['cart', 'search', 'account', 'login', 'register', 'addresses', 'order', 'checkout', 'confirmado']);

export function precisaRerender(rota, search) {
  if (!rota) return false;
  const t = rota.recurso.tipo;
  if (PRECISA_RERENDER.has(t)) return true;
  return t === 'collection' && search !== '';
}

export function atualizarContadores(doc, carrinho) {
  const n = carrinho.itens.reduce((s, i) => s + i.quantidade, 0);
  doc.querySelectorAll('[data-cart-count]').forEach((el) => { el.textContent = String(n); el.hidden = n === 0; });
}

/** Troca o conteúdo da gaveta pelo HTML novo da seção cart-drawer (mesmo que carrinho.js faz com a Section Rendering API). */
export async function renderGaveta(doc, ctx, rota, estado, janela) {
  const html = await ctx.motor.renderizarSecao('cart-drawer', { template: rota.template, url: janela.location.pathname, estado });
  const fresco = new janela.DOMParser().parseFromString(html, 'text/html').querySelector('[data-cart-drawer-content]');
  const atual = doc.querySelector('#CartDrawer [data-cart-drawer-content]');
  if (fresco && atual) atual.replaceWith(fresco);
}

/** Renderiza o template da rota com o estado atual e troca o conteúdo de <main>. */
export async function renderMain(doc, ctx, rota, estado, janela, extras = {}) {
  const html = await ctx.motor.renderizarTemplate({
    template: rota.template,
    url: janela.location.pathname,
    query: lerQuery(janela.location.search),
    recurso: recursoDaUrl(rota, janela.location.pathname),
    titulo: rota.titulo || '',
    estado,
    extras
  });
  const main = doc.getElementById('MainContent');
  if (main) {
    main.innerHTML = html;
    main.querySelectorAll('[data-reveal]').forEach((e) => e.classList.add('is-revealed'));
    for (const f of ctx.aposRender || []) f(main, rota, janela, 'main');
  }
}

/** Re-renderiza só a seção que contém o formulário enviado (o resto da página, e seus scripts, ficam como estão). */
export async function renderSecao(doc, ctx, rota, estado, janela, ancora, extras = {}) {
  const id = ancora.id.replace(/^shopify-section-/, '');
  const html = await ctx.motor.renderizarSecao(id, {
    template: rota.template, url: janela.location.pathname, query: lerQuery(janela.location.search),
    recurso: recursoDaUrl(rota, janela.location.pathname), titulo: rota.titulo || '', estado, extras
  });
  const molde = doc.createElement('template');
  molde.innerHTML = html.trim();
  const novo = molde.content.firstElementChild;
  if (!novo) return;
  ancora.replaceWith(novo);
  novo.querySelectorAll('[data-reveal]').forEach((e) => e.classList.add('is-revealed'));
  for (const f of ctx.aposRender || []) f(novo, rota, janela, 'secao');
  // diálogos que voltam abertos depois do envio (resultado ou erro), como na recarga da Shopify
  novo.querySelectorAll('dialog[data-open-on-load]').forEach((d) => {
    if (janela.titular && janela.titular.openDialog) janela.titular.openDialog(d.id);
    else if (d.showModal && !d.open) d.showModal();
  });
}

export async function hidratar(doc, ctx, janela) {
  const rota = ajustarRota(lerRota(doc), janela.location.pathname);
  if (!rota) return;
  const estado = ctx.armazenamento.ler();
  atualizarContadores(doc, estado.carrinho);
  // regras de acesso (conta, checkout): redirecionam ou trocam o conteúdo da página
  for (const guarda of ctx.guardas || []) {
    const g = guarda(rota, estado, janela, ctx);
    if (!g) continue;
    if (g.estado) ctx.armazenamento.gravar(g.estado);
    if (g.redirect) { janela.location.replace(g.redirect); return; }
    if (g.main !== undefined) {
      const main = doc.getElementById('MainContent');
      if (main) { main.innerHTML = g.main; for (const f of ctx.aposRender || []) f(main, rota, janela); }
      await renderGaveta(doc, ctx, rota, estado, janela);
      return;
    }
  }
  await renderGaveta(doc, ctx, rota, estado, janela);
  if (precisaRerender(rota, janela.location.search)) {
    await renderMain(doc, ctx, rota, estado, janela);
    reaplicarAncora(janela);
  }
}

/** Tipo do formulário: data-sim-form, ou o form simples de POST /cart (gaveta do carrinho). */
export function tipoDoFormulario(form) {
  const marcado = form.getAttribute('data-sim-form');
  if (marcado) return marcado;
  if (String(form.getAttribute('method') || '').toLowerCase() !== 'post') return null;
  const acao = form.getAttribute('action');
  if (!acao) return null;
  try { return new URL(acao, 'http://x').pathname === '/cart' ? 'cart' : null; } catch { return null; }
}

/** Intercepta o envio de formulários do tema (`form[data-sim-form]`) e delega ao tratador do tipo. */
export function instalarFormularios(doc, janela, ctx, formularios) {
  doc.addEventListener('submit', async (ev) => {
    const form = ev.target;
    if (ev.defaultPrevented || !form.matches || !form.matches('form')) return;
    const tipo = tipoDoFormulario(form);
    const tratador = tipo && formularios[tipo];
    if (!tratador) return;
    ev.preventDefault();
    const rota = ajustarRota(lerRota(doc), janela.location.pathname);
    // o botão que enviou entra no corpo (ex.: name="checkout" do carrinho), como num envio nativo
    let dadosForm;
    try { dadosForm = new janela.FormData(form, ev.submitter || undefined); } catch { dadosForm = new janela.FormData(form); }
    const corpo = paraObjeto(dadosForm.entries());
    const r = await tratador({ ...ctx, corpo, estado: ctx.armazenamento.ler(), form, rota, janela });
    if (r.estado) ctx.armazenamento.gravar(r.estado);
    if (r.redirect) { janela.location.assign(r.redirect); return; }
    const estado = ctx.armazenamento.ler();
    atualizarContadores(doc, estado.carrinho);
    if (r.formState && rota) {
      const extras = { form_state: r.formState };
      const ancora = form.closest('[id^="shopify-section-"]');
      if (ancora) await renderSecao(doc, ctx, rota, estado, janela, ancora, extras);
      else await renderMain(doc, ctx, rota, estado, janela, extras);
    }
  });
}
