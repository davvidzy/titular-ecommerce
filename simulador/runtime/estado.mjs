// Estado do simulador (carrinho, cliente, pedidos) em localStorage. Tudo aqui tolera storage ausente, bloqueado ou corrompido.
import { estadoVazio } from '../engine/loja.mjs';
import { PASSOS, ENTREGAS, CAMPOS_DADOS } from './checkout.mjs';

export const CHAVE = 'titular-sim-v1';

/** Aceita qualquer coisa e devolve um Estado válido, completando o que faltar. */
export function normalizar(raw) {
  const base = estadoVazio();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return base;
  const c = raw.carrinho && typeof raw.carrinho === 'object' ? raw.carrinho : {};
  base.carrinho.itens = (Array.isArray(c.itens) ? c.itens : [])
    .filter((i) => i && Number.isInteger(i.variant_id) && Number.isInteger(i.quantidade) && i.quantidade > 0)
    .map((i) => ({
      variant_id: i.variant_id,
      quantidade: i.quantidade,
      propriedades: i.propriedades && typeof i.propriedades === 'object' && !Array.isArray(i.propriedades) ? i.propriedades : {}
    }));
  base.carrinho.cupom = typeof c.cupom === 'string' && c.cupom ? c.cupom : null;
  base.carrinho.nota = typeof c.nota === 'string' ? c.nota : '';
  base.cliente = raw.cliente && typeof raw.cliente === 'object' && !Array.isArray(raw.cliente) ? raw.cliente : null;
  base.pedidos = Array.isArray(raw.pedidos) ? raw.pedidos.filter((p) => p && typeof p === 'object') : [];
  // Checkout em andamento: só campos conhecidos (dados de entrega). Dados de cartão nunca entram no estado.
  const k = raw.checkout && typeof raw.checkout === 'object' && !Array.isArray(raw.checkout) ? raw.checkout : null;
  if (k) {
    const d = k.dados && typeof k.dados === 'object' ? k.dados : {};
    base.checkout = {
      passo: PASSOS.includes(k.passo) ? k.passo : 'dados',
      dados: Object.fromEntries(CAMPOS_DADOS.filter((c) => typeof d[c] === 'string').map((c) => [c, d[c]])),
      entrega: ENTREGAS.includes(k.entrega) ? k.entrega : null
    };
  }
  base.ultimoPedido = Number.isInteger(raw.ultimoPedido) ? raw.ultimoPedido : null;
  return base;
}

export function criarArmazenamento(storage) {
  return {
    ler() {
      try {
        const txt = storage && storage.getItem(CHAVE);
        return normalizar(txt ? JSON.parse(txt) : null);
      } catch {
        return estadoVazio();
      }
    },
    gravar(estado) {
      try { if (storage) storage.setItem(CHAVE, JSON.stringify(estado)); } catch { /* storage cheio ou bloqueado: segue sem salvar */ }
    },
    limpar() {
      try { if (storage) storage.removeItem(CHAVE); } catch { /* idem */ }
    }
  };
}
