// Servidor estático de teste que imita a Hostinger: pastas com index.html, 404.html e as regras do .htaccess.
// Uso: node testes/servidor.mjs [pasta] [porta]
import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const TIPOS = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png',
  '.mp4': 'video/mp4', '.txt': 'text/plain', '.webmanifest': 'application/manifest+json'
};

async function existe(p) { try { return (await stat(p)).isFile() ? p : null; } catch { return null; } }

async function resolver(raiz, url) {
  let p = decodeURIComponent(url.split('?')[0]);
  if (p.includes('..')) return null;
  const direto = await existe(path.join(raiz, p));
  if (direto) return direto;
  const idx = await existe(path.join(raiz, p, 'index.html'));
  if (idx) return idx;
  let m = p.match(/^\/account\/orders\/[^/]+\/?$/);
  if (m) return existe(path.join(raiz, 'account/orders/_/index.html'));
  m = p.match(/^\/discount\/[^/]+\/?$/);
  if (m) return existe(path.join(raiz, 'discount/_/index.html'));
  m = p.match(/^\/collections\/([^/]+)\/[^/]+\/?$/);
  if (m) return existe(path.join(raiz, 'collections', m[1], 'index.html'));
  return null;
}

export function servir(raiz, porta = 0) {
  const srv = http.createServer(async (req, res) => {
    const arq = await resolver(raiz, req.url);
    if (!arq) {
      const nf = await existe(path.join(raiz, '404.html'));
      res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(nf ? await readFile(nf) : 'não encontrado');
      return;
    }
    res.writeHead(200, { 'Content-Type': TIPOS[path.extname(arq)] || 'application/octet-stream' });
    res.end(await readFile(arq));
  });
  return new Promise((ok) => srv.listen(porta, () => ok({ srv, porta: srv.address().port, fechar: () => new Promise((f) => srv.close(f)) })));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const aqui = path.dirname(fileURLToPath(import.meta.url));
  const raiz = path.resolve(process.argv[2] || path.join(aqui, '../dist'));
  const { porta } = await servir(raiz, Number(process.argv[3] || 4173));
  console.log(`http://localhost:${porta}  (${raiz})`);
}
