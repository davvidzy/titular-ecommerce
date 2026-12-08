// Motor Liquid "Shopify": LiquidJS + seções, grupos, templates JSON, schema, stylesheet e javascript.
import { Liquid, Tag, Value } from 'liquidjs';
import { lerJson } from './fonte.mjs';
import { criarT } from './locale.mjs';
import { registrarFiltros } from './filtros.mjs';
import { registrarTags } from './tags.mjs';
import { separarBlocos, montarSecao, embrulhar, mesclarSettings } from './secoes.mjs';

/**
 * @typedef {object} Dados  { shop, produtos, colecoes, menus, paginas, avaliacoes, politicas, cupons }
 * @typedef {object} Estado { carrinho:{itens:{variant_id:number,quantidade:number,propriedades:object}[],cupom:string|null,nota:string}, cliente:object|null, pedidos:object[] }
 */

export const MARCADOR_HEAD = '<!--SIM_CONTENT_FOR_HEADER-->';

export async function createEngine({ fonte, dados, resolverTipoSetting, globais, sobrescritas = {}, extras = {} }) {
  const locale = (await fonte.existe('locales/pt-BR.default.json'))
    ? await lerJson(fonte, 'locales/pt-BR.default.json') : {};
  const t = criarT(locale);

  // settings do tema: defaults do schema + valores salvos
  let settings = {};
  if (await fonte.existe('config/settings_schema.json')) {
    const schema = await lerJson(fonte, 'config/settings_schema.json');
    const lista = schema.flatMap((g) => g.settings || []);
    const salvos = (await fonte.existe('config/settings_data.json'))
      ? (await lerJson(fonte, 'config/settings_data.json')).current || {} : {};
    settings = mesclarSettings(lista, { ...(typeof salvos === 'object' ? salvos : {}), ...(sobrescritas.settings || {}) }, resolverTipoSetting, dados);
  }

  const fsFonte = {
    sep: '/',
    dirname: (p) => p.split('/').slice(0, -1).join('/'),
    resolve: (dir, file, ext) => `${dir}/${file.endsWith(ext) ? file : file + ext}`,
    contains: () => true,
    readFile: (p) => fonte.ler(p),
    exists: (p) => fonte.existe(p),
    readFileSync: () => { throw new Error('leitura síncrona não suportada'); },
    existsSync: () => false
  };

  const liquid = new Liquid({
    extname: '.liquid',
    partials: ['snippets'],
    fs: fsFonte,
    timezoneOffset: 0,
    strictFilters: true,
    strictVariables: false
  });

  registrarFiltros(liquid, { t, settings, dados, ...extras });
  registrarTags(liquid);

  // ---- cache de arquivos Liquid ----
  const cache = new Map();
  async function carregar(caminho) {
    if (cache.has(caminho)) return cache.get(caminho);
    const bruto = await fonte.ler(caminho);
    // O LiquidJS perde o ".0" de literais: `divided_by: 100.0` (divisão real na Shopify) vira filtro próprio.
    const sep = separarBlocos(bruto.replace(/divided_by:\s*(\d+\.\d+)/g, 'divided_by_float: $1'));
    const item = { tpl: liquid.parse(sep.liquid), schema: sep.schema, stylesheet: sep.stylesheet, javascript: sep.javascript };
    cache.set(caminho, item);
    return item;
  }

  function nova(req) {
    const sim = { estilos: new Map(), scripts: new Map(), req, globais: null };
    sim.globais = {
      settings,
      template: montarTemplate(req.template),
      content_for_header: MARCADOR_HEAD,
      content_for_layout: '',
      content_for_additional_checkout_buttons: '',
      ...(globais ? globais(req, settings) : {}),
      ...(req.objetos || {}),
      __sim: sim
    };
    return sim;
  }

  function montarTemplate(nome = '') {
    const [base, ...resto] = nome.split('.');
    const dir = base.includes('/') ? base.split('/')[0] : '';
    return { name: base.split('/').pop(), suffix: resto.join('.'), directory: dir };
  }

  // ---- seções ----
  async function renderEntrada(id, entrada, sim) {
    const tipo = entrada?.type;
    if (!tipo || entrada.disabled || tipo === 'apps' || tipo.startsWith('@') || tipo.startsWith('shopify://')) return '';
    const sec = await carregar(`sections/${tipo}.liquid`);
    if (sec.stylesheet) sim.estilos.set(tipo, sec.stylesheet);
    if (sec.javascript) sim.scripts.set(tipo, sec.javascript);
    const section = montarSecao(id, entrada, sec.schema, resolverTipoSetting, dados);
    const html = await liquid.render(sec.tpl, { section }, { globals: sim.globais });
    return embrulhar(id, html, sec.schema);
  }

  // `origem` (ex.: templates/index, sections/footer-group) permite trocar settings de uma seção, como o admin da Shopify fazia.
  async function renderJson(json, sim, origem) {
    const ordem = json.order || Object.keys(json.sections || {});
    let out = '';
    for (const id of ordem) {
      const ov = sobrescritas[origem]?.[id];
      const entrada = ov ? { ...json.sections[id], settings: { ...json.sections[id].settings, ...ov.settings } } : json.sections[id];
      out += await renderEntrada(id, entrada, sim);
    }
    return out;
  }

  async function renderGrupo(nome, sim) {
    return renderJson(await lerJson(fonte, `sections/${nome}.json`), sim, `sections/${nome}`);
  }

  class TagSections extends Tag {
    constructor(token, remain, lq) { super(token, remain, lq); this.v = new Value(token.args, lq); }
    * render(ctx, emitter) {
      const nome = yield this.v.value(ctx);
      emitter.write(yield renderGrupo(nome, ctx.getSync(['__sim'])));
    }
  }
  class TagSection extends Tag {
    constructor(token, remain, lq) { super(token, remain, lq); this.v = new Value(token.args, lq); }
    * render(ctx, emitter) {
      const nome = yield this.v.value(ctx);
      emitter.write(yield renderEntrada(nome, { type: nome, settings: {} }, ctx.getSync(['__sim'])));
    }
  }
  liquid.registerTag('sections', TagSections);
  liquid.registerTag('section', TagSection);
  if (extras.registrarTags) extras.registrarTags(liquid, { renderGrupo, renderEntrada });

  // ---- templates ----
  async function renderTemplate(nome, sim) {
    if (await fonte.existe(`templates/${nome}.json`)) {
      return renderJson(await lerJson(fonte, `templates/${nome}.json`), sim, `templates/${nome}`);
    }
    const t2 = await carregar(`templates/${nome}.liquid`);
    return liquid.render(t2.tpl, {}, { globals: sim.globais });
  }

  function cabecalho(sim) {
    let h = '';
    for (const css of sim.estilos.values()) h += `<style>${css}</style>\n`;
    for (const js of sim.scripts.values()) h += `<script>${js}</script>\n`;
    return h;
  }

  return {
    liquid,
    t,
    settings,
    carregar,
    /** Renderiza layout + template. */
    async renderizarPagina(req) {
      const sim = nova(req);
      sim.globais.content_for_layout = await renderTemplate(req.template, sim);
      const layout = await carregar(req.layout || 'layout/theme.liquid');
      const html = await liquid.render(layout.tpl, {}, { globals: sim.globais });
      return { html: html.replace(MARCADOR_HEAD, cabecalho(sim)), sim };
    },
    /** Renderiza uma seção pelo id (grupos, template atual ou arquivo com defaults). */
    async renderizarSecao(id, req) {
      const sim = nova(req);
      const grupos = (await fonte.listar('sections/')).filter((p) => p.endsWith('.json'));
      for (const g of grupos) {
        const j = await lerJson(fonte, g);
        if (j.sections && j.sections[id]) return renderEntrada(id, j.sections[id], sim);
      }
      if (req.template && (await fonte.existe(`templates/${req.template}.json`))) {
        const j = await lerJson(fonte, `templates/${req.template}.json`);
        if (j.sections && j.sections[id]) return renderEntrada(id, j.sections[id], sim);
      }
      return renderEntrada(id, { type: id, settings: {} }, sim);
    },
    /** Renderiza um template .liquid ou JSON sem layout. */
    renderizarTemplate: (req) => renderTemplate(req.template, nova(req)),
    nova
  };
}
