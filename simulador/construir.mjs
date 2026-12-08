// Gera simulador/dist/: páginas estáticas da loja Titular + assets + dados para o simulador do navegador.
// Uso: node construir.mjs [--tema <raiz>] [--dados <pasta>] [--saida <pasta>]
import { readFileSync, writeFileSync, mkdirSync, cpSync, rmSync, existsSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import { fonteDisco, sobrepor } from './engine/fonte.mjs';
import { criarMotorDaLoja, estadoVazio } from './engine/loja.mjs';

const aqui = path.dirname(fileURLToPath(import.meta.url));
const lerJson = (p) => JSON.parse(readFileSync(p, 'utf8'));
const LAYOUT_CHECKOUT = 'layout/checkout.liquid';
// Arquivos do simulador que entram na fonte do tema (caminho no tema → arquivo em simulador/paginas).
const ARQUIVOS_SIM = {
  [LAYOUT_CHECKOUT]: 'layout-checkout.liquid',
  'sections/sim-checkout.liquid': 'checkout.liquid',
  'sections/sim-confirmado.liquid': 'confirmado.liquid',
  'snippets/sim-campo.liquid': 'campo.liquid'
};
const TEMPLATES_SIM = { checkout: 'sim-checkout', confirmado: 'sim-confirmado' };

/** Páginas do simulador (checkout e pedido confirmado) como mapa de caminho do tema → conteúdo. */
export function carregarPaginasSim() {
  const mapa = {};
  for (const [destino, arquivo] of Object.entries(ARQUIVOS_SIM)) mapa[destino] = readFileSync(path.join(aqui, 'paginas', arquivo), 'utf8');
  for (const [nome, secao] of Object.entries(TEMPLATES_SIM)) {
    mapa[`templates/${nome}.json`] = JSON.stringify({ sections: { [secao]: { type: secao, settings: {} } }, order: [secao] });
  }
  return mapa;
}

const TAGS_VERSAO = ['camisa-torcedor', 'camisa-jogador', 'retro'];

export function carregarDados(dir) {
  const d = {};
  for (const k of ['produtos', 'colecoes', 'menus', 'paginas', 'avaliacoes', 'politicas', 'cupons', 'loja', 'imagens']) {
    d[k] = lerJson(path.join(dir, `${k}.json`));
  }
  return d;
}

/** Todas as rotas estáticas: { url, arquivo, template, recurso, titulo }. */
export function listarRotas(dados) {
  const r = [];
  const add = (url, template, recurso = {}, titulo = '', layout) => {
    const arquivo = url === '/404.html' ? '404.html' : `${url === '/' ? '' : url.slice(1) + '/'}index.html`;
    r.push({ url, arquivo, template, recurso, titulo, layout });
  };
  add('/', 'index', { tipo: 'index' }, 'Camisas de futebol');
  add('/collections', 'list-collections', { tipo: 'collections' }, 'Coleções');
  const colecoes = ['all', ...dados.colecoes.map((c) => c.handle)];
  for (const h of colecoes) {
    add(`/collections/${h}`, 'collection', { tipo: 'collection', handle: h });
    for (const tag of TAGS_VERSAO) add(`/collections/${h}/${tag}`, 'collection', { tipo: 'collection', handle: h, tag });
  }
  for (const p of dados.produtos) add(`/products/${p.handle}`, 'product', { tipo: 'product', handle: p.handle });
  for (const pg of dados.paginas) add(`/pages/${pg.handle}`, pg.template, { tipo: 'page', handle: pg.handle });
  for (const po of dados.politicas) {
    add(`/policies/${po.handle}`, 'page', { tipo: 'policy', handle: po.handle }, po.title);
  }
  add('/404.html', '404', { tipo: '404' }, 'Página não encontrada');
  // cascas das rotas dinâmicas: o simulador do navegador as renderiza com o estado salvo
  add('/cart', 'cart', { tipo: 'cart' }, 'Carrinho');
  add('/search', 'search', { tipo: 'search' }, 'Busca');
  add('/account', 'customers/account', { tipo: 'account' }, 'Minha conta');
  add('/account/login', 'customers/login', { tipo: 'login' }, 'Entrar');
  add('/account/register', 'customers/register', { tipo: 'register' }, 'Criar conta');
  add('/discount/_', 'cart', { tipo: 'discount' }, 'Aplicando desconto');
  add('/account/logout', 'customers/login', { tipo: 'logout' }, 'Saindo');
  add('/account/addresses', 'customers/addresses', { tipo: 'addresses' }, 'Endereços');
  add('/account/orders/_', 'customers/order', { tipo: 'order', numero: '_' }, 'Pedido');
  // checkout simulado: layout próprio (só logo), páginas em simulador/paginas
  add('/checkout', 'checkout', { tipo: 'checkout' }, 'Finalizar compra', LAYOUT_CHECKOUT);
  add('/checkout/confirmado', 'confirmado', { tipo: 'confirmado' }, 'Pedido confirmado', LAYOUT_CHECKOUT);
  return r;
}

// Mesmas regras do .htaccess, para a Vercel. Rewrites só valem quando não existe arquivo no caminho.
const VERCEL = {
  rewrites: [
    { source: '/account/orders/:numero', destination: '/account/orders/_/index.html' },
    { source: '/discount/:codigo', destination: '/discount/_/index.html' },
    { source: '/collections/:handle/:tag', destination: '/collections/:handle/index.html' }
  ],
  headers: [{ source: '/(.*)', headers: [{ key: 'X-Robots-Tag', value: 'noindex' }] }]
};

const HTACCESS = `Options -Indexes
DirectoryIndex index.html
ErrorDocument 404 /404.html
RewriteEngine On
# Página de pedido: uma casca só atende qualquer número
RewriteRule ^account/orders/[^/]+/?$ /account/orders/_/index.html [L]
# Link de desconto: uma casca só atende qualquer código
RewriteRule ^discount/[^/]+/?$ /discount/_/index.html [L]
# Coleção com tag desconhecida cai na própria coleção
RewriteCond %{REQUEST_FILENAME} !-f
RewriteCond %{REQUEST_FILENAME} !-d
RewriteRule ^collections/([^/]+)/[^/]+/?$ /collections/$1/index.html [L]
`;

/** Procura sinais de erro no HTML visível (sem <script> e <style>). */
export function verificar(html) {
  const visivel = html.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<style[\s\S]*?<\/style>/g, '');
  const achados = [];
  for (const re of [/Liquid error[^<]*/, /Translation missing[^<]*/, /\[object Object\]/, />\s*undefined\s*</, /="undefined"/, /\bNaN\b/]) {
    const m = visivel.match(re);
    if (m) achados.push(m[0].slice(0, 120));
  }
  return achados;
}

