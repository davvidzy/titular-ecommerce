// Monta o motor Liquid já ligado aos dados da Titular (usado no build em Node e no navegador).
import { createEngine } from './index.mjs';
import { montarGlobais, resolverTipoSetting } from './objetos.mjs';
import { montarGlobaisCheckout } from '../runtime/checkout.mjs';

export const estadoVazio = () => ({ carrinho: { itens: [], cupom: null, nota: '' }, cliente: null, pedidos: [], checkout: null, ultimoPedido: null });

/**
 * @param fonte    leitor de arquivos do tema
 * @param dados    JSONs de dados (produtos, colecoes, menus, paginas, avaliacoes, politicas, cupons, loja, imagens)
 * @param conteudo trocas de settings que o admin da Shopify guardava (dados/conteudo.json)
 */
export function criarMotorDaLoja({ fonte, dados, conteudo = {} }) {
  return createEngine({
    fonte,
    dados,
    sobrescritas: conteudo,
    resolverTipoSetting,
    extras: { imagens: dados.imagens },
    globais: (req, settings) => {
      const estado = req.estado || estadoVazio();
      return { ...montarGlobais(dados, estado, req), ...montarGlobaisCheckout(req, estado, dados, settings) };
    }
  });
}
