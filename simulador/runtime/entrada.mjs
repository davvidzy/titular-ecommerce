// Ponto de entrada do simulador no navegador (vira dist/assets/simulador.js).
import { fonteMemoria } from '../engine/fonte.mjs';
import { criarMotorDaLoja } from '../engine/loja.mjs';
import { criarArmazenamento } from './estado.mjs';
import { rotasCarrinho, guardaDeDesconto } from './carrinho.mjs';
import { rotasBusca } from './busca.mjs';
import { formulariosCheckout, guardaDeCheckout, focarEtapa } from './checkout.mjs';
import { formulariosConta, guardaDeConta, ligarOferta } from './conta.mjs';
import { criarContexto, instalarFetch, instalarFormularios, hidratar } from './roteador.mjs';

export const rotasFetch = [...rotasCarrinho, ...rotasBusca];
export const formularios = { ...formulariosConta, ...formulariosCheckout };

async function iniciar() {
  const [tema, dados] = await Promise.all([
    fetch('/assets/tema.json').then((r) => r.json()),
    fetch('/dados/dados.json').then((r) => r.json())
  ]);
  const { conteudo, ...soDados } = dados;
  const motor = await criarMotorDaLoja({ fonte: fonteMemoria(tema), dados: soDados, conteudo });
  let storage = null;
  try { storage = window.localStorage; } catch { storage = null; }
  const armazenamento = criarArmazenamento(storage);
  const ctx = criarContexto({ motor, dados: soDados, armazenamento });
  ctx.guardas = [guardaDeConta, guardaDeDesconto, guardaDeCheckout];
  ctx.aposRender = [ligarOferta, focarEtapa];
  instalarFetch(window, ctx, rotasFetch);
  instalarFormularios(document, window, ctx, formularios);
  window.__sim = { ...ctx, rotasFetch, formularios };
  await hidratar(document, ctx, window);
  document.documentElement.setAttribute('data-sim-pronto', '');
  window.__simAtivo = true;
  if (window.__simLiberar) window.__simLiberar();
}

iniciar().catch((e) => {
  console.error('simulador:', e);
  if (window.__simLiberar) window.__simLiberar(); // não deixa pedidos da loja pendurados se o simulador falhar
});
