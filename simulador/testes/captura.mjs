// Tira screenshot de uma URL com o Chrome instalado. Uso: node testes/captura.mjs <url> <saida.png> [largura=1440] [altura=900] [cheia=1]
import puppeteer from 'puppeteer-core';

export const CHROME = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';

export async function capturar(url, saida, largura = 1440, altura = 900, cheia = true, antes) {
  const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox'] });
  try {
    const page = await browser.newPage();
    const erros = [];
    page.on('console', (m) => { if (m.type() === 'error') erros.push(m.text()); });
    page.on('pageerror', (e) => erros.push(String(e)));
    await page.setViewport({ width: largura, height: altura });
    await page.goto(url, { waitUntil: 'networkidle0' });
    if (antes) await antes(page);
    // rola a página para disparar animações de entrada ao rolar
    await page.evaluate(async () => {
      for (let y = 0; y < document.body.scrollHeight; y += 600) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 60)); }
      window.scrollTo(0, 0);
    });
    // mostra o que aparece só ao rolar e carrega as imagens preguiçosas
    await page.evaluate(async () => {
      document.querySelectorAll('[data-reveal]').forEach((e) => e.classList.add('is-revealed'));
      document.querySelectorAll('img[loading="lazy"]').forEach((i) => { i.loading = 'eager'; });
      await Promise.all([...document.images].map((i) => (i.complete ? null : new Promise((r) => { i.onload = i.onerror = r; }))));
    });
    await new Promise((r) => setTimeout(r, 400));
    await page.screenshot({ path: saida, fullPage: cheia });
    return erros;
  } finally {
    await browser.close();
  }
}

if (process.argv[1] && process.argv[1].endsWith('captura.mjs')) {
  const [url, saida, l, a, c] = process.argv.slice(2);
  const erros = await capturar(url, saida, Number(l || 1440), Number(a || 900), c !== '0');
  console.log(erros.length ? `erros no console:\n${erros.join('\n')}` : 'sem erros no console');
}
