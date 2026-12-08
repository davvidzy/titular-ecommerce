// Busca e paginação simuladas: /search/suggest (busca preditiva) e "Carregar mais" das coleções (?page=N).
import { buscar, acharColecao } from '../engine/objetos.mjs';
import { esc } from '../engine/filtros.mjs';

const MIN_LETRAS = 2;

/** Objeto `predictive_search` do Liquid (terms já escapado, como na Shopify). Com menos de 2 letras a busca não é executada. */
export function sugestoes(termo, dados, limite = 6) {
  const terms = String(termo ?? '').trim();
  if ([...terms].length < MIN_LETRAS) return { performed: false, terms: esc(terms), resources: { collections: [], products: [] } };
  const r = buscar(terms, dados, { limite });
  return { performed: true, terms: esc(terms), resources: { collections: r.colecoes, products: r.produtos } };
}

/** `/collections/<handle>[/<tag>]` → recurso do motor; outra URL → null. */
export function recursoDeColecao(pathname) {
  const m = pathname.match(/^\/collections\/([^/]+)(?:\/([^/]+))?\/?$/);
  if (!m) return null;
  return m[2] ? { tipo: 'collection', handle: m[1], tag: m[2] } : { tipo: 'collection', handle: m[1] };
}

const primeiro = (v) => [].concat(v ?? '')[0];

async function sugerir(ctx) {
  const limite = Math.min(12, Math.max(1, parseInt(primeiro(ctx.query['resources[limit]']), 10) || 6));
  const html = await ctx.motor.renderizarSecao(String(primeiro(ctx.query.section_id) || 'predictive-search'), {
    template: 'search', url: '/search', query: ctx.query, estado: ctx.estado,
    extras: { predictive_search: sugestoes(primeiro(ctx.query.q), ctx.dados, limite) }
  });
  return { status: 200, html };
}

/** O "Carregar mais" faz fetch de `?page=N`; o servidor estático devolveria sempre a página 1, então renderizamos aqui. */
async function paginaDeColecao(ctx) {
  if (ctx.query.page === undefined) return null;
  const recurso = recursoDeColecao(ctx.url.pathname);
  if (!recurso || !acharColecao(ctx.dados, recurso.handle)) return null;
  const html = await ctx.motor.renderizarTemplate({
    template: 'collection', url: ctx.url.pathname, query: ctx.query, recurso, titulo: '', estado: ctx.estado
  });
  return { status: 200, html };
}

export const rotasBusca = [
  { metodo: 'GET', caminho: '/search/suggest', handler: sugerir },
  { metodo: 'GET', caminho: /^\/collections\/[^/]+(\/[^/]+)?\/?$/, handler: paginaDeColecao }
];
