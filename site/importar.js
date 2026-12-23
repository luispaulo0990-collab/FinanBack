// Leitura de extratos bancários (OFX e CSV) e categorização automática.
window.Importador = (() => {
  const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();

  /** Mesma regra do servidor (lib/acoes.js): primeiras 3 palavras, sem números. */
  const chave = desc => norm(desc).replace(/[^a-z\s]/g, ' ').split(/\s+/).filter(w => w.length > 1).slice(0, 3).join(' ');

  // Regras padrão: a ordem importa (a primeira que casar vence).
  const PADRAO = [
    [/salario|folha de pag|proventos|pagto sal|pgto sal|remuneracao/, 'Salário'],
    [/netflix|spotify|prime video|amazon prime|disney|hbo|max\.com|globoplay|youtube|deezer|apple\.com|icloud|google (one|storage)|chatgpt|openai|anthropic|claude\.ai|microsoft|adobe|paramount|crunchyroll|tinder|gympass|wellhub|smart ?fit|academia/, 'Assinaturas'],
    [/mercado ?livre|mercadolivre|mercadopago\*?ml|amazon|shopee|aliexpress|magalu|magazine luiza|americanas|casas bahia|shein|renner|riachuelo|c&a|zara|centauro|netshoes|kabum|leroy|tok ?stok|decathlon/, 'Compras'],
    [/ifood|rappi|ze delivery|restaurante|lanchonete|padaria|almoco|jantar|lanche|burger|pizza|mc ?donald|bk brasil|outback|starbucks|cafeteria|churrascaria|sushi|bar e |acai|subway|habib|giraffas|spoleto|coco bambu/, 'Alimentação'],
    [/supermerc|mercado|carrefour|assai|atacad|pao de acucar|hortifruti|sams club|sonda|zaffari|savegnago|condor|angeloni|bistek|guanabara|mambo|oba hort|st marche|dia brasil|hiper/, 'Mercado'],
    [/uber|99 ?(app|pop|taxi|tecnologia)|cabify|posto|shell|ipiranga|petrobras|br mania|combustivel|gasolina|etanol|estacionamento|estapar|sem parar|conectcar|veloe|move mais|metro|onibus|bilhete unico|top up|recarga transporte|pedagio|localiza|movida|unidas/, 'Transporte'],
    [/drogaria|farmacia|drogasil|droga raia|raia|pague menos|panvel|sao joao|hospital|clinica|laborat|unimed|amil|hapvida|sulamerica|bradesco saude|odonto|medic|dentista|psicolog|fisioter|exame/, 'Saúde'],
    [/enel|cemig|sabesp|copel|light s|celesc|coelba|cosern|celpe|equatorial|energisa|neoenergia|energia|agua e esgoto|saneamento|comgas|naturgy|claro|vivo|telefonica|tim s|oi s|net servicos|internet|condominio|iptu|ipva|detran|seguro|porto seguro/, 'Contas'],
    [/aluguel|imobiliaria|quinto ?andar|quintoandar/, 'Moradia'],
    [/escola|colegio|faculdade|universidade|curso|udemy|alura|coursera|livraria|saraiva|mensalidade/, 'Educação'],
    [/cinema|cinemark|ingresso|sympla|eventim|steam|playstation|xbox|nintendo|teatro|viagem|hotel|airbnb|booking|decolar|latam|gol linhas|azul linhas|123milhas|parque/, 'Lazer'],
  ];

  function categorizar(desc, regras, categorias, tipo) {
    const n = norm(desc), existe = c => categorias.includes(c) ? c : null;
    for (const r of regras || []) if (r.termo && n.includes(r.termo)) { const c = existe(r.categoria); if (c) return { categoria: c, fonte: 'regra' }; }
    const nn = ' ' + n.replace(/[^a-z0-9&.\s]/g, ' ') + ' ';
    for (const [re, c] of PADRAO) if (re.test(nn) && existe(c)) {
      if (c === 'Salário' && tipo !== 'receita') continue;
      return { categoria: c, fonte: 'padrao' };
    }
    return { categoria: existe('Outros') || categorias[0], fonte: null };
  }

  const ehPagamentoFatura = d => /pagamento.{0,15}(fatura|cartao|cart)|pgto.{0,10}(fatura|cartao)|pag fat|fatura cart|pagamento recebido|pagamento efetuado/.test(norm(d));
  const ehSaldo = d => /^(saldo|s a l d o|saldo anterior|saldo do dia|saldo final|total)/.test(norm(d));

  // ----- números e datas -----
  function numero(s) {
    s = String(s ?? '').trim().replace(/[R$\s ]/g, '');
    if (!s) return NaN;
    let neg = false;
    if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1); }
    if (/[-]$/.test(s)) { neg = true; s = s.slice(0, -1); }
    if (/^[dD]/.test(s)) { neg = true; s = s.slice(1); } else if (/^[cC]/.test(s)) s = s.slice(1);
    const lc = s.lastIndexOf(','), ld = s.lastIndexOf('.');
    if (lc > ld) s = s.replace(/\./g, '').replace(',', '.');
    else if (lc === -1 && /^-?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
    else s = s.replace(/,/g, '');
    const v = parseFloat(s);
    return isFinite(v) ? Math.round((neg ? -Math.abs(v) : v) * 100) / 100 : NaN;
  }

  function dataISO(s, anoPadrao) {
    s = String(s || '').trim();
    let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m) return `${m[1]}-${m[2]}-${m[3]}`;
    m = s.match(/^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2,4}))?/);
    if (m) {
      let y = m[3] ? Number(m[3]) : anoPadrao;
      if (y < 100) y += 2000;
      const d = Number(m[1]), mo = Number(m[2]);
      if (mo < 1 || mo > 12 || d < 1 || d > 31 || !y) return null;
      return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
    m = s.match(/^(\d{4})(\d{2})(\d{2})/); // OFX: 20261127120000[-3:BRT]
    if (m) return `${m[1]}-${m[2]}-${m[3]}`;
    return null;
  }

  /** Lançamento em uma linha: "mercado 85,90", "uber 23 ontem", "+500 freela", "farmácia 40 12/12". Null se faltar valor ou descrição. */
  function lerLinha(txt, hoje) {
    let s = ' ' + String(txt || '').replace(/r\$/gi, ' ').replace(/\breais\b/gi, ' ').replace(/\s+/g, ' ').trim() + ' ';
    let data = hoje;
    const dias = n => new Date(Date.parse(hoje) - n * 864e5).toISOString().slice(0, 10);
    s = s.replace(/ (hoje|ontem|anteontem) /i, (_, p) => { data = dias({ hoje: 0, ontem: 1, anteontem: 2 }[p.toLowerCase()]); return ' '; });
    s = s.replace(/ (\d{1,2}\/\d{1,2}(?:\/\d{2,4})?) /, (_, p) => {
      const ano = Number(hoje.slice(0, 4));
      data = dataISO(p, ano);
      if (data && data > hoje && p.split('/').length === 2) data = dataISO(p, ano - 1); // 28/12 digitado em janeiro
      return ' ';
    });
    if (!data || isNaN(Date.parse(data)) || new Date(data).toISOString().slice(0, 10) !== data) return null;
    const partes = s.trim().split(' '), ehNum = p => /^\+?\d[\d.,]*$/.test(p);
    const nums = partes.filter(ehNum), bruto = nums.filter(p => /[.,]\d{1,2}$/.test(p)).pop() || nums.pop(); // com centavos vence: "99 pop 23,50"
    const valor = bruto ? Math.abs(numero(bruto.replace('+', ''))) : NaN;
    if (!(valor > 0)) return null;
    partes.splice(partes.lastIndexOf(bruto), 1);
    const receita = bruto.startsWith('+') || partes[0] === '+' || /^recebi$/i.test(partes[0] || '');
    const descricao = partes.filter((p, i) => !(i === 0 && (p === '+' || /^recebi$/i.test(p)))).join(' ').trim();
    if (!descricao) return null;
    return { tipo: receita ? 'receita' : 'despesa', descricao: descricao[0].toUpperCase() + descricao.slice(1), valor, data };
  }

  // ----- leitura do arquivo (UTF-8 ou Windows-1252) -----
  async function lerTexto(file) {
    const buf = await file.arrayBuffer();
    try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); }
    catch { return new TextDecoder('windows-1252').decode(buf); }
  }

  // ----- OFX -----
  function parseOFX(txt) {
    const out = [];
    const blocos = txt.split(/<STMTTRN>/i).slice(1);
    for (const b0 of blocos) {
      const b = b0.split(/<\/STMTTRN>/i)[0];
      const tag = n => { const m = b.match(new RegExp('<' + n + '>([^<\\r\\n]*)', 'i')); return m ? m[1].trim() : ''; };
      const data = dataISO(tag('DTPOSTED')), valor = numero(tag('TRNAMT'));
      const memo = tag('MEMO'), name = tag('NAME');
      const descricao = (memo && name && !memo.includes(name) ? `${name} ${memo}` : memo || name || 'Sem descrição').replace(/\s+/g, ' ');
      if (data && isFinite(valor) && valor !== 0) out.push({ data, descricao, valor, fitid: tag('FITID') });
    }
    return out;
  }

  // ----- CSV -----
  function linhasCSV(txt) {
    const amostra = txt.split(/\r?\n/).slice(0, 20).join('\n');
    const cont = d => (amostra.match(new RegExp(d === '\t' ? '\\t' : '\\' + d, 'g')) || []).length;
    const sep = [';', ',', '\t', '|'].sort((a, b) => cont(b) - cont(a))[0];
    const rows = []; let row = [], cell = '', q = false;
    for (let i = 0; i < txt.length; i++) {
      const c = txt[i];
      if (q) { if (c === '"') { if (txt[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
      else if (c === '"') q = true;
      else if (c === sep) { row.push(cell.trim()); cell = ''; }
      else if (c === '\n' || c === '\r') { if (c === '\r' && txt[i + 1] === '\n') i++; row.push(cell.trim()); if (row.some(x => x)) rows.push(row); row = []; cell = ''; }
      else cell += c;
    }
    row.push(cell.trim()); if (row.some(x => x)) rows.push(row);
    return rows;
  }

  function sugerirMapa(rows) {
    let hi = rows.findIndex((r, i) => i < 25 && r.some(c => /^(data|date|dt\.?)( |$|\w*)/i.test(norm(c))) && r.some(c => /valor|amount|value|debito|credito|quantia/i.test(norm(c))));
    const header = hi >= 0 ? rows[hi] : rows[0].map((_, i) => `Coluna ${i + 1}`);
    const corpo = rows.slice(hi >= 0 ? hi + 1 : 0);
    const H = header.map(norm);
    const acha = (re, exceto) => H.findIndex(h => re.test(h) && !(exceto && exceto.test(h)));
    const mapa = {
      data: acha(/^(data|date|dt)/),
      desc: acha(/descri|hist|title|titulo|lancamento|memo|estabelecimento|detalhe|nome|favorecido/),
      valor: acha(/valor|amount|value|quantia|r\$/, /saldo|dolar|us\$|usd/),
      debito: acha(/debito|saida/), credito: acha(/credito|entrada/),
    };
    // Sem cabeçalho: adivinha pelas primeiras linhas.
    const amostra = corpo.slice(0, 10);
    if (mapa.data < 0) mapa.data = header.findIndex((_, i) => amostra.filter(r => dataISO(r[i], 2000)).length >= amostra.length * .7);
    if (mapa.valor < 0 && (mapa.debito < 0 || mapa.credito < 0)) {
      mapa.valor = header.findIndex((_, i) => i !== mapa.data && amostra.filter(r => isFinite(numero(r[i])) && /\d/.test(r[i] || '')).length >= amostra.length * .7);
    }
    if (mapa.desc < 0) {
      let melhor = -1, tam = 0;
      header.forEach((_, i) => { if (i === mapa.data || i === mapa.valor) return; const t = amostra.reduce((a, r) => a + (r[i] || '').length, 0); if (t > tam) { tam = t; melhor = i; } });
      mapa.desc = melhor;
    }
    if (mapa.valor >= 0) { mapa.debito = -1; mapa.credito = -1; }
    return { header, corpo, mapa };
  }

  function aplicarMapa(corpo, mapa, anoPadrao) {
    const out = [];
    for (const r of corpo) {
      const data = dataISO(r[mapa.data], anoPadrao);
      const descricao = (r[mapa.desc] || '').replace(/\s+/g, ' ').trim();
      let valor;
      if (mapa.valor >= 0) valor = numero(r[mapa.valor]);
      else {
        const c = numero(r[mapa.credito]), d = numero(r[mapa.debito]);
        valor = (isFinite(c) ? Math.abs(c) : 0) - (isFinite(d) ? Math.abs(d) : 0);
      }
      if (!data || !isFinite(valor) || valor === 0 || !descricao || ehSaldo(descricao)) continue;
      out.push({ data, descricao, valor });
    }
    return out;
  }

  // ----- identificador para evitar duplicados -----
  function hash(str) {
    let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
    for (let i = 0; i < str.length; i++) { const ch = str.charCodeAt(i); h1 = Math.imul(h1 ^ ch, 2654435761); h2 = Math.imul(h2 ^ ch, 1597334677); }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (h2 >>> 0).toString(36) + (h1 >>> 0).toString(36);
  }
  function comHash(trans, destino) {
    const vistos = {};
    return trans.map(t => {
      let base = t.fitid ? `${destino}|fitid|${t.fitid}` : `${destino}|${t.data}|${t.valor.toFixed(2)}|${norm(t.descricao)}`;
      vistos[base] = (vistos[base] || 0) + 1;
      if (!t.fitid) base += '|' + vistos[base];
      return { ...t, hash: hash(base) };
    });
  }

  return { lerLinha, lerTexto, parseOFX, linhasCSV, sugerirMapa, aplicarMapa, categorizar, ehPagamentoFatura, comHash, chave, numero, norm };
})();
