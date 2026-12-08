// Ajudantes de seções: separa schema/stylesheet/javascript do Liquid, calcula settings e blocks.

const RE_BLOCO = /\{%-?\s*(schema|stylesheet|javascript)\s*-?%\}([\s\S]*?)\{%-?\s*end\1\s*-?%\}/g;

/** Tira schema/stylesheet/javascript do fonte Liquid. */
export function separarBlocos(fonte) {
  const blocos = { schema: null, stylesheet: '', javascript: '' };
  const liquid = fonte.replace(RE_BLOCO, (_, nome, corpo) => {
    if (nome === 'schema') {
      try { blocos.schema = JSON.parse(corpo); } catch { blocos.schema = null; }
    } else {
      blocos[nome] += corpo.trim() + '\n';
    }
    return '';
  });
  return { liquid, ...blocos };
}

/** Valor padrão de um setting do schema (checkbox sem default vale false). */
export function valorPadrao(setting) {
  if ('default' in setting) return setting.default;
  if (setting.type === 'checkbox') return false;
  return null;
}

/** Mescla settings do JSON com os defaults do schema e resolve tipos (coleção, menu, imagem...). */
export function mesclarSettings(lista = [], valores = {}, resolver, dados) {
  const out = {};
  for (const s of lista) {
    if (!s.id) continue;
    const bruto = s.id in valores ? valores[s.id] : valorPadrao(s);
    out[s.id] = resolver ? resolver(s.type, bruto, dados) : bruto;
  }
  // chaves que existem no JSON mas não no schema ficam como vieram
  for (const k of Object.keys(valores)) if (!(k in out)) out[k] = valores[k];
  return out;
}

/** Monta o objeto `section` do Liquid a partir de uma entrada do JSON de template/grupo. */
export function montarSecao(id, entrada, schema, resolver, dados) {
  const settings = mesclarSettings(schema?.settings, entrada.settings, resolver, dados);
  const blocosEntrada = entrada.blocks || {};
  const ordem = entrada.block_order || Object.keys(blocosEntrada);
  const defsBloco = Object.fromEntries((schema?.blocks || []).map((b) => [b.type, b]));
  const blocks = ordem
    .filter((bid) => blocosEntrada[bid] && !blocosEntrada[bid].disabled)
    .map((bid) => {
      const b = blocosEntrada[bid];
      return {
        id: bid,
        type: b.type,
        settings: mesclarSettings(defsBloco[b.type]?.settings, b.settings, resolver, dados),
        shopify_attributes: ''
      };
    });
  return { id, type: entrada.type, settings, blocks, block_order: ordem };
}

/** Como a Shopify: a classe do schema da seção (ex.: section-header) entra junto de .shopify-section. */
export const embrulhar = (id, html, schema) => {
  const extra = typeof schema?.class === 'string' && schema.class.trim() ? ` ${schema.class.trim().replace(/[^\w\- ]/g, '')}` : '';
  return `<div id="shopify-section-${id}" class="shopify-section${extra}">${html}</div>`;
};
