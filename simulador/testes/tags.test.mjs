import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fonteMemoria } from '../engine/fonte.mjs';
import { createEngine } from '../engine/index.mjs';

const dados = { shop: {}, produtos: [], colecoes: [], menus: {}, paginas: [], avaliacoes: [], politicas: [], cupons: [] };

async function render(tpl, vars = {}, query = {}) {
  const e = await createEngine({
    fonte: fonteMemoria({ 'locales/pt-BR.default.json': '{}', 'templates/x.liquid': tpl }),
    dados,
    globais: () => ({ current_page: Number([].concat(query.page ?? 1)[0]), request: { path: '/collections/x' }, ...vars })
  });
  return (await e.renderizarTemplate({ template: 'x', url: '/collections/x', query })).trim();
}

const itens = (n) => Array.from({ length: n }, (_, i) => ({ id: i + 1 }));

test('form customer_login aponta para /account/login e marca o tipo', async () => {
  const h = await render("{% form 'customer_login' %}<b>ok</b>{% endform %}");
  assert.match(h, /^<form method="post" action="\/account\/login"/);
  assert.match(h, /data-sim-form="customer_login"/);
  assert.match(h, /<input type="hidden" name="form_type" value="customer_login">/);
  assert.match(h, /<b>ok<\/b><\/form>$/);
});

test('form product mantém class e aponta para /cart/add', async () => {
  const h = await render("{% form 'product', product, class: 'x', id: 'f1' %}<i></i>{% endform %}", { product: { id: 1 } });
  assert.match(h, /action="\/cart\/add"/);
  assert.match(h, /class="x"/);
  assert.match(h, /id="f1"/);
  assert.match(h, /enctype="multipart\/form-data"/);
});

test('form expõe form.errors falso e posted_successfully? falso', async () => {
  const h = await render("{% form 'contact' %}{% if form.errors %}E{% else %}N{% endif %}{% if form.posted_successfully? %}S{% else %}F{% endif %}{% endform %}");
  assert.match(h, /NF<\/form>$/);
});

test('form usa o estado enviado (erros e sucesso) quando vem do runtime', async () => {
  const h = await render("{% form 'contact' %}{% if form.posted_successfully? %}S{% endif %}{{ form.email }}{{ form.errors.messages.email }}{% endform %}",
    { form_state: { tipo: 'contact', posted_successfully: true, values: { email: 'a@b.c' }, errors: { messages: { email: 'inválido' } } } });
  assert.match(h, /Sa@b\.cinválido<\/form>$/);
});

test('form de tipos usados pelo tema geram action correto', async () => {
  const casos = { cart: '/cart', create_customer: '/account', recover_customer_password: '/account/recover', contact: '/contact#ContactForm', localization: '/localization', customer: '/contact' };
  for (const [tipo, ac] of Object.entries(casos)) {
    const h = await render(`{% form '${tipo}' %}{% endform %}`);
    assert.ok(h.includes(`action="${ac}`), `${tipo}: ${h}`);
  }
});

test('paginate com 17 itens por 24 gera 1 página e 17 itens', async () => {
  const h = await render('{% paginate c.products by 24 %}{{ paginate.pages }}|{{ paginate.items }}|{{ c.products.size }}|{% for p in c.products %}{{ p.id }},{% endfor %}{% endpaginate %}', { c: { products: itens(17) } });
  assert.match(h, /^1\|17\|17\|1,2,/);
});

test('paginate página 2 de 30 itens por 24 mostra 6 itens e o link anterior', async () => {
  const h = await render('{% paginate c.products by 24 %}{{ paginate.current_page }}|{{ c.products.size }}|{{ paginate.previous.url }}|{{ paginate.next.url }}|{{ paginate.current_offset }}{% endpaginate %}',
    { c: { products: itens(30) } }, { page: '2' });
  assert.equal(h, '2|6|/collections/x?page=1||24');
});

test('paginate além da última página devolve lista vazia sem erro', async () => {
  const h = await render('{% paginate c.products by 24 %}{{ c.products.size }}{% endpaginate %}', { c: { products: itens(17) } }, { page: '2' });
  assert.equal(h, '0');
});

test('paginate preserva os outros parâmetros da URL e aceita contagem por variável', async () => {
  const h = await render('{% assign n = 10 %}{% paginate c.products by n %}{{ paginate.pages }}|{{ paginate.next.url }}{% endpaginate %}',
    { c: { products: itens(25) } }, { sort_by: 'price-ascending' });
  assert.equal(h, '3|/collections/x?sort_by=price-ascending&page=2');
});

test('paginate funciona com caminho profundo (shop.metaobjects.avaliacao.values)', async () => {
  const h = await render('{% paginate shop.m.a.values by 2 %}{{ shop.m.a.values.size }}{% endpaginate %}', { shop: { m: { a: { values: itens(5) } } } });
  assert.equal(h, '2');
});

test('form customer_login expõe password_needed (o tema só mostra o campo de senha com ele)', async () => {
  const h = await render("{% form 'customer_login' %}{% if form.password_needed %}SENHA{% endif %}{% endform %}");
  assert.match(h, /SENHA<\/form>$/);
});

test('form_state com id só vale para o formulário com o mesmo id', async () => {
  const estado = { tipo: 'contact', id: 'B', posted_successfully: true };
  const h = await render("{% form 'contact', id: 'A' %}{% if form.posted_successfully? %}S{% else %}N{% endif %}{% endform %}{% form 'contact', id: 'B' %}{% if form.posted_successfully? %}S{% else %}N{% endif %}{% endform %}", { form_state: estado });
  assert.match(h, />N<\/form><form[^>]*id="B"[^>]*>[^<]*<input[^>]*><input[^>]*>S<\/form>$/);
});

test('valores devolvidos ao formulário saem escapados', async () => {
  const h = await render("{% form 'customer' %}{{ form.email }}{% endform %}", { form_state: { tipo: 'customer', values: { email: '"><img src=x>' } } });
  assert.doesNotMatch(h, /<img src=x/);
  assert.match(h, /&quot;&gt;&lt;img src=x&gt;/);
});
