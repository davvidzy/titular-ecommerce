// Fonte: leitor de arquivos do tema (disco em Node, memória no navegador).
// Sem imports estáticos de módulos do Node: este arquivo também entra no pacote do navegador.

const BARRA_INVERSA = String.fromCharCode(92);
const norm = (p) => p.split(BARRA_INVERSA).join('/').replace(/^\.?\//, '');

export function fonteDisco(raizTema) {
  const raiz = raizTema.split(BARRA_INVERSA).join('/').replace(/\/+$/, '');
  const abs = (p) => `${raiz}/${norm(p)}`;
  const fs = () => import('node:fs/promises');
  return {
    async ler(p) { return (await fs()).readFile(abs(p), 'utf8'); },
    async existe(p) {
      try { await (await fs()).access(abs(p)); return true; } catch { return false; }
    },
    async listar(prefixo) {
      const { readdir } = await fs();
      const base = norm(prefixo).replace(/\/$/, '');
      const out = [];
      async function andar(dir) {
        let itens;
        try { itens = await readdir(abs(dir), { withFileTypes: true }); } catch { return; }
        for (const i of itens) {
          const rel = `${dir}/${i.name}`;
          if (i.isDirectory()) await andar(rel); else out.push(rel);
        }
      }
      await andar(base);
      return out;
    }
  };
}

export function fonteMemoria(mapa) {
  const m = new Map(Object.entries(mapa).map(([k, v]) => [norm(k), v]));
  return {
    async ler(p) {
      const k = norm(p);
      if (!m.has(k)) throw Object.assign(new Error(`ENOENT: ${k}`), { code: 'ENOENT' });
      return m.get(k);
    },
    async existe(p) { return m.has(norm(p)); },
    async listar(prefixo) {
      const pre = norm(prefixo);
      return [...m.keys()].filter((k) => k.startsWith(pre));
    }
  };
}

// Arquivos JSON do tema começam com um comentário /* ... */ gerado pela Shopify.
export function parseJson(texto) {
  const t = texto.trimStart();
  const corpo = t.startsWith('/*') ? t.slice(t.indexOf('*/') + 2) : t;
  return JSON.parse(corpo);
}
export async function lerJson(fonte, caminho) {
  return parseJson(await fonte.ler(caminho));
}

/** Fonte que serve `mapa` (caminho → texto) por cima de `base`: arquivos do simulador entram como se fossem do tema. */
export function sobrepor(base, mapa) {
  const m = new Map(Object.entries(mapa).map(([k, v]) => [norm(k), v]));
  return {
    async ler(p) { const k = norm(p); return m.has(k) ? m.get(k) : base.ler(p); },
    async existe(p) { return m.has(norm(p)) || base.existe(p); },
    async listar(prefixo) {
      const pre = norm(prefixo);
      const extra = [...m.keys()].filter((k) => k.startsWith(pre));
      return [...new Set([...(await base.listar(prefixo)), ...extra])];
    }
  };
}
