// Filtro `t` da Shopify: busca a chave no JSON do locale, plural por count, interpolação {{ x }}.
const regras = new Intl.PluralRules('pt-BR');

function achar(locale, chave) {
  return chave.split('.').reduce((o, k) => (o && typeof o === 'object' ? o[k] : undefined), locale);
}

export function criarT(locale, idioma = 'pt-BR') {
  return function t(chave, args = {}) {
    let v = achar(locale, chave);
    if (v === undefined) return `Translation missing: ${idioma}.${chave}`;
    if (v && typeof v === 'object') {
      const cat = typeof args.count === 'number' ? regras.select(args.count) : 'other';
      v = v[cat] ?? v.other ?? v.one;
      if (v === undefined) return `Translation missing: ${idioma}.${chave}`;
    }
    return String(v).replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_, n) => (args[n] ?? ''));
  };
}
