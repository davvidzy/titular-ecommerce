// Gera os JSONs de dados da loja a partir de catalogo.json (escrito à mão) e do manifesto de imagens.
// Uso: node dados/gerar.mjs [pasta-de-fotos]   (processa as imagens e escreve dados/saida/*.json)
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import { handleize } from '../engine/filtros.mjs';

const aqui = path.dirname(fileURLToPath(import.meta.url));

const TAM = {
  Masculina: ['P', 'M', 'G', 'GG', '2GG', '3GG'],
  Feminina: ['P', 'M', 'G', 'GG'],
  Infantil: ['4 anos', '6 anos', '8 anos', '10 anos', '12 anos', '14 anos']
};
const TAG_VERSAO = { Torcedor: 'camisa-torcedor', Jogador: 'camisa-jogador', Retrô: 'retro' };
const LANCAMENTO = ['2025/26', '2026/27', '2026'];

const DESCRICAO = {
  Torcedor: 'Versão torcedor: tecido mais grosso e corte reto, feita para usar todo dia. Se está entre dois tamanhos, leve o maior.',
  Jogador: 'Versão jogador: tecido fino e leve, corte justo, o mesmo modelo de campo. Leve um tamanho acima do que você usa.',
  Retrô: 'Reedição de uma camisa histórica, com o corte da época. O tecido é mais fino que o das versões atuais.'
};

function base(cat) {
  return cat.produtos.map((p, i) => {
    const handle = handleize(`Camisa ${p.clube} ${p.uniforme} ${p.temporada} ${p.versao} ${p.modelagem}`);
    const titulo = `Camisa ${p.clube} ${p.uniforme} ${p.temporada} ${p.versao} ${p.modelagem}`;
    return { ...p, handle, titulo, indice: i };
  });
}

/** Lista o que o processador de imagens precisa produzir: `nome` de saída e `fragmento` do arquivo de origem. */
export function listaDeImagens(cat) {
  const out = [];
  for (const p of base(cat)) p.imagens.forEach((f, n) => out.push({ nome: `${p.handle}-${n + 1}`, fragmento: f }));
  for (const c of cat.clubes) out.push({ nome: `brasao-${c.handle}`, fragmento: c.logo });
  out.push({ nome: 'compartilhamento', fragmento: cat.compartilhamento, larguras: [1200] });
  return out;
}

const linkMenu = (title, url) => ({ title, url, links: [] });

