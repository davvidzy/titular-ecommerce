// Filtros Shopify registrados no LiquidJS.

/** Argumentos nomeados do LiquidJS chegam como pares [nome, valor]. */
export function argsNomeados(args) {
  const o = {};
  for (const a of args) if (Array.isArray(a) && a.length === 2 && typeof a[0] === 'string') o[a[0]] = a[1];
  return o;
}

export const esc = (v) => String(v ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

/** HTML já seguro: o filtro `escape` não escapa de novo (a Shopify se comporta assim com image_tag e afins). */
export class Seguro extends String {}

/** String com a imagem de origem, para o image_tag recuperar alt e proporção. */
export class UrlImagem extends String {
  constructor(url, img, largura) { super(url); this.img = img; this.largura = largura; }
}

const LARGURAS_PADRAO = [320, 640, 1024];

export function formatarDinheiro(centavos, { sinal = true } = {}) {
  const n = Number(centavos);
  if (!Number.isFinite(n)) return '';
  const total = Math.round(Math.abs(n));
  const reais = Math.floor(total / 100);
  const cents = String(total % 100).padStart(2, '0');
  const milhar = String(reais).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const txt = `${milhar},${cents}`;
  return (n < 0 ? '-' : '') + (sinal ? `R$ ${txt}` : txt);
}

export function handleize(v) {
  return String(v ?? '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

export function registrarFiltros(liquid, ctx) {
  const imagens = ctx.imagens || {};
  const reg = (nome, fn) => liquid.registerFilter(nome, fn);

  reg('escape', (v) => (v instanceof Seguro ? v : esc(v)));
  reg('t', function (chave, ...args) { return ctx.t(String(chave), argsNomeados(args)); });

  // ---- dinheiro ----
  reg('money', (v) => formatarDinheiro(v));
  reg('money_without_currency', (v) => formatarDinheiro(v, { sinal: false }));
  reg('money_with_currency', (v) => `${formatarDinheiro(v)} BRL`);

  // ---- imagens ----
  const larguras = (nome) => (imagens[nome]?.larguras || LARGURAS_PADRAO).slice().sort((a, b) => a - b);
  const dimensoes = (img) => {
    const r = imagens[img.nome] || {};
    return { w: r.largura || img.width || 1024, h: r.altura || img.height || 1024 };
  };
  const urlDe = (nome, w) => `/imagens/${nome}-${w}.webp`;

  reg('image_url', function (v, ...args) {
    if (v == null || v === '') return '';
    const img = v.preview_image || v;
    if (typeof img === 'string') return img;
    const { width } = argsNomeados(args);
    const ls = larguras(img.nome);
    const alvo = Number(width) || ls[ls.length - 1];
    const w = ls.find((x) => x >= alvo) ?? ls[ls.length - 1];
    return new UrlImagem(urlDe(img.nome, w), img, Number(width) || w);
  });

  reg('image_tag', function (v, ...args) {
    if (v == null || v === '') return '';
    const url = String(v);
    const a = argsNomeados(args);
    let img = v.img;
    if (!img) {
      const m = url.match(/\/imagens\/(.+)-(\d+)\.webp$/);
      img = m ? { nome: m[1], alt: '' } : { nome: '', alt: '' };
    }
    const m = url.match(/-(\d+)\.webp$/);
    const arquivoW = m ? Number(m[1]) : null;
    const { w: ow, h: oh } = dimensoes(img);
    const pedida = v.largura || arquivoW || ow;
    const wAttr = Math.min(pedida, ow);
    const hAttr = Math.round((wAttr * oh) / ow);
    const attrs = [`src="${esc(url)}"`];
    if (img.nome) {
      const srcset = larguras(img.nome).map((w) => `${urlDe(img.nome, w)} ${w}w`).join(', ');
      attrs.push(`srcset="${esc(srcset)}"`);
    }
    const alt = 'alt' in a ? a.alt : (img.alt || '');
    attrs.push(`alt="${esc(alt)}"`, `width="${a.width ?? wAttr}"`, `height="${a.height ?? hAttr}"`);
    for (const [k, val] of Object.entries(a)) {
      if (['alt', 'width', 'height', 'widths'].includes(k) || val == null || val === false) continue;
      attrs.push(`${k.replace(/_/g, '-')}="${esc(val)}"`);
    }
    return new Seguro(`<img ${attrs.join(' ')}>`);
  });

  // gift_card.liquid (fora do mapa do site) usa estes dois
  reg('format_code', (c) => String(c ?? '').replace(/(.{4})(?=.)/g, '$1 '));
  reg('shopify_asset_url', (v) => `/assets/${v}`);

  // ---- assets ----
  reg('asset_url', (v) => `/assets/${v}`);
  reg('stylesheet_tag', (url) => `<link href="${esc(url)}" rel="stylesheet" type="text/css" media="all">`);
  reg('script_tag', (url) => `<script src="${esc(url)}"></script>`);

  // ---- texto e dados ----
  reg('handleize', handleize);
  reg('handle', handleize);
  reg('json', (v) => JSON.stringify(v === undefined ? null : v)
    .replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029'));
  reg('divided_by', (a, b) => {
    const x = Number(a); const y = Number(b);
    if (y === 0) throw new Error('divided by 0');
    return Number.isInteger(x) && Number.isInteger(y) ? Math.floor(x / y) : x / y;
  });
  // `divided_by: 100.0` no fonte vira este filtro (o LiquidJS perde o ".0" do literal)
  reg('divided_by_float', (a, b) => {
    const y = Number(b);
    if (y === 0) throw new Error('divided by 0');
    return Number(a) / y;
  });

  // ---- placeholders e mídia ----
  reg('placeholder_svg_tag', (_nome, classe = '') => new Seguro(
    `<svg class="${esc(classe)}" viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false"><rect width="100" height="100" fill="currentColor" fill-opacity="0.08"/></svg>`));
  reg('video_tag', (m, ...args) => {
    const a = argsNomeados(args);
    const src = m?.sources?.[0]?.url || m?.src || '';
    return new Seguro(`<video src="${esc(src)}"${a.controls ? ' controls' : ''}${a.autoplay ? ' autoplay muted' : ''}${a.loop ? ' loop' : ''}${a.class ? ` class="${esc(a.class)}"` : ''}></video>`);
  });
  reg('media_tag', function (m, ...args) {
    if (m?.media_type === 'video') return liquid.filters.video_tag.call(this, m, ...args);
    return liquid.filters.image_tag.call(this, liquid.filters.image_url.call(this, m, ['width', 1024]), ...args);
  });
  reg('external_video_tag', (m) => new Seguro(`<iframe src="${esc(m?.external_id ? `https://www.youtube.com/embed/${m.external_id}` : '')}" allowfullscreen></iframe>`));
  reg('payment_type_svg_tag', (tipo) =>
    `<svg class="icon icon--full-color" viewBox="0 0 38 24" role="img" aria-label="${esc(tipo)}"><title>${esc(tipo)}</title><rect width="38" height="24" fill="none" stroke="currentColor"/></svg>`);
  reg('format_address', (e) => {
    if (!e) return '';
    const linhas = [e.name || [e.first_name, e.last_name].filter(Boolean).join(' '), e.address1, e.address2,
      [e.city, e.province_code].filter(Boolean).join(' - '), e.zip, e.country].filter(Boolean);
    return `<p>${linhas.map(esc).join('<br>')}</p>`;
  });
  reg('default_errors', (errors) => {
    if (!errors) return '';
    const maiuscula = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
    // Formato da Shopify: lista de campos com .messages e .translated_fields. Campo 'form' é mensagem geral.
    if (Array.isArray(errors) && errors.messages) {
      const nomes = errors.translated_fields || {};
      return errors.map((campo) => {
        const msg = String(errors.messages[campo] ?? '');
        return esc(campo === 'form' || !nomes[campo] ? msg : `${maiuscula(String(nomes[campo]))} ${msg}`);
      }).join(' ');
    }
    const msgs = Array.isArray(errors) ? errors
      : Array.isArray(errors.messages) ? errors.messages
      : Object.values(errors.messages || errors).map(String);
    return msgs.map(esc).join(' ');
  });
}
