// Abre uma URL no Chrome e imprime respostas com erro HTTP, erros de console e o resultado de uma expressão JS.
// Uso: node testes/depurar.mjs <url> "<expressão JS avaliada na página>" [largura]
import puppeteer from 'puppeteer-core';
import { CHROME } from './captura.mjs';

const [url, expr = 'document.title', largura = '1440'] = process.argv.slice(2);
const b = await puppeteer.launch({ executablePath: CHROME, headless: true });
const p = await b.newPage();
await p.setViewport({ width: Number(largura), height: 900 });
p.on('response', (r) => { if (r.status() >= 400) console.log('HTTP', r.status(), r.url()); });
p.on('console', (m) => { if (m.type() === 'error') console.log('console.error:', m.text()); });
p.on('pageerror', (e) => console.log('pageerror:', String(e)));
await p.goto(url, { waitUntil: 'networkidle0' });
console.log(JSON.stringify(await p.evaluate(expr), null, 1));
await b.close();
