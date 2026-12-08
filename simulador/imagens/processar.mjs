// Converte as fotos de origem em webp de 320, 640 e 1024 px (nunca amplia) e devolve o manifesto.
// Uso: node imagens/processar.mjs <pasta-de-fotos> <destino>
import { readdirSync, mkdirSync, existsSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import sharp from 'sharp';

const LARGURAS = [320, 640, 1024];

/** Nomes de loja virtual passam de 260 caracteres: o Windows exige o prefixo \\?\ para abri-los. */
function caminhoLongo(p) {
  const abs = path.resolve(p);
  return process.platform === 'win32' && abs.length > 240 && !abs.startsWith('\\\\?\\') ? `\\\\?\\${abs}` : abs;
}

/** Acha o único arquivo cujo nome contém o fragmento (na pasta e em <pasta>/Titular). */
export function resolverArquivo(origem, fragmento) {
  const achados = [];
  for (const dir of [origem, path.join(origem, 'Titular')]) {
    if (!existsSync(dir)) continue;
    for (const f of readdirSync(dir, { withFileTypes: true })) {
      if (f.isFile() && !f.name.endsWith('.mp4') && f.name.toLowerCase().includes(fragmento.toLowerCase())) {
        achados.push(path.join(dir, f.name));
      }
    }
  }
  if (achados.length !== 1) throw new Error(`"${fragmento}" casa com ${achados.length} arquivos: ${achados.join(' | ')}`);
  return caminhoLongo(achados[0]);
}

/** @param lista {nome, fragmento, larguras?}[]  @returns {Promise<Record<string,{larguras:number[],largura:number,altura:number}>>} */
export async function processarImagens(origem, destino, lista) {
  mkdirSync(destino, { recursive: true });
  const manifesto = {};
  for (const item of lista) {
    const arquivo = resolverArquivo(origem, item.fragmento);
    const meta = await sharp(arquivo).metadata();
    const alvo = item.larguras || LARGURAS;
    let larguras = alvo.filter((w) => w <= meta.width);
    if (larguras.length === 0) larguras = [meta.width];
    else if (larguras[larguras.length - 1] < Math.min(meta.width, alvo[alvo.length - 1])) larguras.push(Math.min(meta.width, alvo[alvo.length - 1]));
    for (const w of larguras) {
      await sharp(arquivo).resize({ width: w, withoutEnlargement: true }).webp({ quality: 82 })
        .toFile(path.join(destino, `${item.nome}-${w}.webp`));
    }
    manifesto[item.nome] = { larguras, largura: meta.width, altura: meta.height };
  }
  return manifesto;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log('Use: node dados/gerar.mjs [pasta-de-fotos] (processa as imagens e gera os dados).');
}
