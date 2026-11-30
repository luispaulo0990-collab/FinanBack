import { HttpError } from './db.js';

// Pesquisa de preço de um item na web (Buscapé, comparador de preços brasileiro).
// Lê os resultados da página de busca e calcula o preço típico do item.
// Não há API pública gratuita para isso; se a página mudar de formato, a busca
// falha com uma mensagem clara e o usuário informa o valor manualmente.

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const PARADAS = new Set(['de', 'do', 'da', 'dos', 'das', 'o', 'a', 'e', 'com', 'para', 'um', 'uma', 'novo', 'nova', 'comprar', 'quero']);
// Palavras que mudam o modelo: se o anúncio tem e a busca não, é outro produto.
const VARIANTES = new Set(['pro', 'plus', 'max', 'mini', 'ultra', 'lite', 'se', 'fe', 'air', 'neo', 'prime', 'edge', 'fold', 'flip', 'capa', 'pelicula', 'case', 'carregador', 'cabo', 'suporte']);
const USADO = /\b(usado|usada|seminovo|seminova|recondicionado|recondicionada|vitrine|refurbished|excelente|muito bom)\b/;

const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const r2 = v => Math.round(v * 100) / 100;

function estatisticas(precos) {
  if (!precos.length) return null;
  const v = [...precos].sort((a, b) => a - b);
  const mediana = v.length % 2 ? v[(v.length - 1) / 2] : (v[v.length / 2 - 1] + v[v.length / 2]) / 2;
  // descarta valores muito fora (acessórios, kits, erros de cadastro)
  const ok = v.filter(p => p >= mediana * 0.45 && p <= mediana * 2.2);
  const media = ok.reduce((a, b) => a + b, 0) / ok.length;
  return { media: r2(media), mediana: r2(mediana), min: r2(ok[0]), max: r2(ok[ok.length - 1]), amostras: ok.length };
}

export async function buscarPreco(consulta) {
  const q = String(consulta || '').replace(/\s+/g, ' ').trim().slice(0, 100);
  if (q.length < 3) throw new HttpError(400, 'Descreva o item com mais detalhes (ex.: iPhone 16 128GB).');
  let html;
  try {
    const r = await fetch('https://www.buscape.com.br/search?q=' + encodeURIComponent(q), {
      headers: { 'User-Agent': UA, 'Accept-Language': 'pt-BR,pt;q=0.9', Accept: 'text/html' },
      signal: AbortSignal.timeout(9000),
    });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    html = await r.text();
  } catch (e) {
    throw new HttpError(502, 'A pesquisa de preços não respondeu agora. Tente de novo em instantes ou informe o valor manualmente.', { causa: e.message });
  }
  const m = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  let hits = [];
  try { hits = JSON.parse(m[1])?.props?.initialReduxState?.hits?.hits || []; } catch { /* formato mudou */ }
  if (!m || !Array.isArray(hits)) throw new HttpError(502, 'Não consegui ler os resultados da pesquisa. Informe o valor manualmente.');

  const tokens = norm(q).split(' ').filter(t => t && !PARADAS.has(t));
  const itens = hits.map(h => {
    const nome = String(h.name || h.shortName || '').trim();
    const n = norm(nome);
    return {
      nome, preco: Number(h.price),
      usado: USADO.test(n),
      url: h.seoUrl ? `https://www.buscape.com.br/${h.categorySeoUrl ? h.categorySeoUrl + '/' : ''}${h.seoUrl}` : null,
      relevante: tokens.every(t => n.includes(t)) && !n.split(' ').some(w => VARIANTES.has(w) && !tokens.includes(w)),
    };
  }).filter(i => i.nome && i.preco > 0);

  const rel = itens.filter(i => i.relevante);
  const novos = rel.filter(i => !i.usado), usados = rel.filter(i => i.usado);
  const sNovo = estatisticas(novos.map(i => i.preco)), sUsado = estatisticas(usados.map(i => i.preco));
  const base = sNovo || sUsado;
  return {
    consulta: q,
    fonte: 'Buscapé',
    consultado_em: new Date().toISOString(),
    encontrado: !!base,
    condicao: sNovo ? 'novo' : sUsado ? 'usado' : null,
    ...(base || { media: null, mediana: null, min: null, max: null, amostras: 0 }),
    novo: sNovo, usado: sUsado,
    exemplos: (rel.length ? rel : itens).sort((a, b) => a.preco - b.preco).slice(0, 6).map(({ nome, preco, usado, url }) => ({ nome, preco, usado, url })),
  };
}