function injetar(html, rota, preFetch) {
  const rotaJson = JSON.stringify({ template: rota.template, recurso: rota.recurso, url: rota.url }).replace(/</g, '\\u003c');
  return html
    .replace(/<head(\s[^>]*)?>/, (m) => `${m}\n<script>${preFetch}</script>`)
    .replace('</head>', '<meta name="robots" content="noindex">\n<link rel="stylesheet" href="/assets/simulador.css">\n</head>')
    .replace('</body>', `<script type="application/json" id="sim-rota">${rotaJson}</script>\n<script type="module" src="/assets/simulador.js"></script>\n</body>`);
}

function juntarTema(raizTema, fonteLista, paginasSim) {
  const mapa = {};
  for (const p of fonteLista) mapa[p] = paginasSim[p] ?? readFileSync(path.join(raizTema, p), 'utf8');
  return mapa;
}

export async function construir({ raizTema, dados: dadosDir, saida }) {
  const avisos = [];
  rmSync(saida, { recursive: true, force: true });
  mkdirSync(saida, { recursive: true });

  const dados = carregarDados(dadosDir);
  const conteudo = lerJson(path.join(aqui, 'dados', 'conteudo.json'));
  const paginasSim = carregarPaginasSim();
  const fonte = sobrepor(fonteDisco(raizTema), paginasSim);
  const motor = await criarMotorDaLoja({ fonte, dados, conteudo });
  const preFetch = readFileSync(path.join(aqui, 'runtime', 'pre-fetch.js'), 'utf8').trim();
  const rotas = listarRotas(dados);

  for (const rota of rotas) {
    const extras = {};
    if (rota.recurso.tipo === 'policy') {
      const po = dados.politicas.find((x) => x.handle === rota.recurso.handle);
      extras.page = { id: 0, handle: po.handle, title: po.title, url: rota.url, content: po.body, template_suffix: '' };
    }
    let html;
    try {
      ({ html } = await motor.renderizarPagina({
        template: rota.template, layout: rota.layout, url: rota.url, query: {}, recurso: rota.recurso, titulo: rota.titulo, estado: estadoVazio(), extras
      }));
    } catch (e) {
      avisos.push(`${rota.url}: ${e.message}`);
      continue;
    }
    html = injetar(html, rota, preFetch);
    for (const a of verificar(html)) avisos.push(`${rota.url}: ${a}`);
    const destino = path.join(saida, rota.arquivo);
    mkdirSync(path.dirname(destino), { recursive: true });
    writeFileSync(destino, html);
  }

  // assets do tema, imagens, dados e tema empacotado para o navegador
  cpSync(path.join(raizTema, 'assets'), path.join(saida, 'assets'), { recursive: true });
  if (existsSync(path.join(dadosDir, 'imagens'))) cpSync(path.join(dadosDir, 'imagens'), path.join(saida, 'imagens'), { recursive: true });
  mkdirSync(path.join(saida, 'dados'), { recursive: true });
  writeFileSync(path.join(saida, 'dados', 'dados.json'), JSON.stringify({ ...dados, conteudo }));
  const arquivosTema = [
    'layout/theme.liquid', LAYOUT_CHECKOUT, 'locales/pt-BR.default.json', 'config/settings_schema.json', 'config/settings_data.json',
    ...(await fonte.listar('sections/')), ...(await fonte.listar('snippets/')), ...(await fonte.listar('templates/'))
  ];
  writeFileSync(path.join(saida, 'assets', 'tema.json'), JSON.stringify(juntarTema(raizTema, [...new Set(arquivosTema)], paginasSim)));
  cpSync(path.join(aqui, 'runtime', 'simulador.css'), path.join(saida, 'assets', 'simulador.css'));
  writeFileSync(path.join(saida, 'robots.txt'), 'User-agent: *\nDisallow: /\n');
  writeFileSync(path.join(saida, '.htaccess'), HTACCESS);
  writeFileSync(path.join(saida, 'vercel.json'), JSON.stringify(VERCEL, null, 2));

  // runtime do navegador (Tarefa 8)
  const entrada = path.join(aqui, 'runtime', 'entrada.mjs');
  if (existsSync(entrada)) {
    const { build } = await import('esbuild');
    await build({
      entryPoints: [entrada], bundle: true, format: 'esm', platform: 'browser', minify: true, external: ['node:*'],
      outfile: path.join(saida, 'assets', 'simulador.js'), logLevel: 'warning'
    });
  }
  return { rotas: rotas.map((r) => ({ url: r.url, arquivo: r.arquivo })), avisos };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const arg = (n, d) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d; };
  const r = await construir({
    raizTema: path.resolve(arg('--tema', path.join(aqui, '..'))),
    dados: path.resolve(arg('--dados', path.join(aqui, 'dados', 'saida'))),
    saida: path.resolve(arg('--saida', path.join(aqui, 'dist')))
  });
  console.log(`${r.rotas.length} páginas geradas.`);
  if (r.avisos.length) {
    console.error(`${r.avisos.length} aviso(s):\n${r.avisos.slice(0, 40).join('\n')}`);
    process.exit(1);
  }
}
