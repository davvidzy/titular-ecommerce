// Tags `form` e `paginate` da Shopify para o LiquidJS.
import { Tag, Value } from 'liquidjs';
import { esc } from './filtros.mjs';

/** Divide "a, b: c, d" por vírgulas fora de aspas e colchetes. */
export function dividirArgs(texto) {
  const partes = [];
  let atual = ''; let aspas = null; let prof = 0;
  for (const ch of texto) {
    if (aspas) { atual += ch; if (ch === aspas) aspas = null; continue; }
    if (ch === '"' || ch === "'") { aspas = ch; atual += ch; continue; }
    if ('([{'.includes(ch)) prof++;
    if (')]}'.includes(ch)) prof--;
    if (ch === ',' && prof === 0) { partes.push(atual.trim()); atual = ''; continue; }
    atual += ch;
  }
  if (atual.trim()) partes.push(atual.trim());
  return partes;
}

const ACOES = {
  product: '/cart/add',
  cart: '/cart',
  contact: '/contact#ContactForm',
  customer: '/contact#contact_form',
  customer_login: '/account/login',
  create_customer: '/account',
  recover_customer_password: '/account/recover',
  reset_customer_password: '/account/reset',
  activate_customer_password: '/account/activate',
  customer_address: '/account/addresses',
  new_comment: '#',
  storefront_password: '/password',
  localization: '/localization'
};

class TagForm extends Tag {
  constructor(token, remain, liquid) {
    super(token, remain, liquid);
    const partes = dividirArgs(token.args);
    this.tipo = new Value(partes[0], liquid);
    this.hash = {};
    for (const p of partes.slice(1)) {
      const m = p.match(/^([\w-]+)\s*:\s*([\s\S]+)$/);
      if (m) this.hash[m[1]] = new Value(m[2], liquid);
    }
    this.templates = [];
    const stream = liquid.parser.parseStream(remain);
    stream
      .on('tag:endform', () => stream.stop())
      .on('template', (t) => this.templates.push(t))
      .on('end', () => { throw new Error(`tag ${token.getText()} not closed`); });
    stream.start();
  }

  * render(ctx, emitter) {
    const tipo = yield this.tipo.value(ctx);
    const attrs = {};
    for (const [k, v] of Object.entries(this.hash)) attrs[k] = yield v.value(ctx);
    const estado = ctx.getSync(['form_state']);
    // Com id no estado, só o formulário com esse id mostra o resultado (várias formas 'contact' podem dividir a página).
    const st = estado && estado.tipo === tipo && (!estado.id || estado.id === attrs.id) ? estado : null;
    const valores = Object.fromEntries(Object.entries(st && st.values ? st.values : {}).map(([k, v]) => [k, typeof v === 'string' ? esc(v) : v]));
    const form = {
      id: attrs.id || `Form-${tipo}`,
      errors: st && st.errors ? st.errors : false,
      'posted_successfully?': Boolean(st && st.posted_successfully),
      password_needed: tipo === 'customer_login',
      ...valores
    };
    const extra = Object.entries(attrs).filter(([k]) => k !== 'id')
      .map(([k, v]) => ` ${k}="${esc(v)}"`).join('');
    const enc = tipo === 'product' ? ' enctype="multipart/form-data"' : '';
    const idAttr = attrs.id ? ` id="${esc(attrs.id)}"` : '';
    emitter.write(`<form method="post" action="${ACOES[tipo] || '#'}"${idAttr} accept-charset="UTF-8"${enc}${extra} data-sim-form="${esc(tipo)}">`
      + `<input type="hidden" name="form_type" value="${esc(tipo)}"><input type="hidden" name="utf8" value="✓">`);
    ctx.push({ form });
    try {
      yield this.liquid.renderer.renderTemplates(this.templates, ctx, emitter);
    } finally {
      ctx.pop();
    }
    emitter.write('</form>');
  }
}

function clonarCaminho(raiz, segs, novo) {
  if (segs.length === 0) return novo;
  const c = Array.isArray(raiz) ? raiz.slice() : { ...(raiz || {}) };
  c[segs[0]] = clonarCaminho(raiz ? raiz[segs[0]] : undefined, segs.slice(1), novo);
  return c;
}

function montarUrl(base, query, pagina) {
  const partes = [];
  for (const [k, v] of Object.entries(query || {})) {
    if (k === 'page') continue;
    for (const val of [].concat(v)) if (val !== '' && val !== undefined) partes.push(`${encodeURIComponent(k)}=${encodeURIComponent(val)}`);
  }
  partes.push(`page=${pagina}`);
  return `${base}?${partes.join('&')}`;
}

class TagPaginate extends Tag {
  constructor(token, remain, liquid) {
    super(token, remain, liquid);
    const m = token.args.match(/^(.+?)\s+by\s+(.+?)(?:\s*,\s*window_size:\s*(\d+))?\s*$/);
    if (!m) throw new Error(`paginate: argumentos inválidos "${token.args}"`);
    this.expr = m[1].trim();
    this.segs = this.expr.split('.').map((s) => s.trim());
    this.valorExpr = new Value(this.expr, liquid);
    this.valorRaiz = new Value(this.segs[0], liquid);
    this.tamanho = new Value(m[2].trim(), liquid);
    this.janela = Number(m[3] || 3);
    this.templates = [];
    const stream = liquid.parser.parseStream(remain);
    stream
      .on('tag:endpaginate', () => stream.stop())
      .on('template', (t) => this.templates.push(t))
      .on('end', () => { throw new Error(`tag ${token.getText()} not closed`); });
    stream.start();
  }

  * render(ctx, emitter) {
    const lista = (yield this.valorExpr.value(ctx)) || [];
    const raiz = yield this.valorRaiz.value(ctx);
    const tamanho = Math.max(1, Number(yield this.tamanho.value(ctx)) || 1);
    const sim = ctx.getSync(['__sim']);
    const query = (sim && sim.req && sim.req.query) || {};
    const atual = Number(ctx.getSync(['current_page']) || [].concat(query.page ?? 1)[0] || 1);
    const todos = Array.from(lista);
    const paginas = Math.ceil(todos.length / tamanho);
    const base = (ctx.getSync(['request']) || {}).path || (sim && sim.req && sim.req.url) || '';
    const fatia = todos.slice((atual - 1) * tamanho, atual * tamanho);

    const parte = (n) => ({ title: String(n), url: montarUrl(base, query, n), is_link: n !== atual });
    const parts = [];
    let ultimo = 0;
    for (let n = 1; n <= paginas; n++) {
      if (n === 1 || n === paginas || Math.abs(n - atual) <= this.janela) {
        if (ultimo && n - ultimo > 1) parts.push({ title: '&hellip;', url: '', is_link: false });
        parts.push(parte(n));
        ultimo = n;
      }
    }
    const paginate = {
      current_page: atual, current_offset: (atual - 1) * tamanho, items: todos.length, page_size: tamanho, pages: paginas, parts,
      previous: atual > 1 ? { title: '&laquo; Anterior', url: montarUrl(base, query, atual - 1), is_link: true } : undefined,
      next: atual < paginas ? { title: 'Próximo &raquo;', url: montarUrl(base, query, atual + 1), is_link: true } : undefined
    };
    ctx.push({ [this.segs[0]]: clonarCaminho(raiz, this.segs.slice(1), fatia), paginate });
    try {
      yield this.liquid.renderer.renderTemplates(this.templates, ctx, emitter);
    } finally {
      ctx.pop();
    }
  }
}

export function registrarTags(liquid) {
  liquid.registerTag('form', TagForm);
  liquid.registerTag('paginate', TagPaginate);
}
