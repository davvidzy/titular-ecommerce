// Conta em modo demonstração: login, cadastro, endereços, recuperação de senha, contato e newsletter.
// Nada sai do navegador e a senha nunca é guardada: só e-mail e nome ficam no estado.
import { esc } from '../engine/filtros.mjs';


const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const texto = (v) => (typeof v === 'string' ? v.trim() : '');
const campo = (corpo, grupo, nome) => texto(corpo?.[grupo]?.[nome]);

/** `form.errors` no formato da Shopify: lista de campos com `.messages` e `.translated_fields`. */
function erros(mensagens, traduzidos = {}) {
  const lista = Object.keys(mensagens);
  lista.messages = { ...mensagens };
  lista.translated_fields = { ...traduzidos };
  return lista;
}
const falha = (tipo, mensagens, values, traduzidos, extra = {}) => ({ formState: { tipo, errors: erros(mensagens, traduzidos), values, ...extra } });
const sucesso = (tipo, extra = {}) => ({ formState: { tipo, posted_successfully: true, ...extra } });

/** "maria.silva@x.com" → "Maria". */
function nomeDoEmail(email) {
  const parte = email.split('@')[0].split(/[^\p{L}]+/u).find(Boolean) || 'Cliente';
  return parte.charAt(0).toUpperCase() + parte.slice(1).toLowerCase();
}
function idDoEmail(email) {
  let h = 0;
  for (const ch of email) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return 100000 + (h % 900000);
}

/** POST /account/login: aceita qualquer e-mail válido com qualquer senha não vazia. */
export function entrar(corpo, estado) {
  const email = campo(corpo, 'customer', 'email');
  const senha = typeof corpo?.customer?.password === 'string' ? corpo.customer.password : '';
  if (!email || !senha) return falha('customer_login', { form: 'Informe e-mail e senha.' }, { email });
  if (!EMAIL.test(email)) return falha('customer_login', { form: 'Informe um e-mail válido.' }, { email });
  const atual = estado.cliente && estado.cliente.email === email ? estado.cliente : null;
  const cliente = atual || { id: idDoEmail(email), email, first_name: nomeDoEmail(email), last_name: '', addresses: [] };
  return { estado: { ...estado, cliente }, redirect: '/account' };
}

/** POST /account: cria o cliente com nome e e-mail (a senha só é conferida como não vazia). */
export function cadastrar(corpo, estado) {
  const email = campo(corpo, 'customer', 'email');
  const senha = typeof corpo?.customer?.password === 'string' ? corpo.customer.password : '';
  const nome = campo(corpo, 'customer', 'first_name');
  const sobrenome = campo(corpo, 'customer', 'last_name');
  if (!EMAIL.test(email)) return falha('create_customer', { email: 'não é válido.' }, { email, first_name: nome }, { email: 'e-mail' });
  if (!senha) return falha('create_customer', { password: 'não pode ficar em branco.' }, { email, first_name: nome }, { password: 'senha' });
  const cliente = { id: idDoEmail(email), email, first_name: nome || nomeDoEmail(email), last_name: sobrenome, addresses: [] };
  return { estado: { ...estado, cliente }, redirect: '/account' };
}

/** Sair: zera o cliente e mantém carrinho e pedidos (que ficam só neste navegador). */
export function sair(_corpo, estado) {
  return { estado: { ...estado, cliente: null }, redirect: '/' };
}

/** POST /account/addresses: adiciona um endereço ao cliente da sessão. */
export function adicionarEndereco(corpo, estado) {
  if (!estado.cliente) return { redirect: '/account/login' };
  const a = (n) => campo(corpo, 'address', n);
  if (!a('address1')) return falha('customer_address', { address1: 'não pode ficar em branco.' }, { first_name: a('first_name'), zip: a('zip'), city: a('city') }, { address1: 'endereço' });
  const existentes = estado.cliente.addresses || [];
  const novo = {
    id: existentes.reduce((m, x) => Math.max(m, x.id || 0), 0) + 1,
    first_name: a('first_name'), last_name: '', zip: a('zip'), address1: a('address1'), city: a('city'), country: a('country') || 'Brazil'
  };
  return { estado: { ...estado, cliente: { ...estado.cliente, addresses: [...existentes, novo] } }, redirect: '/account/addresses' };
}