export function gerar(cat, manifesto) {
  const img = (nome, alt) => ({ nome, alt, largura: manifesto[nome].largura, altura: manifesto[nome].altura });
  let varId = 4001;

  const produtos = base(cat).map((p) => {
    const tamanhos = p.tamanhos || TAM[p.modelagem];
    const esgotados = p.esgotados || [];
    const tags = [TAG_VERSAO[p.versao]];
    if (p.mais_vendido) tags.push('mais-vendido');
    const dia = String(28 - p.indice).padStart(2, '0');
    return {
      id: 9001 + p.indice,
      handle: p.handle,
      titulo: p.titulo,
      tipo: 'Camisa',
      vendor: 'Titular',
      tags,
      metafields: {
        clube: p.clube,
        liga: p.liga,
        temporada: p.temporada,
        uniforme: p.uniforme,
        versao: p.versao,
        modelagem: p.modelagem,
        manga: p.manga,
        personalizavel: Boolean(p.personalizavel),
        prazo_dias: p.prazo_dias || (p.versao === 'Retrô' ? 10 : 7)
      },
      imagens: p.imagens.map((_, n) => img(`${p.handle}-${n + 1}`, `${p.titulo}, foto ${n + 1} de ${p.imagens.length}`)),
      variantes: tamanhos.map((t) => ({
        id: varId++,
        tamanho: t,
        preco: p.preco,
        ...(p.comparar_em ? { comparar_em: p.comparar_em } : {}),
        estoque: esgotados.includes(t) ? 0 : 12,
        sku: `TIT-${9001 + p.indice}-${handleize(t).toUpperCase()}`
      })),
      descricao_html: `<p>${p.titulo}. ${DESCRICAO[p.versao]}</p><p>Peça de exemplo da loja fictícia.</p>`,
      criado_em: `2026-11-${dia}T12:00:00Z`,
      _clube_handle: p.clube_handle
    };
  });

  const primeiraFoto = (ref) => {
    const [clubeHandle, versao] = ref.split(':');
    return produtos.find((p) => p._clube_handle === clubeHandle && p.metafields.versao === versao).imagens[0].nome;
  };

  const col = (id, handle, titulo, descricao, regra, imagem) =>
    ({ id, handle, titulo, descricao, ...(imagem ? { imagem } : {}), regra, ordem_padrao: 'best-selling' });

  const colecoes = [
    col(101, 'lancamentos', 'Lançamentos', 'As camisas das temporadas 2025/26 e 2026/27.', { campo: 'temporada', valor: LANCAMENTO }),
    col(102, 'brasileirao', 'Brasileirão', 'Camisas dos clubes brasileiros.', { campo: 'liga', valor: 'Brasileirão' }),
    col(103, 'internacionais', 'Internacionais', 'Premier League, La Liga, Serie A e Bundesliga.', { campo: 'liga', valor: ['Premier League', 'La Liga', 'Serie A', 'Bundesliga'] }),
    col(104, 'selecoes', 'Seleções', 'Camisas de seleções, atuais e históricas.', { campo: 'liga', valor: 'Seleções' }),
    col(105, 'retro', 'Retrô', 'Reedições de camisas históricas.', { campo: 'versao', valor: 'Retrô' }),
    col(106, 'mais-vendidos', 'Mais vendidos', 'As nove camisas mais pedidas da semana.', { campo: 'tag', valor: 'mais-vendido' }),
    ...cat.modelos.map((m, i) =>
      col(110 + i, m.handle, m.titulo, `Todas as camisas ${m.versao.toLowerCase()}.`, { campo: 'versao', valor: m.versao }, primeiraFoto(m.foto))),
    ...cat.clubes.map((c, i) => {
      const clube = produtos.find((p) => p._clube_handle === c.handle).metafields.clube;
      return col(200 + i, c.handle, c.titulo, `Camisas do ${c.titulo}.`, { campo: 'clube', valor: clube }, `brasao-${c.handle}`);
    })
  ];

  const nome = (p) => ({ ...p });
  for (const p of produtos) delete p._clube_handle;

  const H = (handle, titulo, template, html) => ({ id: 300 + 0, handle, title: titulo, template, content: html });
  const tabela = (linhas) =>
    `<table><thead><tr><th>Tamanho</th><th>Peito (cm)</th><th>Comprimento (cm)</th></tr></thead><tbody>${linhas
      .map((l) => `<tr><td>${l[0]}</td><td>${l[1]}</td><td>${l[2]}</td></tr>`).join('')}</tbody></table>`;
  const paginas = [
    H('guia-de-tamanhos', 'Guia de tamanhos', 'page.guia-tamanhos',
      `<h2>Masculina</h2>${tabela([['P', 52, 70], ['M', 54, 72], ['G', 56, 74], ['GG', 58, 76], ['2GG', 60, 78], ['3GG', 62, 80]])}` +
      `<h2>Feminina</h2>${tabela([['P', 46, 62], ['M', 48, 64], ['G', 50, 66], ['GG', 52, 68]])}` +
      `<h2>Infantil</h2>${tabela([['4 anos', 38, 46], ['6 anos', 40, 50], ['8 anos', 42, 54], ['10 anos', 44, 58], ['12 anos', 46, 62], ['14 anos', 48, 66]])}` +
      '<h2>Como medir</h2><p>Estenda uma camisa que serve em você sobre uma mesa. Meça o peito de axila a axila e o comprimento do ombro até a barra. Compare com a tabela. Se ficar entre dois tamanhos, leve o maior.</p>'),
    H('torcedor-x-jogador', 'Torcedor x Jogador', 'page.torcedor-x-jogador',
      '<p>A versão torcedor tem tecido mais grosso e corte reto. A versão jogador tem tecido fino e corte justo, igual ao de campo.</p>'),
    H('frete-e-prazos', 'Frete e prazos', 'page.frete-prazos',
      '<p>O prazo depende da região e conta em dias úteis a partir da confirmação do pagamento. O código de rastreio chega por e-mail assim que o pedido sai.</p>'),
    H('trocas-e-devolucoes', 'Trocas e devoluções', 'page.trocas',
      '<p>Você tem 7 dias para devolver depois de receber. Camisas personalizadas com nome e número não têm troca.</p>'),
    H('rastrear-pedido', 'Rastrear pedido', 'page.rastrear-pedido',
      '<p>Informe o número do pedido e o e-mail da compra para ver onde está sua camisa.</p>'),
    H('faq-e-contato', 'FAQ e contato', 'page.contact', '<p>Não achou a resposta? Fale com a gente pelo formulário ou pelo WhatsApp.</p>'),
    H('sobre', 'Sobre a Titular', 'page',
      '<p>A Titular é uma loja fictícia de camisas de futebol, criada como case de estudo de e-commerce. Nenhuma compra é real.</p>')
  ].map((p, i) => ({ ...p, id: 300 + i }));

  const politicas = [
    { handle: 'privacy-policy', title: 'Política de privacidade', body: '<p>Esta loja é fictícia e não coleta dados de ninguém.</p>' },
    { handle: 'refund-policy', title: 'Política de reembolso', body: '<p>Esta loja é fictícia. Não há vendas, portanto não há reembolsos.</p>' },
    { handle: 'shipping-policy', title: 'Política de envio', body: '<p>Esta loja é fictícia. Nenhum pedido é enviado.</p>' },
    { handle: 'terms-of-service', title: 'Termos de serviço', body: '<p>Uso apenas para estudo. Não digite dados reais.</p>' }
  ];

  const menus = {
    'main-menu': { handle: 'main-menu', title: 'Menu principal', links: [
      linkMenu('Lançamentos', '/collections/lancamentos'), linkMenu('Brasileirão', '/collections/brasileirao'),
      linkMenu('Internacionais', '/collections/internacionais'), linkMenu('Seleções', '/collections/selecoes'),
      linkMenu('Retrô', '/collections/retro')] },
    ajuda: { handle: 'ajuda', title: 'Ajuda', links: paginas.filter((p) => p.handle !== 'sobre').map((p) => linkMenu(p.title, `/pages/${p.handle}`)) },
    footer: { handle: 'footer', title: 'Rodapé', links: [
      linkMenu('Sobre a Titular', '/pages/sobre'), linkMenu('Política de privacidade', '/policies/privacy-policy'),
      linkMenu('Termos de serviço', '/policies/terms-of-service'), linkMenu('Política de reembolso', '/policies/refund-policy')] }
  };

  const R = (produto_handle, nota, nome, tamanho, caimento, data, texto) =>
    ({ produto_handle, nota, nome, tamanho, caimento, data, texto, exemplo: true });
  const h = (clube, uni, temp, ver) => produtos.find((p) => p.metafields.clube === clube && p.metafields.uniforme === uni && p.metafields.temporada === temp && p.metafields.versao === ver && p.metafields.modelagem === 'Masculina').handle;
  const avaliacoes = [
    R(h('Flamengo', 'I', '2025/26', 'Jogador'), 5, 'Rafael S.', 'G', 'Caiu bem', '2026-11-02', 'Tecido leve e o corte justo que eu esperava. Peguei um tamanho acima e ficou certo.'),
    R(h('Flamengo', 'I', '2025/26', 'Jogador'), 4, 'Bruno A.', 'M', 'Ficou justa', '2026-10-21', 'Boa camisa. Para quem não gosta de justa, vale o tamanho maior.'),
    R(h('Palmeiras', 'I', '2025/26', 'Torcedor'), 5, 'Marcos T.', 'GG', 'Caiu bem', '2026-11-09', 'Tecido firme, acabamento bom. Chegou antes do prazo.'),
    R(h('Palmeiras', 'I', '2025/26', 'Torcedor'), 5, 'Felipe R.', 'G', 'Caiu bem', '2026-10-30', 'Cor igual à da foto.'),
    R(h('Cruzeiro', 'I', '2025/26', 'Torcedor'), 4, 'Lucas P.', 'M', 'Caiu bem', '2026-11-12', 'Pelo preço, vale a compra.'),
    R(h('Grêmio', 'I', '2023/24', 'Torcedor'), 5, 'Henrique D.', 'G', 'Caiu bem', '2026-09-18', 'As listras estão bem definidas. Gostei muito.'),
    R(h('Brasil', 'I', '2002', 'Retrô'), 5, 'André C.', 'M', 'Ficou justa', '2026-10-05', 'Tecido fino como o da época. Ficou como lembrança de 2002.'),
    R(h('Real Madrid', 'I', '2026/27', 'Torcedor'), 4, 'Gustavo L.', 'G', 'Caiu bem', '2026-11-15', 'Branco bonito, tecido não é transparente.'),
    R(h('Liverpool', 'I', '2025/26', 'Torcedor'), 5, 'Thiago N.', 'GG', 'Caiu bem', '2026-11-01', 'Veio bem embalada e sem defeito.'),
    R(h('Manchester United', 'I', '2025/26', 'Torcedor'), 4, 'Diego F.', 'M', 'Caiu bem', '2026-10-14', 'Boa camisa, escudo bem bordado.')
  ].map((r, i) => ({ id: 500 + i, ...r }));

  void nome;
  return {
    produtos,
    colecoes,
    menus,
    paginas,
    avaliacoes,
    politicas,
    cupons: [{ codigo: 'TITULAR10', tipo: 'percentual', valor: 10 }],
    loja: {
      name: 'Titular',
      url: '',
      email: 'contato@titular.example',
      description: 'Camisas de futebol: clubes, seleções e retrô. Loja fictícia, sem venda real.',
      customer_accounts_enabled: true,
      currency: 'BRL'
    },
    imagens: manifesto
  };
}

// ---- linha de comando ----
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const cat = JSON.parse(readFileSync(path.join(aqui, 'catalogo.json'), 'utf8'));
  const origem = process.argv[2] || process.env.SIM_ASSETS || cat.origem_padrao;
  const saida = path.join(aqui, 'saida');
  mkdirSync(saida, { recursive: true });
  const arquivoManifesto = path.join(saida, 'imagens.json');
  let manifesto;
  if (existsSync(arquivoManifesto) && !process.argv.includes('--refazer')) {
    manifesto = JSON.parse(readFileSync(arquivoManifesto, 'utf8'));
  } else {
    const { processarImagens } = await import('../imagens/processar.mjs');
    manifesto = await processarImagens(origem, path.join(saida, 'imagens'), listaDeImagens(cat));
    writeFileSync(arquivoManifesto, JSON.stringify(manifesto, null, 1));
  }
  const d = gerar(cat, manifesto);
  for (const [k, v] of Object.entries(d)) writeFileSync(path.join(saida, `${k}.json`), JSON.stringify(v, null, 1));
  console.log(`dados gerados em ${saida}: ${d.produtos.length} produtos, ${d.colecoes.length} coleções`);
}