/** POST /account/recover: só mostra a confirmação, nenhum e-mail é enviado. */
export function recuperar(corpo) {
  const email = texto(corpo?.email) || campo(corpo, 'customer', 'email');
  if (!EMAIL.test(email)) return falha('recover_customer_password', { form: 'Informe um e-mail válido.' }, { email });
  return sucesso('recover_customer_password');
}

/** Formulário de contato (também usado pelo formulário de avaliação): simula o envio. `extra.id` = id do <form>. */
export function contato(corpo, _estado, _dados, extra = {}) {
  const email = campo(corpo, 'contact', 'email');
  if (email && !EMAIL.test(email)) return falha('contact', { email: 'não é válido.' }, { email }, { email: 'e-mail' }, { id: extra.id });
  return sucesso('contact', { id: extra.id });
}

/** Pop-up de oferta (form 'customer'): simula a inscrição; o cupom aparece no próprio pop-up. */
export function assinarNovidades(corpo) {
  const email = campo(corpo, 'contact', 'email');
  if (!EMAIL.test(email)) return falha('customer', { email: 'não é válido.' }, { email }, { email: 'e-mail' });
  return sucesso('customer');
}

const COM_SESSAO = new Set(['account', 'addresses', 'order']);
const SEM_SESSAO = new Set(['login', 'register']);

/**
 * Regras de acesso ao carregar uma página: devolve { redirect, estado?, main? } ou null.
 * `main` é um HTML que substitui o conteúdo da página.
 */
export function guardaDeConta(rota, estado) {
  const { tipo, numero } = rota.recurso || {};
  if (tipo === 'logout') return { estado: { ...estado, cliente: null }, redirect: '/' };
  if (COM_SESSAO.has(tipo) && !estado.cliente) return { redirect: '/account/login' };
  if (SEM_SESSAO.has(tipo) && estado.cliente) return { redirect: '/account' };
  if (tipo === 'order' && !(estado.pedidos || []).some((p) => p.name === `#${numero}`)) {
    return {
      main: '<section class="page-width account stack--lg">'
        + '<a href="/account" class="text-label">← Voltar para meus pedidos</a>'
        + '<h1 class="text-h1">Pedido não encontrado</h1>'
        + `<p class="text-body">Não achamos o pedido ${esc(numero)} neste navegador. Os pedidos ficam salvos só neste navegador.</p>`
        + '<a href="/account" class="button text-label">Ver meus pedidos</a></section>'
    };
  }
  return null;
}

/** Tratadores de formulário ligados ao roteador: tipo do `{% form %}` → (ctx) => resultado. */
export const formulariosConta = {
  customer_login: (c) => entrar(c.corpo, c.estado, c.dados),
  create_customer: (c) => cadastrar(c.corpo, c.estado, c.dados),
  customer_address: (c) => adicionarEndereco(c.corpo, c.estado, c.dados),
  recover_customer_password: (c) => recuperar(c.corpo, c.estado, c.dados),
  contact: (c) => contato(c.corpo, c.estado, c.dados, { id: c.form?.id }),
  customer: (c) => assinarNovidades(c.corpo, c.estado, c.dados)
};

/**
 * Pop-up de oferta re-renderizado em estado "inscrito": repete o que o global.js faz ao carregar
 * (lembrar a inscrição e ligar o botão de copiar o cupom), já que o pop-up novo é outro elemento.
 */
export function ligarOferta(raiz, _rota, janela) {
  const popup = raiz.querySelector('[data-offer-popup][data-offer-subscribed]');
  if (!popup) return;
  try { janela.localStorage.setItem('titular-offer', JSON.stringify({ subscribed: true })); } catch { /* storage bloqueado */ }
  const copiar = popup.querySelector('[data-offer-copy]');
  if (!copiar) return;
  copiar.addEventListener('click', () => {
    const codigo = popup.querySelector('[data-offer-code]').textContent.trim();
    const feito = () => { copiar.textContent = copiar.getAttribute('data-label-copied'); };
    if (janela.navigator.clipboard) janela.navigator.clipboard.writeText(codigo).then(feito, () => {});
    else feito();
  });
}
