(() => {
  const ESSENCIAIS = ['Moradia', 'Mercado', 'Transporte', 'Saúde', 'Educação', 'Contas'];
  const CAT_COLORS = ['#1d5fd1', '#12a37f', '#0e8fb3', '#5b8def', '#2fbf9b', '#0e2338', '#7aa7f0', '#6cc5ad', '#3a4350', '#98a3b1', '#9cc0f5', '#a5dccb'];
  const I = window.Importador;

  let state = null;
  let cur = monthKey(new Date());
  let filtroTipo = '', viewRec = 'mes', cartaoSel = null;

  // ---------- util ----------
  function monthKey(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); }
  function addMonths(mk, n) { const [y, m] = mk.split('-').map(Number); return monthKey(new Date(y, m - 1 + n, 1)); }
  function monthDiff(a, b) { const [y1, m1] = a.split('-').map(Number), [y2, m2] = b.split('-').map(Number); return (y2 - y1) * 12 + m2 - m1; }
  function daysIn(mk) { const [y, m] = mk.split('-').map(Number); return new Date(y, m, 0).getDate(); }
  const cap = s => s.replace(/^./, c => c.toUpperCase());
  function monthName(mk, short) {
    const [y, m] = mk.split('-').map(Number), d = new Date(y, m - 1, 1);
    if (short) return cap(d.toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '')) + '/' + String(y).slice(2);
    return cap(d.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' }));
  }
  const fmtBRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
  const brl = v => fmtBRL.format(v || 0);
  const pct = v => (isFinite(v) ? Math.round(v * 100) : 0) + '%';
  const parseValor = s => I.numero(s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const $ = s => document.querySelector(s);
  const $$ = s => [...document.querySelectorAll(s)];
  const sum = (arr, f = x => x.valor) => arr.reduce((a, x) => a + f(x), 0);
  const icon = id => `<svg><use href="#${id}"/></svg>`;
  const catColor = c => CAT_COLORS[Math.max(0, state.categorias.indexOf(c)) % CAT_COLORS.length];
  const todayISO = () => { const t = new Date(); return new Date(t.getTime() - t.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
  const ddmm = iso => iso.split('-').reverse().slice(0, 2).join('/');
  const dataBR = iso => iso.split('-').reverse().join('/');
  const catDot = c => `<i style="width:8px;height:8px;border-radius:2px;background:${catColor(c)}"></i>`;
  const catOptions = sel => state.categorias.map(c => `<option${c === sel ? ' selected' : ''}>${esc(c)}</option>`).join('') + (sel && !state.categorias.includes(sel) ? `<option selected>${esc(sel)}</option>` : '');

  function toast(msg, err, acao) {
    const el = document.createElement('div'), c = $('#toasts'); el.className = 'toast' + (err ? ' err' : ''); el.textContent = msg;
    if (acao) { const b = document.createElement('button'); b.className = 'link'; b.textContent = acao[0]; b.onclick = () => { el.remove(); acao[1](); }; el.append(' ', b); }
    c.appendChild(el); setTimeout(() => el.remove(), acao ? 7000 : err ? 5000 : 3200);
    if (c.showPopover) { if (c.matches(':popover-open')) c.hidePopover(); c.showPopover(); } // volta para cima de um <dialog> aberto
  }
  function confirmar(title, text, ok = 'Excluir') {
    return new Promise(res => {
      const d = $('#dlgConfirm'); $('#cfTitle').textContent = title; $('#cfText').textContent = text; $('#cfOk').textContent = ok;
      let feito = false;
      const done = v => { if (feito) return; feito = true; d.close(); res(v); };
      $('#cfOk').onclick = () => done(true); $('#cfCancel').onclick = () => done(false);
      d.onclose = () => done(false);
      d.showModal();
    });
  }

  // ---------- API ----------
  async function http(url, body) {
    const r = await fetch(url, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {});
    const j = await r.json().catch(() => ({}));
    if (r.status === 401 && !(body && body.acao)) { irParaLogin(); throw new Error(j.erro || 'Faça login.'); }
    if (r.status === 401 && url === '/api/acao') { irParaLogin(); throw new Error(j.erro || 'Faça login.'); }
    if (!r.ok) throw new Error(j.erro || (r.status === 429 ? 'Muitas requisições. Aguarde um pouco.' : 'Não foi possível falar com o servidor.'));
    return j;
  }
  const irParaLogin = () => location.replace('/entrar?volta=' + encodeURIComponent(location.pathname));
  async function api(acao, dados, botao) {
    if (botao) botao.setAttribute('aria-busy', 'true');
    try {
      const j = await http('/api/acao', { acao, dados });
      state = j.estado; render();
      return j.resultado ?? true;
    } catch (e) { toast(e.message, true); return null; }
    finally { if (botao) botao.removeAttribute('aria-busy'); }
  }

  // ---------- sessão e conta ----------
  async function iniciar() {
    try {
      state = await http('/api/estado');
      $('#app').hidden = false; $('#loading').hidden = true;
      $('#tabAdmin').hidden = state.usuario?.papel !== 'admin';
      $('#contaEmail').textContent = state.usuario?.email || '';
      render();
      talvezTour();
    } catch (e) {
      if (!state && !/login|sessão/i.test(e.message)) {
        $('#loading').innerHTML = `<div class="skel-bar"></div><div class="empty" style="min-height:60vh;justify-content:center"><div class="ic">${icon('i-alert')}</div><h3>Não foi possível carregar seu painel</h3><p>${esc(e.message)}</p><button class="btn secondary" id="tentarDeNovo">Tentar de novo</button></div>`;
        $('#tentarDeNovo').onclick = () => location.reload();
      }
    }
  }
  $('#sairBtn').onclick = async () => { await http('/api/auth', { acao: 'sair' }).catch(() => {}); location.replace('/'); };
  $('#formSenha').onsubmit = async e => {
    e.preventDefault(); const f = e.target, b = e.submitter; b.setAttribute('aria-busy', 'true');
    try { await http('/api/auth', { acao: 'trocarSenha', atual: f.atual.value, nova: f.nova.value }); toast('Senha alterada. Entre de novo com a nova senha.'); setTimeout(irParaLogin, 1200); }
    catch (err) { toast(err.message, true); } finally { b.removeAttribute('aria-busy'); }
  };
  $('#formExcluir').onsubmit = async e => {
    e.preventDefault(); const f = e.target, b = e.submitter;
    if (!(await confirmar('Excluir sua conta?', 'Todos os seus dados serão apagados para sempre. Não dá para desfazer.', 'Excluir definitivamente'))) return;
    b.setAttribute('aria-busy', 'true');
    try { await http('/api/auth', { acao: 'excluirConta', senha: f.senha.value }); location.replace('/obrigado?motivo=conta-excluida'); }
    catch (err) { toast(err.message, true); } finally { b.removeAttribute('aria-busy'); }
  };
  async function carregarAdmin() {
    try {
      const j = await http('/api/admin');
      $('#adminResumo').innerHTML = `
        <div class="card kpi"><div class="l">Usuários</div><div class="v">${j.resumo.usuarios}</div></div>
        <div class="card kpi"><div class="l">Sessões ativas</div><div class="v">${j.resumo.sessoes_ativas}</div></div>
        <div class="card kpi"><div class="l">Erros nas últimas 24h</div><div class="v ${j.resumo.erros_24h ? 'neg' : ''}">${j.resumo.erros_24h}</div></div>`;
      $('#adminLista').innerHTML = j.erros.length ? `<div class="lista">${j.erros.map(x => `<div class="item"><span class="av" style="--c:${x.origem === 'api' ? '#c62828' : '#b7791f'}" aria-hidden="true">${x.origem === 'api' ? 'API' : 'JS'}</span>
        <div class="it-txt"><b>${esc(x.mensagem)}</b><span>${esc(x.quando)} · ${esc(x.rota || 'sem rota')} · ${esc((x.request_id || '').slice(0, 24))}</span></div></div>`).join('')}</div>`
        : emptyState('i-check', 'Nenhum erro registrado', 'Quando algo falhar no servidor ou no navegador de um usuário, aparece aqui.');
    } catch (e) { toast(e.message, true); }
  }
  $('#recarregarLogs').onclick = carregarAdmin;

  // ---------- cartões: regras de fatura ----------
  const cartaoPorId = id => state.cartoes.find(c => c.id === id);
  /** Mês (AAAA-MM) da fatura em que uma compra cai, pelo mês de vencimento. */
  function faturaDaCompra(cartao, iso) {
    const [y, m, d] = iso.split('-').map(Number);
    let fech = monthKey(new Date(y, m - 1, 1));
    if (d >= cartao.dia_fechamento) fech = addMonths(fech, 1);
    return cartao.dia_vencimento > cartao.dia_fechamento ? fech : addMonths(fech, 1);
  }
  function dataNoMes(mk, dia) { return `${mk}-${String(Math.min(dia, daysIn(mk))).padStart(2, '0')}`; }
  const vencimentoDe = (c, mk) => dataNoMes(mk, c.dia_vencimento);
  const fechamentoDe = (c, mk) => dataNoMes(c.dia_vencimento > c.dia_fechamento ? mk : addMonths(mk, -1), c.dia_fechamento);
  function valorParcela(compra, idx) {
    const base = Math.trunc(compra.valor_total * 100 / compra.parcelas) / 100;
    return idx === compra.parcelas - 1 ? Math.round((compra.valor_total - base * (compra.parcelas - 1)) * 100) / 100 : base;
  }
  /** Itens (parcelas) de uma fatura. Sem cartaoId: todas as faturas do mês. */
  function itensFatura(mk, cartaoId) {
    const out = [];
    for (const c of state.compras) {
      if (cartaoId && c.cartao_id !== cartaoId) continue;
      const idx = monthDiff(c.primeira_fatura, mk);
      if (idx >= 0 && idx < c.parcelas) out.push({ compra: c, n: idx + 1, valor: valorParcela(c, idx), categoria: c.categoria });
    }
    return out.sort((a, b) => b.compra.data.localeCompare(a.compra.data));
  }
  const totalFatura = (mk, cartaoId) => Math.round(sum(itensFatura(mk, cartaoId)) * 100) / 100;
  const faturaPaga = (cartaoId, mk) => (state.faturasPagas[cartaoId] || {})[mk];
  function statusFatura(c, mk) {
    const total = totalFatura(mk, c.id);
    if (faturaPaga(c.id, mk)) return 'paga';
    if (total <= 0) return 'vazia';
    const hoje = todayISO();
    if (hoje < fechamentoDe(c, mk)) return 'aberta';
    if (hoje <= vencimentoDe(c, mk)) return 'fechada';
    return 'vencida';
  }
  const STATUS_FAT = { paga: ['b-success', 'i-check', 'Paga'], vazia: ['b-neutral', 'i-info', 'Sem compras'], aberta: ['b-primary', 'i-clock', 'Aberta'], fechada: ['b-warning', 'i-clock', 'Fechada, a pagar'], vencida: ['b-error', 'i-alert', 'Vencida'] };
  function limiteUsado(c) {
    const atual = monthKey(new Date());
    let usado = 0;
    for (const compra of state.compras) {
      if (compra.cartao_id !== c.id) continue;
      for (let i = 0; i < compra.parcelas; i++) {
        const mk = addMonths(compra.primeira_fatura, i);
        if (mk >= atual && !faturaPaga(c.id, mk)) usado += valorParcela(compra, i);
      }
    }
    return Math.max(0, usado);
  }

  // ---------- cálculo do mês ----------
  const recAtivos = mk => state.recorrentes.filter(r => r.inicio <= mk && (!r.fim || r.fim >= mk));
  const lancMes = mk => state.lancamentos.filter(l => l.data.slice(0, 7) === mk);
  const hojeMes = () => monthKey(new Date());
  const r2 = v => Math.round(v * 100) / 100;

  // ---------- objetivos ----------
  const aportesDe = o => state.aportes.filter(a => a.objetivo_id === o.id);
  const aporteNoMes = (o, mk) => state.aportes.find(a => a.objetivo_id === o.id && a.mes === mk);
  const guardado = o => r2(o.valor_inicial + sum(aportesDe(o)));
  /** Situação de um objetivo: quanto falta, quanto guardar por mês e quando chega. */
  function planoObjetivo(o) {
    const g = guardado(o), falta = Math.max(0, r2(o.valor_alvo - g));
    if (o.concluido_em || falta <= 0) return { g, falta: 0, pct: Math.min(1, g / o.valor_alvo), concluido: true, atingido: falta <= 0, mensal: 0, meses: 0, chegada: null };
    const hoje = hojeMes();
    let base = o.inicio > hoje ? o.inicio : hoje;
    if (aporteNoMes(o, base)) base = addMonths(base, 1);
    let mensal, meses, chegada, atrasado = false;
    if (o.prazo) {
      atrasado = o.prazo < base;
      meses = Math.max(1, monthDiff(base, o.prazo) + 1);
      mensal = Math.ceil(falta / meses * 100) / 100;
      chegada = atrasado ? base : o.prazo;
    } else {
      mensal = o.aporte_mensal;
      meses = Math.ceil(falta / mensal);
      chegada = addMonths(base, meses - 1);
    }
    return { g, falta, pct: g / o.valor_alvo, concluido: false, mensal, meses, chegada, base, atrasado };
  }
  /** Quanto os objetivos reservam num mês (aporte registrado ou o plano, do mês atual em diante). */
  function reservaObjetivos(mk) {
    let t = 0;
    for (const o of state.objetivos) {
      const a = aporteNoMes(o, mk);
      if (a) { t += a.valor; continue; }
      if (mk < hojeMes() || o.inicio > mk) continue;
      const p = planoObjetivo(o);
      if (!p.concluido && p.chegada && mk >= p.base && mk <= p.chegada) t += p.mensal;
    }
    return r2(t);
  }

  // ---------- metas de gasto ----------
  const palavrasDe = m => (m.palavras || '').split(',').map(p => I.norm(p)).filter(Boolean);
  function gastosDaMeta(m, mk) {
    const kws = palavrasDe(m);
    const bate = (desc, cat) => (!m.categoria || cat === m.categoria) && (!kws.length || kws.some(k => I.norm(desc).includes(k)));
    const itens = [];
    lancMes(mk).filter(l => l.tipo === 'despesa' && bate(l.descricao, l.categoria))
      .forEach(l => itens.push({ data: l.data, descricao: l.descricao, valor: l.valor, onde: 'Conta', categoria: l.categoria }));
    state.compras.filter(c => c.data.slice(0, 7) === mk && c.valor_total > 0 && bate(c.descricao, c.categoria))
      .forEach(c => itens.push({ data: c.data, descricao: c.descricao + (c.parcelas > 1 ? ` (${c.parcelas}x)` : ''), valor: c.valor_total, onde: cartaoPorId(c.cartao_id)?.nome || 'Cartão', categoria: c.categoria }));
    return itens.sort((a, b) => b.data.localeCompare(a.data));
  }
  function situacaoMeta(m, mk) {
    const itens = gastosDaMeta(m, mk), total = r2(sum(itens)), ctx = diaContext(mk);
    const ritmo = ctx.status === 'atual' && ctx.dia >= 3 ? r2(total / ctx.dia * ctx.dim) : null;
    const med = media(x => sum(gastosDaMeta(m, x)), mk);
    const pct = total / m.valor;
    const st = total > m.valor ? 'acima' : (pct >= 0.8 || (ritmo && ritmo > m.valor * 1.05)) ? 'perto' : 'ok';
    return { itens, total, pct, ritmo, media: med, st, restante: r2(m.valor - total) };
  }

  function calcMes(mk) {
    const recs = recAtivos(mk), lanc = lancMes(mk);
    const recFixa = sum(recs.filter(r => r.tipo === 'receita'));
    const recAvulsa = sum(lanc.filter(l => l.tipo === 'receita'));
    const receitas = recFixa + recAvulsa;
    const fixos = sum(recs.filter(r => r.tipo === 'despesa'));
    const variaveis = sum(lanc.filter(l => l.tipo === 'despesa'));
    const cartao = totalFatura(mk);
    const poupGeral = state.metaFixo != null ? state.metaFixo : receitas * (state.metaPct / 100);
    const objetivos = reservaObjetivos(mk);
    const poupanca = Math.max(poupGeral, objetivos);
    const ant = state.fechamentos[addMonths(mk, -1)], saldoAnterior = ant?.destino === 'proximo' ? ant.sobra : 0;
    const limiteVar = saldoAnterior + receitas - fixos - cartao - poupanca;
    return { saldoAnterior, recs, lanc, recFixa, recAvulsa, receitas, fixos, variaveis, cartao, poupGeral, objetivos, poupanca, limiteVar, restante: limiteVar - variaveis };
  }
  function media(f, mk, n = 3) {
    const vals = [];
    for (let i = 1; i <= n; i++) { const v = f(addMonths(mk, -i)); if (v > 0) vals.push(v); }
    return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
  }
  const varMes = mk => sum(lancMes(mk).filter(l => l.tipo === 'despesa'));
  function catTotals(mk) {
    const t = {};
    lancMes(mk).filter(l => l.tipo === 'despesa').forEach(l => t[l.categoria] = (t[l.categoria] || 0) + l.valor);
    itensFatura(mk).forEach(i => t[i.categoria] = (t[i.categoria] || 0) + i.valor);
    return t;
  }
  /** Tudo o que pesa no mês por categoria: à vista, parcelas da fatura e fixos. */
  function gastosPorCategoria(mk) {
    const t = catTotals(mk);
    recAtivos(mk).filter(r => r.tipo === 'despesa').forEach(r => t[r.categoria] = (t[r.categoria] || 0) + r.valor);
    return t;
  }
  function diaContext(mk) {
    const today = new Date(), tk = monthKey(today), dim = daysIn(mk);
    if (mk === tk) return { status: 'atual', dia: today.getDate(), dim, rest: dim - today.getDate() + 1 };
    return { status: mk < tk ? 'passado' : 'futuro', dia: mk < tk ? dim : 0, dim, rest: mk < tk ? 0 : dim };
  }
  function statusRec(r, mk) {
    if ((state.pagos[mk] || {})[r.id]) return 'pago';
    const ctx = diaContext(mk);
    if (ctx.status === 'passado' || (ctx.status === 'atual' && r.dia < ctx.dia)) return 'atrasado';
    return 'pendente';
  }

  // ---------- dicas ----------
  function gerarDicas(mk, c) {
    const t = [], ctx = diaContext(mk);
    if (c.receitas <= 0) {
      t.push(['info', 'Cadastre sua renda', 'Comece pelas receitas fixas (ex.: salário) na aba Fixos. Sem elas não dá para calcular quanto você pode gastar.']);
      if (!state.lancamentos.length && !state.compras.length) t.push(['info', 'Traga seu histórico', 'Na aba Lançamentos, use “Importar extrato” com o arquivo OFX ou CSV do seu banco. O app organiza tudo por categoria.']);
      return t;
    }
    const comprometido = c.fixos + c.cartao, cp = comprometido / c.receitas;
    if (cp > 0.7) t.push(['error', `Fixos + faturas em ${pct(cp)} da renda`, 'Sobra pouco para o dia a dia. Reveja assinaturas, evite novas parcelas e renegocie contratos.']);
    else if (cp > 0.55) t.push(['warning', `Fixos + faturas em ${pct(cp)} da renda`, 'Está no limite. Evite assumir novas parcelas neste mês.']);
    else if (comprometido > 0) t.push(['success', `Fixos + faturas em ${pct(cp)} da renda`, 'Boa margem para os gastos do dia a dia.']);

    if (c.limiteVar < 0) t.push(['error', 'O mês já fecha negativo', `Com fixos, faturas e o que você reserva para poupança e objetivos, faltam ${brl(-c.limiteVar)}. Reduza um objetivo ou corte algum gasto.`]);

    if (ctx.status === 'atual' && c.limiteVar > 0) {
      const esperado = c.limiteVar * (ctx.dia / ctx.dim), ritmo = c.variaveis / ctx.dia * ctx.dim;
      if (c.restante < 0) t.push(['error', 'Limite estourado', `Você passou ${brl(-c.restante)} do limite de gastos à vista. Esse valor sai do que iria para poupança e objetivos.`]);
      else if (c.variaveis > esperado * 1.15 && ctx.dia >= 5) t.push(['warning', 'Ritmo acima do planejado', `Nesse ritmo os gastos à vista chegam a ${brl(ritmo)}, ${brl(ritmo - c.limiteVar)} acima do limite. Segure até ${brl(c.restante / ctx.rest)} por dia.`]);
      else if (ctx.dia >= 5 && c.variaveis > 0) t.push(['success', 'Gastos no ritmo certo', `Projeção de ${brl(ritmo)} à vista até o fim do mês, dentro do limite de ${brl(c.limiteVar)}.`]);
    }

    // metas de gasto
    for (const m of state.metasGasto) {
      const s = situacaoMeta(m, mk);
      if (s.st === 'acima') t.push(['error', `${m.nome}: ${brl(s.total - m.valor)} acima da meta`, `Gasto de ${brl(s.total)} para uma meta de ${brl(m.valor)}.`]);
      else if (s.st === 'perto') t.push(['warning', `${m.nome} perto da meta`, s.ritmo && s.ritmo > m.valor ? `Nesse ritmo chega a ${brl(s.ritmo)} no fim do mês (meta de ${brl(m.valor)}).` : `Já usou ${pct(s.pct)}; restam ${brl(s.restante)}.`]);
    }

    // objetivos
    if (ctx.status === 'atual') {
      for (const o of state.objetivos) {
        const p = planoObjetivo(o);
        if (p.concluido) { if (p.atingido && !o.concluido_em) t.push(['success', `Objetivo “${o.nome}” atingido`, `Você juntou ${brl(p.g)}. Marque como concluído na aba Objetivos.`]); continue; }
        if (o.inicio <= mk && !aporteNoMes(o, mk) && ctx.dia >= 10) t.push(['info', `Aporte de ${monthName(mk, true)} para “${o.nome}”`, `O plano é guardar ${brl(p.mensal)} por mês. Quando separar, registre em Objetivos.`]);
        if (p.atrasado) t.push(['warning', `Prazo de “${o.nome}” já passou`, `Faltam ${brl(p.falta)}. Ajuste a data ou o valor mensal.`]);
      }
    }

    // cartões
    const prox = addMonths(mk, 1), fatProx = totalFatura(prox);
    for (const cartao of state.cartoes) {
      const st = statusFatura(cartao, mk), tot = totalFatura(mk, cartao.id);
      if (st === 'vencida') t.push(['error', `Fatura ${cartao.nome} vencida`, `${brl(tot)} venceu em ${dataBR(vencimentoDe(cartao, mk))}. Se já pagou, marque como paga em Cartões.`]);
      else if (st === 'fechada' && ctx.status === 'atual') t.push(['info', `Fatura ${cartao.nome}: pague até ${ddmm(vencimentoDe(cartao, mk))}`, `Valor de ${brl(tot)}.`]);
      if (cartao.limite) { const u = limiteUsado(cartao) / cartao.limite; if (u > .8) t.push(['warning', `${pct(u)} do limite do ${cartao.nome} em uso`, `Restam ${brl(cartao.limite - limiteUsado(cartao))} de limite, contando parcelas futuras.`]); }
    }
    if (ctx.status !== 'passado' && fatProx > 0 && c.receitas > 0) {
      const p = fatProx / c.receitas;
      t.push([p > .3 ? 'warning' : 'info', `Faturas de ${monthName(prox, true)} já somam ${brl(fatProx)}`, `${pct(p)} da renda já comprometida com compras feitas.`]);
    }

    const ct = catTotals(mk), prev = [1, 2, 3].map(i => catTotals(addMonths(mk, -i)));
    let pior = null;
    Object.entries(ct).forEach(([cat, v]) => {
      const vals = prev.map(p => p[cat] || 0).filter(x => x > 0);
      if (!vals.length) return;
      const m = vals.reduce((a, b) => a + b, 0) / vals.length;
      if (v > m * 1.3 && v - m > 50 && (!pior || v - m > pior.d)) pior = { cat, v, m, d: v - m };
    });
    if (pior) t.push(['warning', `${pior.cat} subiu ${pct(pior.v / pior.m - 1)}`, `Sua média dos últimos meses é ${brl(pior.m)}; neste mês já foram ${brl(pior.v)}.`]);

    if (ctx.status === 'atual') {
      const pend = c.recs.filter(r => r.tipo === 'despesa');
      const venc = pend.filter(r => statusRec(r, mk) === 'pendente' && r.dia <= ctx.dia + 5);
      if (venc.length) t.push(['info', 'Contas vencendo nos próximos dias', venc.map(r => `${r.descricao} (dia ${r.dia}, ${brl(r.valor)})`).join(' · ')]);
      const atras = pend.filter(r => statusRec(r, mk) === 'atrasado');
      if (atras.length) t.push(['warning', 'Contas vencidas sem marcação de pagas', atras.map(r => r.descricao).join(' · ')]);
    }
    if (ctx.status === 'passado') {
      const sobra = c.receitas - c.fixos - c.cartao - c.variaveis;
      if (sobra >= c.poupanca && c.poupanca > 0) t.push(['success', 'Poupança do mês garantida', `O mês fechou com ${brl(sobra)} de sobra.`]);
      else if (sobra > 0) t.push(['warning', 'Poupança abaixo do planejado', `Sobraram ${brl(sobra)}, abaixo dos ${brl(c.poupanca)} planejados.`]);
      else t.push(['error', 'Mês fechado no vermelho', `Saldo de ${brl(sobra)}.`]);
    }
    const essen = c.fixos + Object.entries(ct).filter(([k]) => ESSENCIAIS.includes(k)).reduce((a, [, v]) => a + v, 0);
    t.push(['info', 'Regra 50/30/20 para sua renda', `Até ${brl(c.receitas * .5)} em essenciais (hoje ${brl(essen)}, ${pct(essen / c.receitas)}), até ${brl(c.receitas * .3)} em desejos e pelo menos ${brl(c.receitas * .2)} guardados.`]);
    return t;
  }

  // ---------- componentes visuais ----------
  const sigla = c => String(c || '?').normalize('NFD').replace(/[̀-ͯ]/g, '').split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase();
  const avatar = c => `<span class="av" style="--c:${catColor(c)}" aria-hidden="true">${esc(sigla(c))}</span>`;
  function rotuloDia(iso) {
    const hoje = todayISO(), ontem = new Date(Date.now() - 864e5 - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
    if (iso === hoje) return 'Hoje';
    if (iso === ontem) return 'Ontem';
    const [y, m, d] = iso.split('-').map(Number);
    return cap(new Date(y, m - 1, d).toLocaleDateString('pt-BR', { weekday: 'short', day: 'numeric', month: 'short' }).replace(/\./g, ''));
  }
  function anel(p, tam = 64, cor = 'var(--green)', traco = 7) {
    const r = (tam - traco) / 2, C = 2 * Math.PI * r, f = Math.max(0, Math.min(1, p));
    return `<svg class="anel" viewBox="0 0 ${tam} ${tam}" width="${tam}" height="${tam}" aria-hidden="true"><circle cx="${tam / 2}" cy="${tam / 2}" r="${r}" fill="none" stroke="var(--ink-100)" stroke-width="${traco}"/><circle cx="${tam / 2}" cy="${tam / 2}" r="${r}" fill="none" stroke="${cor}" stroke-width="${traco}" stroke-linecap="round" stroke-dasharray="${C * f} ${C}" transform="rotate(-90 ${tam / 2} ${tam / 2})"/></svg>`;
  }
  const tile = (rotulo, valor, sub = '', cls = '') => `<div class="tile ${cls}"><span>${rotulo}</span><b>${valor}</b>${sub ? `<small>${sub}</small>` : ''}</div>`;

  // ---------- render ----------
  function render() {
    if (!state) return;
    if (!cartaoSel || !cartaoPorId(cartaoSel)) cartaoSel = state.cartoes[0]?.id || null;
    $('#monthLabel').textContent = monthName(cur);
    $$('[data-mes]').forEach(el => el.textContent = monthName(cur));
    fillSelects(); renderPassos(); renderResumo(); renderContas(); renderLanc(); renderCartoes(); renderRec(); renderObjetivos(); renderConfig(); renderRapido(); renderFechamento();
  }

  function renderResumo() {
    const c = calcMes(cur), ctx = diaContext(cur);
    $('#kRestante').textContent = brl(c.restante);
    $('#kRestante').className = 'v' + (c.restante < 0 ? ' neg' : '');
    const semRenda = c.receitas <= 0;
    $('#kPorDia').textContent = semRenda ? 'Cadastre sua renda para o app calcular quanto você pode gastar'
      : ctx.status === 'atual'
      ? (c.restante > 0 ? `Cerca de ${brl(c.restante / ctx.rest)} por dia nos ${ctx.rest} dias que faltam` : 'Limite do mês esgotado')
      : ctx.status === 'futuro' ? `Projeção: cerca de ${brl(c.limiteVar / ctx.dim)} por dia` : 'Mês encerrado';
    $('#kReceitas').textContent = brl(c.receitas);
    $('#kReceitasSub').textContent = `Fixas ${brl(c.recFixa)} · avulsas ${brl(c.recAvulsa)}`;
    $('#kFixos').textContent = brl(c.fixos);
    $('#kFixosSub').textContent = c.receitas ? `${pct(c.fixos / c.receitas)} da renda` : 'Sem renda cadastrada';
    $('#kCartao').textContent = brl(c.cartao);
    $('#kCartaoSub').textContent = state.cartoes.length ? `${state.cartoes.length} ${state.cartoes.length > 1 ? 'cartões' : 'cartão'} · vencem neste mês` : 'Nenhum cartão cadastrado';
    $('#kVariaveis').textContent = brl(c.variaveis);
    $('#kVariaveisSub').textContent = `Limite de ${brl(Math.max(0, c.limiteVar))}`;

    const uso = c.limiteVar > 0 ? c.variaveis / c.limiteVar : (c.variaveis > 0 ? 1.01 : 0);
    const livre = semRenda ? 0 : Math.max(0, 1 - uso), R = 36, C = 2 * Math.PI * R;
    $('#ring').innerHTML = `<svg viewBox="0 0 84 84"><circle cx="42" cy="42" r="${R}" fill="none" stroke="rgb(255 255 255/.2)" stroke-width="8"/>
      ${livre > 0 ? `<circle cx="42" cy="42" r="${R}" fill="none" stroke="#fff" stroke-width="8" stroke-linecap="round" stroke-dasharray="${C * livre} ${C}"/>` : ''}</svg>
      <b><span style="text-align:center">${semRenda ? '—' : pct(livre)}<small>livre</small></span></b>`;

    const poupLabel = c.objetivos > c.poupGeral ? `Objetivos do mês` : (state.metaFixo != null ? 'Poupança mínima' : `Poupança mínima (${state.metaPct}%)`);
    const linha = (sinal, rot, val, cls = '') => `<div class="c-row ${cls}"><span class="sig ${sinal === '+' ? 'mais' : sinal === '−' ? 'menos' : 'igual'}" aria-hidden="true">${sinal}</span><span>${rot}</span><b>${val}</b></div>`;
    $('#formula').innerHTML =
      (c.saldoAnterior ? linha(c.saldoAnterior > 0 ? '+' : '−', `Saldo de ${monthName(addMonths(cur, -1), true)}`, brl(Math.abs(c.saldoAnterior))) : '') +
      linha('+', 'Receitas previstas', brl(c.receitas)) +
      linha('−', 'Gastos fixos', brl(c.fixos)) +
      linha('−', 'Faturas de cartão do mês', brl(c.cartao)) +
      linha('−', poupLabel, brl(c.poupanca)) +
      linha('=', 'Limite para gastos à vista', brl(c.limiteVar), 'c-sub') +
      linha('−', 'Gastos à vista já lançados', brl(c.variaveis)) +
      `<div class="c-total"><span>Disponível para gastar</span><b class="${c.restante < 0 ? 'neg' : 'pos'}">${brl(c.restante)}</b></div>`;
    $('#usoPct').textContent = pct(uso);
    $('#usoBar').className = 'bar' + (uso > 1 ? ' over' : uso > .8 ? ' warn' : '');
    $('#usoBar span').style.width = Math.min(100, uso * 100) + '%';

    const tips = gerarDicas(cur, c);
    const icn = { success: 'i-check', warning: 'i-alert', error: 'i-x', info: 'i-info' };
    $('#tips').innerHTML = tips.map(([k, tt, tx]) => `<div class="alert a-${k}"><span class="ic">${icon(icn[k])}</span><div><b>${esc(tt)}</b><div>${esc(tx)}</div></div></div>`).join('');
    const nAt = tips.filter(t => t[0] === 'error' || t[0] === 'warning').length;
    $('#tipsCount').textContent = nAt ? `${nAt} ${nAt > 1 ? 'pontos' : 'ponto'} de atenção` : 'tudo em ordem';

    const all = gastosPorCategoria(cur), fixCat = {};
    c.recs.filter(r => r.tipo === 'despesa').forEach(r => fixCat[r.categoria] = (fixCat[r.categoria] || 0) + r.valor);
    const entries = Object.entries(all).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
    const total = entries.reduce((a, [, v]) => a + v, 0) || 1;
    $('#catList').innerHTML = entries.length ? entries.map(([k, v]) => {
      const col = catColor(k);
      return `<div class="cat" style="--c:${col}">${avatar(k)}<div class="cat-info"><div class="row"><span>${esc(k)} <small>${pct(v / total)}${fixCat[k] ? ' · fixo ' + brl(fixCat[k]) : ''}</small></span><b>${brl(v)}</b></div><div class="bar"><span style="width:${v / entries[0][1] * 100}%"></span></div></div></div>`;
    }).join('') : emptyState('i-cart', 'Nenhum gasto neste mês', 'Cadastre seus fixos, lance um gasto ou importe um extrato para ver a divisão por categoria.');

    renderChart();
    renderProjecao(c, ctx);
  }

  function renderProjecao(c, ctx) {
    const mediaVar = media(varMes, cur) ?? (c.variaveis || 0);
    const mediaCartao = media(m => totalFatura(m), cur) ?? 0;
    let acc = 0;
    $('#proj').innerHTML = [0, 1, 2, 3, 4, 5].map(i => {
      const m = addMonths(cur, i), x = calcMes(m);
      const varPrev = i === 0 ? Math.max(c.variaveis, ctx.status === 'atual' && ctx.dia > 0 ? c.variaveis / ctx.dia * ctx.dim : c.variaveis) : Math.max(x.variaveis, mediaVar);
      const gastos = varPrev + (i === 0 ? 0 : Math.max(0, mediaCartao - x.cartao));
      const livre = x.saldoAnterior + x.receitas - x.fixos - x.cartao - gastos;
      const sobra = livre - x.poupanca; acc += livre;
      const base = Math.max(x.receitas, x.fixos + x.cartao + gastos + x.poupanca, 1);
      const seg = (v, cls, nome) => v > 0 ? `<i class="${cls}" style="width:${v / base * 100}%" title="${nome}: ${brl(v)}"></i>` : '';
      return `<article class="mes-card${i === 0 ? ' atual' : ''}">
        <div class="mc-top"><b>${monthName(m, true)}</b>${i === 0 ? '<span class="badge b-primary">agora</span>' : ''}</div>
        <small>Sobra depois de guardar</small>
        <div class="mc-v ${sobra < 0 ? 'neg' : 'pos'}">${brl(sobra)}</div>
        <div class="mc-barra" role="img" aria-label="Receitas ${brl(x.receitas)}: fixos ${brl(x.fixos)}, faturas ${brl(x.cartao)}, gastos previstos ${brl(gastos)}, poupança e objetivos ${brl(x.poupanca)}">${seg(x.fixos, 's-fix', 'Fixos')}${seg(x.cartao, 's-fat', 'Faturas')}${seg(gastos, 's-gas', 'Gastos previstos')}${seg(x.poupanca, 's-pou', 'Poupança e objetivos')}</div>
        <dl>
          <div><dt>Receitas</dt><dd>${brl(x.receitas)}</dd></div>
          <div><dt>Fixos + faturas</dt><dd>${brl(x.fixos + x.cartao)}</dd></div>
          <div><dt>Gastos previstos</dt><dd>${brl(gastos)}</dd></div>
          <div><dt>Guardar</dt><dd>${brl(x.poupanca)}</dd></div>
          <div class="acc"><dt title="Soma da sobra e do que foi guardado desde este mês">Acumulado (sobra + guardado)</dt><dd>${brl(acc)}</dd></div>
        </dl>
      </article>`;
    }).join('') + `<div class="proj-legenda"><span><i class="s-fix"></i>Fixos</span><span><i class="s-fat"></i>Faturas</span><span><i class="s-gas"></i>Gastos previstos</span><span><i class="s-pou"></i>Poupança e objetivos</span></div>`;
  }

  function renderChart() {
    const meses = [-5, -4, -3, -2, -1, 0].map(i => addMonths(cur, i));
    const d = meses.map(m => { const x = calcMes(m); return { m, in: x.receitas, out: x.fixos + x.variaveis + x.cartao }; });
    const W = 560, H = 220, padL = 56, padB = 28, padT = 10, ih = H - padB - padT, iw = W - padL - 8;
    const rawMax = Math.max(1, ...d.map(o => Math.max(o.in, o.out)));
    const step = niceStep(rawMax / 4), max = step * 4;
    const y = v => padT + ih - v / max * ih;
    const slot = iw / d.length, bw = Math.min(22, slot * .28);
    const kfmt = v => v >= 1000 ? (v / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + 'k' : String(Math.round(v));
    let s = '';
    for (let i = 0; i <= 4; i++) { const v = step * i; s += `<line x1="${padL}" x2="${W - 8}" y1="${y(v)}" y2="${y(v)}" stroke="#eef1f5"/><text x="${padL - 10}" y="${y(v) + 4}" text-anchor="end">${kfmt(v)}</text>`; }
    d.forEach((o, i) => {
      const cx = padL + slot * i + slot / 2, isCur = i === d.length - 1;
      s += `<rect x="${cx - bw - 2}" y="${y(o.in)}" width="${bw}" height="${Math.max(0, padT + ih - y(o.in))}" rx="4" fill="#12a37f"><title>Receitas ${brl(o.in)}</title></rect>`;
      s += `<rect x="${cx + 2}" y="${y(o.out)}" width="${bw}" height="${Math.max(0, padT + ih - y(o.out))}" rx="4" fill="#1d5fd1"><title>Despesas ${brl(o.out)}</title></rect>`;
      s += `<text x="${cx}" y="${H - 8}" text-anchor="middle" style="${isCur ? 'fill:#161c24;font-weight:600' : ''}">${monthName(o.m, true)}</text>`;
    });
    $('#chart').innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Receitas e despesas dos últimos 6 meses">${s}</svg>`;
  }
  function niceStep(v) { const p = Math.pow(10, Math.floor(Math.log10(v || 1))), n = v / p; return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p; }
  function emptyState(ic, t, p, acao = '') { return `<div class="empty"><div class="ic">${icon(ic)}</div><h3>${t}</h3><p>${p}</p>${acao}</div>`; }

  /** Linha de lista: avatar da categoria, texto, valor e ações. */
  function linhaItem({ cat, titulo, sub = '', valor, clsValor = '', selCat = '', acoes = '' }) {
    return `<div class="item">${avatar(cat)}
      <div class="it-txt"><b>${esc(titulo)}</b><span>${sub}</span></div>
      ${selCat}
      <div class="it-val ${clsValor}">${valor}</div>
      <div class="it-acoes">${acoes}</div></div>`;
  }

  function renderLanc() {
    const f = $('#filtroCat').value, mes = lancMes(cur);
    $('#cTodos').textContent = mes.length;
    $('#cDesp').textContent = mes.filter(l => l.tipo === 'despesa').length;
    $('#cRec').textContent = mes.filter(l => l.tipo === 'receita').length;
    const saidas = sum(mes.filter(l => l.tipo === 'despesa')), entradas = sum(mes.filter(l => l.tipo === 'receita'));
    const porCat = {}; mes.filter(l => l.tipo === 'despesa').forEach(l => porCat[l.categoria] = (porCat[l.categoria] || 0) + l.valor);
    const maior = Object.entries(porCat).sort((a, b) => b[1] - a[1])[0];
    $('#lancResumo').innerHTML = tile('Saídas à vista', brl(saidas), `${mes.filter(l => l.tipo === 'despesa').length} lançamentos`) +
      tile('Entradas avulsas', brl(entradas), '', 'pos') +
      tile('Maior categoria', maior ? esc(maior[0]) : '—', maior ? brl(maior[1]) : '');
    const items = mes.filter(l => (!f || l.categoria === f) && (!filtroTipo || l.tipo === filtroTipo)).sort((a, b) => b.data.localeCompare(a.data));
    if (!items.length) {
      $('#lancLista').innerHTML = emptyState('i-wallet', 'Nenhum lançamento por aqui', 'Use “Novo lançamento” ou importe o extrato do banco (OFX ou CSV).');
      return;
    }
    const grupos = {};
    items.forEach(l => (grupos[l.data] ||= []).push(l));
    $('#lancLista').innerHTML = Object.entries(grupos).map(([dia, ls]) => {
      const tot = sum(ls, l => l.tipo === 'receita' ? l.valor : -l.valor);
      return `<div class="grupo"><div class="grupo-h"><span>${rotuloDia(dia)}</span><span class="${tot >= 0 ? 'pos' : ''}">${tot >= 0 ? '+ ' : '− '}${brl(Math.abs(tot))}</span></div>
        ${ls.map(l => linhaItem({
          cat: l.categoria, titulo: l.descricao,
          sub: `${l.tipo === 'receita' ? 'Receita' : 'Despesa'}${l.origem === 'importado' ? ' · importado' : ''}`,
          selCat: `<select class="inline" data-cat-lanc="${l.id}" aria-label="Categoria de ${esc(l.descricao)}">${catOptions(l.categoria)}</select>`,
          valor: `${l.tipo === 'receita' ? '+ ' : '− '}${brl(l.valor)}`, clsValor: l.tipo === 'receita' ? 'pos' : '',
          acoes: `<button class="icon-btn" data-edit-lanc="${l.id}" aria-label="Editar ${esc(l.descricao)}">${icon('i-edit')}</button><button class="icon-btn del" data-del-lanc="${l.id}" aria-label="Excluir ${esc(l.descricao)}">${icon('i-trash')}</button>`,
        })).join('')}</div>`;
    }).join('');
  }

  function renderCartoes() {
    const vazio = !state.cartoes.length;
    $('#cartoesConteudo').hidden = vazio;
    $('#btnNovaCompra').hidden = vazio; $('#btnImpFatura').hidden = vazio;
    $('#cartoesVazio').innerHTML = vazio ? `<div class="card">${emptyState('i-card', 'Nenhum cartão cadastrado', 'Cadastre seus cartões com o dia de fechamento e de vencimento. O app distribui cada compra e cada parcela na fatura certa.', '<button class="btn primary" data-open="cartao">Cadastrar cartão</button>')}</div>` : '';
    if (vazio) return;
    const c = cartaoPorId(cartaoSel);
    $('#segCartoes').innerHTML = state.cartoes.map(k => `<button data-cartao="${k.id}" class="${k.id === c.id ? 'on' : ''}" title="${esc(k.nome)}"><span class="sc-nome">${esc(k.nome)}</span> <small>${brl(totalFatura(cur, k.id))}</small></button>`).join('');

    const usado = limiteUsado(c), lim = c.limite;
    $('#plastico').innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:flex-start;position:relative"><div class="nome">${esc(c.nome)}</div><div class="chip"></div></div>
      <div class="uso">${lim ? `<div class="row"><span>Limite usado</span><span>${brl(usado)} de ${brl(lim)}</span></div><div class="bar"><span style="width:${Math.min(100, usado / lim * 100)}%"></span></div>`
        : `<div class="row"><span>Em aberto (parcelas a vencer)</span><span>${brl(usado)}</span></div>`}</div>
      <div class="info"><span>Fecha dia<b>${c.dia_fechamento}</b></span><span>Vence dia<b>${c.dia_vencimento}</b></span><span>Disponível<b>${lim ? brl(lim - usado) : '—'}</b></span></div>`;

    const tot = totalFatura(cur, c.id), st = statusFatura(c, cur), [cls, ic, lbl] = STATUS_FAT[st];
    const prox = totalFatura(addMonths(cur, 1), c.id);
    $('#fatKpis').innerHTML = `
      <div class="card kpi"><div class="l">Fatura de ${monthName(cur, true)}</div><div class="v">${brl(tot)}</div><div class="h"><span class="badge ${cls}">${icon(ic)}${lbl}</span></div></div>
      <div class="card kpi"><div class="l">Fecha → vence</div><div class="v" style="font-size:18px">${ddmm(fechamentoDe(c, cur))} → ${ddmm(vencimentoDe(c, cur))}</div><div class="h">Melhor dia de compra: ${c.dia_fechamento}</div></div>
      <div class="card kpi"><div class="l">Próxima fatura (${monthName(addMonths(cur, 1), true)})</div><div class="v">${brl(prox)}</div><div class="h">já comprometido</div></div>`;

    const meses = [0, 1, 2, 3, 4, 5].map(i => addMonths(cur, i)), vals = meses.map(m => totalFatura(m, c.id)), mx = Math.max(1, ...vals);
    $('#timeline').innerHTML = meses.map((m, i) => `<button data-ir-mes="${m}" class="${i === 0 ? 'on' : ''}"><small>${monthName(m, true)}</small><b>${brl(vals[i])}</b><i style="width:${Math.max(4, vals[i] / mx * 100)}%"></i></button>`).join('');

    $('#fatTitulo').textContent = `Fatura ${c.nome} · ${monthName(cur)}`;
    const paga = faturaPaga(c.id, cur);
    $('#fatAcoes').innerHTML = `
      ${tot > 0 || paga ? `<button class="btn ${paga ? 'secondary' : 'green'} sm" data-fatura-paga="${c.id}">${icon(paga ? 'i-x' : 'i-check')}${paga ? 'Desmarcar pagamento' : 'Marcar fatura como paga'}</button>` : ''}
      <button class="icon-btn" data-edit-cartao="${c.id}" title="Editar cartão" aria-label="Editar cartão">${icon('i-edit')}</button>
      <button class="icon-btn del" data-del-cartao="${c.id}" title="Excluir cartão" aria-label="Excluir cartão">${icon('i-trash')}</button>`;

    const itens = itensFatura(cur, c.id);
    $('#fatLista').innerHTML = itens.length ? `<div class="lista">${itens.map(it => linhaItem({
      cat: it.categoria, titulo: it.compra.descricao,
      sub: `${ddmm(it.compra.data)} · ${it.compra.parcelas > 1 ? `parcela ${it.n} de ${it.compra.parcelas} (total ${brl(it.compra.valor_total)})` : it.valor < 0 ? 'estorno / crédito' : 'à vista no cartão'}${it.compra.origem === 'importado' ? ' · importado' : ''}`,
      selCat: `<select class="inline" data-cat-compra="${it.compra.id}" aria-label="Categoria de ${esc(it.compra.descricao)}">${catOptions(it.categoria)}</select>`,
      valor: brl(it.valor), clsValor: it.valor < 0 ? 'pos' : '',
      acoes: `<button class="icon-btn" data-edit-compra="${it.compra.id}" aria-label="Editar ${esc(it.compra.descricao)}">${icon('i-edit')}</button><button class="icon-btn del" data-del-compra="${it.compra.id}" aria-label="Excluir ${esc(it.compra.descricao)}">${icon('i-trash')}</button>`,
    })).join('')}</div><div class="total-linha"><span>Total da fatura</span><b>${brl(tot)}</b></div>`
      : emptyState('i-card', 'Nenhuma compra nesta fatura', 'Use “Nova compra” ou importe a fatura do cartão (CSV ou OFX).');
  }

  // ---------- contas do mês (fixos + faturas): marcar como pago ----------
  const diffDias = (de, ate) => Math.round((Date.parse(ate) - Date.parse(de)) / 864e5);
  function contasDoMes(mk, comReceitas) {
    const hoje = todayISO(), itens = [];
    recAtivos(mk).filter(r => comReceitas || r.tipo === 'despesa').forEach(r => {
      const p = (state.pagos[mk] || {})[r.id];
      itens.push({ tipo: 'fixo', receita: r.tipo === 'receita', id: r.id, nome: r.descricao, valor: r.valor, venc: dataNoMes(mk, r.dia), pago: !!p, pagoEm: typeof p === 'string' ? p : null });
    });
    state.cartoes.forEach(c => {
      const tot = totalFatura(mk, c.id), fp = faturaPaga(c.id, mk);
      if (tot > 0 || fp) itens.push({ tipo: 'fatura', id: c.id, nome: `Fatura ${c.nome}`, valor: fp?.valor || tot, venc: vencimentoDe(c, mk), pago: !!fp, pagoEm: fp?.pago_em || null });
    });
    itens.forEach(i => { i.dias = diffDias(hoje, i.venc); i.atrasada = !i.pago && i.dias < 0; });
    return itens.sort((a, b) => a.pago - b.pago || a.venc.localeCompare(b.venc));
  }
  function textoVenc(i, receita) {
    if (i.pago) return { cls: 'ok', txt: `${receita ? 'Recebido' : 'Pago'}${i.pagoEm ? ' em ' + ddmm(i.pagoEm) : ''}` };
    if (i.dias < 0) return { cls: 'atraso', txt: `${receita ? 'Atrasado' : 'Venceu'} há ${-i.dias} ${i.dias === -1 ? 'dia' : 'dias'}` };
    if (i.dias === 0) return { cls: 'perto', txt: receita ? 'Cai hoje' : 'Vence hoje' };
    if (i.dias <= 5) return { cls: 'perto', txt: `${receita ? 'Cai' : 'Vence'} em ${i.dias} ${i.dias === 1 ? 'dia' : 'dias'}` };
    return { cls: '', txt: `${receita ? 'Cai' : 'Vence'} em ${ddmm(i.venc)}` };
  }
  function linhaConta(i) {
    const v = textoVenc(i, i.receita);
    return `<div class="conta${i.pago ? ' paga' : ''}${i.atrasada ? ' atrasada' : ''}">
        <button class="check" data-conta-tipo="${i.tipo}" data-conta-id="${i.id}" aria-pressed="${i.pago}" aria-label="${i.pago ? 'Desmarcar' : 'Marcar'} ${esc(i.nome)} como ${i.receita ? 'recebida' : 'paga'}">${icon('i-check')}</button>
        <div class="ct-txt"><b>${esc(i.nome)}</b><span class="ct-st ${v.cls}">${v.txt}${i.tipo === 'fatura' ? ' · cartão' : ''}</span></div>
        <b class="ct-v">${brl(i.valor)}</b>
      </div>`;
  }
  let filtroContas = 'pendentes';
  function renderContas() {
    const itens = contasDoMes(cur), pagas = itens.filter(i => i.pago), pend = itens.filter(i => !i.pago);
    const total = sum(itens), pago = sum(pagas), atras = pend.filter(i => i.atrasada).length;
    $('#cPend').textContent = pend.length; $('#cTodas').textContent = itens.length;
    $('#contasSub').textContent = itens.length ? `${pagas.length} de ${itens.length} pagas · ${brl(pago)} de ${brl(total)}${atras ? ` · ${atras} ${atras > 1 ? 'atrasadas' : 'atrasada'}` : ''}` : '';
    const pctV = total ? pago / total : 0;
    $('#contasBar').style.width = (pctV * 100) + '%';
    $('#contasBar').parentElement.className = 'bar' + (atras ? ' over' : '');
    $('#contasPct').textContent = pct(pctV);
    $('.contas-prog').hidden = !itens.length;
    const lista = filtroContas === 'pendentes' ? pend : itens;
    if (!itens.length) { $('#contasLista').innerHTML = `<p class="hint">Nenhuma conta neste mês. Cadastre despesas fixas na aba Fixos ou compras nos Cartões.</p>`; return; }
    if (!lista.length) { $('#contasLista').innerHTML = `<div class="contas-ok">${icon('i-check')}<div><b>Tudo pago em ${monthName(cur, true)}</b><span>${brl(pago)} em ${pagas.length} ${pagas.length === 1 ? 'conta' : 'contas'}.</span></div></div>`; return; }
    $('#contasLista').innerHTML = lista.map(linhaConta).join('');
  }
  $$('#segContas button').forEach(b => b.onclick = () => { filtroContas = b.dataset.c; $$('#segContas button').forEach(x => x.classList.toggle('on', x === b)); renderContas(); });

  function renderRec() {
    const ativos = recAtivos(cur);
    $('#cRecMes').textContent = ativos.length; $('#cRecAll').textContent = state.recorrentes.length;
    $('#recHint').hidden = viewRec !== 'mes';
    $('#fixosResumo').hidden = viewRec !== 'mes';
    if (viewRec === 'mes') {
      const recs = ativos.slice().sort((a, b) => a.dia - b.dia);
      if (!recs.length) { $('#recLista').innerHTML = `<div class="card">${emptyState('i-repeat', 'Nenhum recorrente neste mês', 'Cadastre seu salário, aluguel, contas e assinaturas para o app calcular a projeção.')}</div>`; return; }
      const hoje = todayISO();
      const info = recs.map(r => { const p = (state.pagos[cur] || {})[r.id], venc = dataNoMes(cur, r.dia); return { r, pago: !!p, pagoEm: typeof p === 'string' ? p : null, venc, dias: diffDias(hoje, venc) }; });
      const desp = info.filter(i => i.r.tipo === 'despesa'), pagas = desp.filter(i => i.pago), atras = desp.filter(i => !i.pago && i.dias < 0);
      $('#fixosResumo').innerHTML = tile('Contas pagas', `${pagas.length} de ${desp.length}`, desp.length ? pct(pagas.length / desp.length) + ' das despesas fixas' : '', pagas.length === desp.length && desp.length ? 'pos' : '') +
        tile('Já pago', brl(sum(pagas, i => i.r.valor)), monthName(cur, true)) +
        tile('Falta pagar', brl(sum(desp.filter(i => !i.pago), i => i.r.valor)), atras.length ? `${atras.length} ${atras.length > 1 ? 'atrasadas' : 'atrasada'}` : 'nenhuma atrasada', atras.length ? 'aviso' : '');
      $('#recLista').innerHTML = `<div class="fixos-grade">${info.sort((a, b) => a.pago - b.pago || a.r.dia - b.r.dia).map(i => {
        const r = i.r, receita = r.tipo === 'receita', v = textoVenc(i, receita);
        const st = i.pago ? 'pago' : i.dias < 0 ? 'atrasado' : 'pendente';
        return `<article class="fixo-card ${st}">
          <div class="fc-top"><span class="dia" aria-label="Dia ${r.dia}">${r.dia}</span><span class="ct-st ${v.cls}">${v.txt}</span></div>
          <b class="fc-nome">${esc(r.descricao)}</b>
          <span class="fc-sub">${avatar(r.categoria)}${esc(r.categoria)}${parcelaInfo(r)}</span>
          <div class="fc-v ${receita ? 'pos' : ''}">${receita ? '+ ' : ''}${brl(r.valor)}</div>
          <button class="pagar-btn${i.pago ? ' feito' : ''}" data-pago="${r.id}" aria-pressed="${i.pago}">${icon(i.pago ? 'i-check' : 'i-plus')}<span>${i.pago ? (receita ? 'Recebido · desfazer' : 'Pago · desfazer') : (receita ? 'Marcar como recebido' : 'Marcar como pago')}</span></button>
        </article>`;
      }).join('')}</div>`;
    } else {
      const all = state.recorrentes.slice().sort((a, b) => b.tipo.localeCompare(a.tipo) || b.valor - a.valor);
      if (!all.length) { $('#recLista').innerHTML = `<div class="card">${emptyState('i-repeat', 'Nada cadastrado ainda', 'Use “Novo recorrente” para começar.')}</div>`; return; }
      $('#recLista').innerHTML = `<div class="card pad"><div class="lista">${all.map(r => linhaItem({
        cat: r.categoria, titulo: r.descricao,
        sub: `${r.tipo === 'receita' ? 'Receita' : 'Despesa'} fixa · dia ${r.dia} · ${monthName(r.inicio, true)} → ${r.fim ? monthName(r.fim, true) : 'sem fim'}`,
        valor: brl(r.valor), clsValor: r.tipo === 'receita' ? 'pos' : '',
        acoes: `<button class="icon-btn" data-end-rec="${r.id}" title="Encerrar a partir do mês selecionado" aria-label="Encerrar ${esc(r.descricao)}">${icon('i-stop')}</button><button class="icon-btn del" data-del-rec="${r.id}" title="Excluir de todos os meses" aria-label="Excluir ${esc(r.descricao)}">${icon('i-trash')}</button>`,
      })).join('')}</div></div>`;
    }
  }
  function parcelaInfo(r) {
    if (!r.fim) return '';
    return ` · parcela ${monthDiff(r.inicio, cur) + 1} de ${monthDiff(r.inicio, r.fim) + 1}`;
  }

  // ---------- objetivos e metas: telas ----------
  function renderObjetivos() {
    const objs = state.objetivos, metas = state.metasGasto;
    const planos = objs.map(o => [o, planoObjetivo(o)]);
    const ativos = planos.filter(([, p]) => !p.concluido);
    const totalGuardado = sum(planos, ([, p]) => p.g);
    const planoMensal = sum(ativos, ([, p]) => p.mensal);
    const sits = metas.map(m => situacaoMeta(m, cur));
    const okMetas = sits.filter(s => s.st === 'ok').length;
    const renda = calcMes(hojeMes()).receitas;
    $('#objResumo').innerHTML = tile('Guardado nos objetivos', brl(totalGuardado), `${objs.length} ${objs.length === 1 ? 'objetivo' : 'objetivos'}`) +
      tile('Plano mensal', brl(planoMensal), renda ? `${pct(planoMensal / renda)} da renda` : 'para os objetivos ativos') +
      tile('Metas de gasto em dia', metas.length ? `${okMetas} de ${metas.length}` : '—', metas.length ? monthName(cur, true) : 'nenhuma meta criada', metas.length && okMetas < metas.length ? 'aviso' : '');

    $('#objLista').innerHTML = objs.length ? planos.map(([o, p]) => cardObjetivo(o, p)).join('')
      : `<div class="vazio-largo">${emptyState('i-target', 'Nenhum objetivo ainda', 'Crie uma reserva (ex.: emergência, viagem) ou planeje uma compra. O app pesquisa o preço do item na web e calcula quanto guardar por mês.', '<button class="btn primary" data-open="objetivo">Criar objetivo</button>')}</div>`;

    $('#metaLista').innerHTML = metas.length ? metas.map((m, i) => cardMeta(m, sits[i])).join('')
      : `<div class="vazio-largo">${emptyState('i-gauge', 'Nenhuma meta de gasto', 'Defina um teto mensal, por exemplo R$ 1.100 de combustível. O app soma o que bate no seu extrato e nos cartões e avisa antes de passar.', '<button class="btn secondary" data-open="meta">Criar meta de gasto</button>')}</div>`;
  }

  function cardObjetivo(o, p) {
    const compra = o.tipo === 'compra', mk = cur, feito = aporteNoMes(o, mk);
    const cor = p.concluido ? 'var(--success)' : p.atrasado ? 'var(--warning)' : 'var(--green)';
    const pr = o.preco_ref;
    const precoTxt = compra && pr && pr.mediana ? `<div class="oc-preco">${icon('i-search')}<span>Preço na web: <b>${brl(pr.mediana)}</b>${pr.min && pr.max && pr.min !== pr.max ? ` (de ${brl(pr.min)} a ${brl(pr.max)})` : ''} · ${pr.amostras} ${pr.amostras === 1 ? 'oferta' : 'ofertas'} no ${esc(pr.fonte || 'Buscapé')}, ${pr.consultado_em ? dataBR(pr.consultado_em.slice(0, 10)) : ''}</span><button class="link" data-atualizar-preco="${o.id}">Atualizar</button></div>` : '';
    let plano;
    if (p.concluido) plano = `<span class="badge b-success">${icon('i-check')}${o.concluido_em ? 'Concluído' : 'Valor atingido'}</span>`;
    else plano = `<div class="oc-plano"><div><span>Guardar por mês</span><b>${brl(p.mensal)}</b></div><div><span>${p.atrasado ? 'Prazo vencido' : 'Chega em'}</span><b class="${p.atrasado ? 'neg' : ''}">${p.atrasado ? monthName(o.prazo, true) : monthName(p.chegada, true)}</b><small>${p.atrasado ? 'ajuste o plano' : `${p.meses} ${p.meses === 1 ? 'mês' : 'meses'}`}</small></div></div>`;
    const acaoAporte = p.concluido
      ? (o.concluido_em ? `<button class="btn ghost sm" data-concluir="${o.id}">Reabrir</button>` : `<button class="btn green sm" data-concluir="${o.id}">${icon('i-check')}Marcar como concluído</button>`)
      : o.inicio > mk ? `<span class="hint">Começa em ${monthName(o.inicio, true)}</span>`
        : `<button class="aporte ${feito ? 'feito' : ''}" data-aporte="${o.id}" data-valor="${feito ? feito.valor : p.mensal}">${icon(feito ? 'i-check' : 'i-plus')}<span>${feito ? `Guardei ${brl(feito.valor)} em ${monthName(mk, true)}` : `Registrar ${brl(p.mensal)} em ${monthName(mk, true)}`}</span></button>`;
    return `<article class="obj-card ${p.concluido ? 'concluido' : ''}">
      <div class="oc-top">
        <span class="oc-ic ${compra ? 'compra' : ''}" aria-hidden="true">${icon(compra ? 'i-bag' : 'i-piggy')}</span>
        <div class="oc-tit"><h3>${esc(o.nome)}</h3><span>${compra ? 'Compra planejada' : 'Reserva'}${o.prazo ? ` · até ${monthName(o.prazo, true)}` : ''}</span></div>
        <div class="oc-menu"><button class="icon-btn" data-edit-obj="${o.id}" aria-label="Editar ${esc(o.nome)}">${icon('i-edit')}</button><button class="icon-btn del" data-del-obj="${o.id}" aria-label="Excluir ${esc(o.nome)}">${icon('i-trash')}</button></div>
      </div>
      <div class="oc-progresso">
        <div class="oc-anel">${anel(p.pct, 76, cor, 8)}<b>${pct(p.pct)}</b></div>
        <div class="oc-num"><span>Guardado</span><b>${brl(p.g)}</b><small>de ${brl(o.valor_alvo)}${p.falta ? ` · faltam ${brl(p.falta)}` : ''}</small></div>
      </div>
      ${plano}
      ${precoTxt}
      <div class="oc-acao">${acaoAporte}</div>
    </article>`;
  }

  function cardMeta(m, s) {
    const filtro = [m.categoria ? `Categoria ${esc(m.categoria)}` : '', m.palavras ? `palavras: ${esc(m.palavras)}` : ''].filter(Boolean).join(' · ');
    const largura = Math.min(100, s.pct * 100), ritmoPos = s.ritmo ? Math.min(100, s.ritmo / m.valor * 100) : null;
    const chips = [
      s.restante >= 0 ? `<span class="chip-info">Restam <b>${brl(s.restante)}</b></span>` : `<span class="chip-info neg">Passou <b>${brl(-s.restante)}</b></span>`,
      s.ritmo ? `<span class="chip-info ${s.ritmo > m.valor ? 'neg' : ''}">No ritmo: <b>${brl(s.ritmo)}</b> no mês</span>` : '',
      s.media ? `<span class="chip-info">Média de 3 meses: <b>${brl(s.media)}</b></span>` : '',
    ].join('');
    const rot = { ok: ['b-success', 'Dentro da meta'], perto: ['b-warning', 'Perto do limite'], acima: ['b-error', 'Acima da meta'] }[s.st];
    return `<article class="meta-card st-${s.st}">
      <div class="mt-top"><div><h3>${esc(m.nome)}</h3><span class="mt-filtro">${filtro}</span></div>
        <div class="oc-menu"><button class="icon-btn" data-edit-meta="${m.id}" aria-label="Editar meta ${esc(m.nome)}">${icon('i-edit')}</button><button class="icon-btn del" data-del-meta="${m.id}" aria-label="Excluir meta ${esc(m.nome)}">${icon('i-trash')}</button></div></div>
      <div class="mt-valores"><b>${brl(s.total)}</b><span>de ${brl(m.valor)}</span><span class="badge ${rot[0]}">${rot[1]}</span></div>
      <div class="mt-barra" role="img" aria-label="${pct(s.pct)} da meta usada"><span style="width:${largura}%"></span>${ritmoPos != null ? `<i style="left:${ritmoPos}%" title="Projeção no ritmo atual"></i>` : ''}</div>
      <div class="mt-chips">${chips}</div>
      ${s.itens.length ? `<details class="mt-itens"><summary>Ver ${s.itens.length} ${s.itens.length === 1 ? 'gasto' : 'gastos'} de ${monthName(cur, true)}</summary><div class="lista compacta">${s.itens.map(i => linhaItem({ cat: i.categoria, titulo: i.descricao, sub: `${ddmm(i.data)} · ${esc(i.onde)}`, valor: brl(i.valor) })).join('')}</div></details>` : `<p class="hint">Nenhum gasto encontrado em ${monthName(cur, true)}.</p>`}
    </article>`;
  }

  function renderConfig() {
    const fm = $('#formMeta');
    if (document.activeElement?.form !== fm) { fm.pct.value = state.metaPct; fm.fixo.value = state.metaFixo != null ? String(state.metaFixo).replace('.', ',') : ''; }
    $('#catChips').innerHTML = state.categorias.map(c => `<span class="badge b-neutral">${catDot(c)}${esc(c)}<button data-del-cat="${esc(c)}" aria-label="Remover ${esc(c)}">${icon('i-x')}</button></span>`).join('');
    $('#regras').innerHTML = state.regras.length
      ? `<div class="chips">${state.regras.map(r => `<span class="badge b-neutral regra">“${esc(r.termo)}” → ${catDot(r.categoria)}${esc(r.categoria)}<button data-del-regra="${esc(r.termo)}" aria-label="Remover regra ${esc(r.termo)}">${icon('i-x')}</button></span>`).join('')}</div>`
      : '<p class="hint">Nenhuma regra ainda. Ao trocar a categoria de um lançamento ou de uma linha do extrato, o app lembra para as próximas vezes.</p>';
  }

  function fillSelects() {
    const opts = state.categorias.map(c => `<option>${esc(c)}</option>`).join('');
    $$('select[name=categoria]').forEach(s => {
      const v = s.value;
      s.innerHTML = (s.id === 'mCat' ? '<option value="">Qualquer categoria</option>' : '') + opts;
      if (v && (state.categorias.includes(v) || s.id === 'mCat')) s.value = v;
    });
    const fcat = $('#filtroCat'), v = fcat.value;
    fcat.innerHTML = '<option value="">Todas as categorias</option>' + opts; fcat.value = v;
    const ks = $('#kCartaoSel'), kv = ks.value;
    ks.innerHTML = state.cartoes.map(c => `<option value="${c.id}">${esc(c.nome)}</option>`).join('');
    ks.value = kv || cartaoSel || '';
  }

  // ---------- navegação ----------
  $$('header.app nav button').forEach(b => b.onclick = () => {
    $$('header.app nav button').forEach(x => x.classList.toggle('on', x === b));
    $$('main > section').forEach(s => s.hidden = s.id !== 'tab-' + b.dataset.tab);
    if (b.dataset.tab === 'admin') carregarAdmin();
    atualizarFab(b.dataset.tab);
    if (['resumo', 'lancamentos'].includes(b.dataset.tab)) $(`#tab-${b.dataset.tab} .page-head`).after($('#rapido'));
    window.scrollTo({ top: 0 });
  });
  const FAB = { resumo: ['lanc', 'Lançar', 'Novo lançamento'], fechamento: ['lanc', 'Lançar', 'Novo lançamento'], lancamentos: ['lanc', 'Lançar', 'Novo lançamento'], cartoes: ['compra', 'Compra', 'Nova compra no cartão'],
    fixos: ['rec', 'Fixo', 'Novo recorrente'], objetivos: ['objetivo', 'Objetivo', 'Novo objetivo'] };
  function atualizarFab(tab) {
    const f = $('#fab'); let cfg = FAB[tab];
    if (tab === 'cartoes' && state && !state.cartoes.length) cfg = ['cartao', 'Cartão', 'Novo cartão'];
    f.hidden = !cfg;
    if (!cfg) return;
    f.dataset.open = cfg[0]; f.querySelector('span').textContent = cfg[1]; f.setAttribute('aria-label', cfg[2]);
  }
  const goMonth = mk => { cur = mk; render(); };
  $('#prevMonth').onclick = () => goMonth(addMonths(cur, -1));
  $('#nextMonth').onclick = () => goMonth(addMonths(cur, 1));
  $('#todayMonth').onclick = () => goMonth(monthKey(new Date()));
  $('#filtroCat').onchange = renderLanc;
  $$('#segLanc button').forEach(b => b.onclick = () => { filtroTipo = b.dataset.f; $$('#segLanc button').forEach(x => x.classList.toggle('on', x === b)); renderLanc(); });
  $$('#segRec button').forEach(b => b.onclick = () => { viewRec = b.dataset.v; $$('#segRec button').forEach(x => x.classList.toggle('on', x === b)); renderRec(); });

  function bindTipo(segId, form) {
    $$(segId + ' button').forEach(b => b.onclick = () => {
      $$(segId + ' button').forEach(x => x.classList.toggle('on', x === b));
      form.tipo.value = b.dataset.t;
      if (b.dataset.t === 'receita') form.categoria.value = 'Salário';
      else if (form.categoria.value === 'Salário') form.categoria.selectedIndex = 0;
    });
  }
  bindTipo('#segTipoLanc', $('#formLanc'));
  bindTipo('#segTipoRec', $('#formRec'));

  // ---------- compra no cartão ----------
  const fc = $('#formCompra');
  $('#kParc').innerHTML = Array.from({ length: 24 }, (_, i) => `<option value="${i + 1}">${i ? (i + 1) + 'x' : 'À vista (1x)'}</option>`).join('');
  function atualizarFaturaCompra() {
    const c = cartaoPorId(fc.cartao_id.value);
    if (!c || !fc.data.value) return;
    const f = faturaDaCompra(c, fc.data.value);
    fc.primeira_fatura.value = f;
    const n = Number(fc.parcelas.value) || 1, v = parseValor(fc.valor_total.value);
    $('#kFatHint').textContent = `Vence em ${dataBR(vencimentoDe(c, f))}` + (n > 1 && v > 0 ? ` · ${n}x de ${brl(v / n)}` : '');
  }
  ['change', 'input'].forEach(ev => fc.addEventListener(ev, e => { if (e.target.name !== 'primeira_fatura') atualizarFaturaCompra(); }));

  // ---------- lançamento rápido: uma linha, atalhos e edição ----------
  const fl = $('#formLanc');
  /** Categoria do último gasto com a mesma descrição; sem histórico, usa as regras do extrato. */
  function sugerirCategoria(desc, tipo) {
    const n = I.norm(desc), antes = state.lancamentos.find(l => l.tipo === tipo && I.norm(l.descricao) === n);
    return antes?.categoria || I.categorizar(desc, state.regras, state.categorias, tipo).categoria;
  }
  function previaRapida() {
    const l = I.lerLinha($('#rapidoTxt').value, todayISO()), sel = $('#rapidoCat');
    sel.hidden = !l;
    $('#rapidoInfo').textContent = l ? `${l.tipo === 'receita' ? 'Receita' : 'Gasto'} de ${brl(l.valor)} · ${l.descricao} · ${rotuloDia(l.data)}`
      : 'Escreva o que foi e o valor. Aceita “ontem”, “12/12” e “+500 freela” para receita.';
    if (l && !sel.dataset.escolhida) sel.innerHTML = catOptions(sugerirCategoria(l.descricao, l.tipo));
    return l;
  }
  $('#rapidoTxt').oninput = previaRapida;
  $('#rapidoCat').onchange = e => { e.target.dataset.escolhida = '1'; };
  let lancando = false;
  async function lancar(dados) {
    if (lancando) return;
    lancando = true;
    const r = await api('addLancamento', dados);
    lancando = false;
    if (!r) return;
    cur = dados.data.slice(0, 7); render();
    toast(`${dados.descricao}, ${brl(dados.valor)}: lançado em ${dados.categoria}.`, false, ['Desfazer', () => api('delLancamento', { id: r.id })]);
    return true;
  }
  $('#rapido').onsubmit = async e => {
    e.preventDefault();
    const l = previaRapida(), txt = $('#rapidoTxt'), sel = $('#rapidoCat');
    if (!l) { txt.focus(); return toast('Escreva a descrição e o valor, por exemplo: mercado 85,90', true); }
    if (!await lancar({ ...l, categoria: sel.value })) return;
    txt.value = ''; sel.dataset.escolhida = ''; previaRapida(); txt.focus();
  };
  /** Gastos repetidos nos últimos 90 dias, com o valor da última vez. */
  function frequentes() {
    const desde = new Date(Date.now() - 90 * 864e5).toISOString().slice(0, 10), g = {};
    state.lancamentos.filter(l => l.tipo === 'despesa' && l.data >= desde).forEach(l => (g[I.norm(l.descricao)] ||= { l, n: 0 }).n++);
    return Object.values(g).filter(x => x.n > 1).sort((a, b) => b.n - a.n).slice(0, 6).map(x => x.l);
  }
  function renderRapido() {
    $('#rapidoFreq').innerHTML = frequentes().map(l => `<button type="button" class="preset" data-repetir="${l.id}" title="Lançar hoje">${esc(l.descricao)} <b>${brl(l.valor)}</b></button>`).join('');
    previaRapida();
  }
  function abrirLanc(l, data) {
    fl.reset(); fl.id.value = l?.id || '';
    $(`#segTipoLanc [data-t="${l?.tipo || 'despesa'}"]`).click();
    $('#lancTitulo').textContent = l ? 'Editar lançamento' : 'Novo lançamento';
    $('#lancOk').textContent = l ? 'Salvar alterações' : 'Adicionar lançamento';
    fl.data.value = l?.data || data || (cur === hojeMes() ? todayISO() : cur + '-01');
    if (l) { fl.descricao.value = l.descricao; fl.valor.value = l.valor.toFixed(2).replace('.', ','); fl.categoria.innerHTML = catOptions(l.categoria); }
    $('#dlgLanc').showModal(); fl.descricao.focus();
  }
  function abrirCompra(c) {
    fc.reset(); fillSelects(); fc.id.value = c?.id || '';
    $('#compraTitulo').textContent = c ? 'Editar compra no cartão' : 'Nova compra no cartão';
    $('#compraOk').textContent = c ? 'Salvar alterações' : 'Adicionar compra';
    fc.cartao_id.value = c?.cartao_id || cartaoSel;
    fc.data.value = c?.data || todayISO();
    if (c) {
      if (c.parcelas > 24) fc.parcelas.add(new Option(c.parcelas + 'x', c.parcelas));
      fc.descricao.value = c.descricao; fc.valor_total.value = c.valor_total.toFixed(2).replace('.', ','); fc.categoria.innerHTML = catOptions(c.categoria);
    }
    fc.parcelas.value = c?.parcelas || 1;
    atualizarFaturaCompra();
    if (c) { fc.primeira_fatura.value = c.primeira_fatura; $('#kFatHint').textContent = ''; }
    $('#dlgCompra').showModal(); fc.descricao.focus();
  }

  // ---------- fechamento do mês ----------
  /** Resultado do mês. A sobra desconta o que já foi guardado em objetivos, menos a parte que veio do próprio fechamento. */
  function resultadoMes(mk) {
    const c = calcMes(mk), f = state.fechamentos[mk], aportes = state.aportes.filter(a => a.mes === mk);
    const daSobra = f?.objetivo_id && aportes.some(a => a.objetivo_id === f.objetivo_id) ? f.sobra : 0;
    const guardado = r2(sum(aportes) - daSobra), gastos = r2(c.fixos + c.cartao + c.variaveis);
    return { c, f, guardado, gastos, sobra: r2(c.saldoAnterior + c.receitas - gastos - guardado), plano: Math.max(c.poupGeral, c.objetivos - daSobra) };
  }
  const temMovimento = mk => { const c = calcMes(mk); return c.receitas + c.fixos + c.cartao + c.variaveis > 0; };
  const destinoTxt = f => f.destino === 'proximo' ? (f.sobra < 0 ? 'descontada do mês seguinte' : 'levada para o mês seguinte')
    : f.destino === 'objetivo' ? `guardada em “${state.objetivos.find(o => o.id === f.objetivo_id)?.nome || 'objetivo excluído'}”` : 'só registrada';
  const blocoFechar = mk => `<div class="fech-aviso"><div><b>${monthName(mk)} ainda não foi fechado</b><span>Confira as contas, veja o resultado e escolha para onde vai a sobra.</span></div><button class="btn primary" data-fechar="${mk}">Revisar e fechar</button></div>`;

  let visao = 'plano', diaSel = null, destino = null;
  $$('#segVisao button').forEach(b => b.onclick = () => { visao = b.dataset.v; $$('#segVisao button').forEach(x => x.classList.toggle('on', x === b)); renderFechamento(); });

  function renderFechamento() {
    const ant = addMonths(hojeMes(), -1);
    $('#avisoFechar').innerHTML = !state.fechamentos[ant] && temMovimento(ant) ? blocoFechar(ant) : '';
    const r = resultadoMes(cur), f = r.f;
    $('#fechStatus').innerHTML = f
      ? `<div class="fech-aviso ok"><div><b>${monthName(cur)} fechado em ${new Date(f.em).toLocaleDateString("pt-BR")}</b><span>Sobra de ${brl(f.sobra)}, ${esc(destinoTxt(f))}.${r.sobra !== f.sobra ? ` <strong>O mês mudou depois disso: a sobra agora seria ${brl(r.sobra)}. Reabra e feche de novo para corrigir.</strong>` : ''}</span></div><button class="btn secondary" data-reabrir="${cur}">Reabrir mês</button></div>`
      : cur < hojeMes() ? (temMovimento(cur) ? blocoFechar(cur) : '')
        : cur === hojeMes() ? `<p class="hint fech-nota">Mês em andamento. Você pode fechar a partir de 01/${addMonths(cur, 1).slice(5)}.</p>` : '';
    $('#fechResumo').innerHTML = tile('Entrou', brl(r.c.receitas), r.c.saldoAnterior ? `${r.c.saldoAnterior > 0 ? '+' : '−'} ${brl(Math.abs(r.c.saldoAnterior))} do mês anterior` : '', 'pos') +
      tile('Saiu', brl(r.gastos), 'fixos, faturas e à vista') +
      tile('Sobra', brl(r.sobra), r.guardado ? `depois de guardar ${brl(r.guardado)}` : '', r.sobra < 0 ? 'aviso' : '');
    $('#visao').innerHTML = { plano: visaoPlano, meses: visaoMeses, calendario: visaoCalendario, ano: visaoAno }[visao](r);
    if ($('#dlgFechar').open) renderFechar();
  }

  function visaoPlano({ c, guardado, plano }) {
    const contas = contasDoMes(cur, true), feito = q => sum(contas.filter(i => i.pago && q(i)));
    const linha = (nome, prev, real, tipo) => {
      const d = r2(real - prev), ruim = tipo === 'gasto' && d > 0;
      const txt = Math.abs(d) < .01 ? 'como previsto' : tipo === 'gasto' ? `${brl(Math.abs(d))} ${d > 0 ? 'acima' : 'abaixo'}` : d > 0 ? `${brl(d)} a mais` : `falta ${brl(-d)}`;
      return `<div class="pr"><div class="row"><b>${esc(nome)}</b><span class="${ruim ? 'neg' : ''}">${txt}</span></div>
        <div class="bar${ruim ? ' over' : ''}"><span style="width:${prev > 0 ? Math.min(100, real / prev * 100) : real > 0 ? 100 : 0}%"></span></div>
        <small>${brl(real)} de ${brl(prev)} previstos</small></div>`;
    };
    return `<p class="hint">Contas e salário só contam como realizados depois de marcados como pagos ou recebidos.</p><div class="pr-grade">` +
      linha('Receitas', c.recFixa, feito(i => i.receita) + c.recAvulsa) +
      linha('Contas fixas', c.fixos, feito(i => i.tipo === 'fixo' && !i.receita)) +
      linha('Faturas de cartão', c.cartao, feito(i => i.tipo === 'fatura')) +
      linha('Gastos à vista', Math.max(0, r2(c.receitas + c.saldoAnterior - c.fixos - c.cartao - plano)), c.variaveis, 'gasto') +
      linha('Guardar', r2(plano), guardado) +
      state.metasGasto.map(m => linha(`Meta: ${m.nome}`, m.valor, situacaoMeta(m, cur).total, 'gasto')).join('') + '</div>';
  }

  function visaoMeses() {
    const ant = addMonths(cur, -1), a = gastosPorCategoria(ant), b = gastosPorCategoria(cur);
    const linhas = [...new Set([...Object.keys(a), ...Object.keys(b)])].map(k => ({ k, a: a[k] || 0, b: b[k] || 0, d: r2((b[k] || 0) - (a[k] || 0)) })).sort((x, y) => Math.abs(y.d) - Math.abs(x.d));
    if (!linhas.length) return emptyState('i-cart', 'Nada para comparar ainda', 'Lance gastos em dois meses seguidos para ver o que subiu e o que caiu.');
    const tot = sum(linhas, l => l.d);
    return `<p class="hint">${monthName(cur, true)} comparado com ${monthName(ant, true)}, com fixos, faturas e gastos à vista.${cur === hojeMes() ? ' O mês atual ainda não acabou.' : ''}</p>
      <div class="lista">${linhas.map(l => linhaItem({ cat: l.k, titulo: l.k, sub: `${brl(l.a)} → ${brl(l.b)}`, valor: l.d ? `${l.d > 0 ? '+ ' : '− '}${brl(Math.abs(l.d))}` : 'igual', clsValor: l.d > 0 ? 'neg' : l.d < 0 ? 'pos' : '' })).join('')}</div>
      <div class="total-linha"><span>${tot > 0 ? 'Gastou a mais' : 'Gastou a menos'}</span><b class="${tot > 0 ? 'neg' : 'pos'}">${brl(Math.abs(tot))}</b></div>`;
  }

  function visaoCalendario() {
    const gastos = {}, contas = {};
    const poe = (o, dia, i) => (o[dia] ||= []).push(i);
    lancMes(cur).filter(l => l.tipo === 'despesa').forEach(l => poe(gastos, l.data, { cat: l.categoria, titulo: l.descricao, sub: 'À vista', v: l.valor }));
    state.compras.filter(c => c.data.slice(0, 7) === cur && c.valor_total > 0).forEach(c => poe(gastos, c.data, { cat: c.categoria, titulo: c.descricao, sub: esc(cartaoPorId(c.cartao_id)?.nome || 'Cartão') + (c.parcelas > 1 ? ` · ${c.parcelas}x` : ''), v: c.valor_total }));
    contasDoMes(cur).forEach(i => poe(contas, i.venc, i));
    const tot = d => sum(gastos[d] || [], g => g.v), dias = Array.from({ length: daysIn(cur) }, (_, i) => dataNoMes(cur, i + 1)), max = Math.max(1, ...dias.map(tot)), hoje = todayISO();
    if (!diaSel || diaSel.slice(0, 7) !== cur) diaSel = cur === hojeMes() ? hoje : dias.find(d => gastos[d]) || dias[0];
    const [y, m] = cur.split('-').map(Number), vazios = new Date(y, m - 1, 1).getDay();
    const doDia = gastos[diaSel] || [], vence = contas[diaSel] || [];
    return `<p class="hint">Quanto você gastou em cada dia, à vista e no cartão. O ponto marca conta vencendo (vermelho: não paga).</p>
      <div class="cal"><div class="cal-sem" aria-hidden="true">${['D', 'S', 'T', 'Q', 'Q', 'S', 'S'].map(d => `<span>${d}</span>`).join('')}</div>
      <div class="cal-dias">${dias.map((d, i) => { const t = tot(d), cs = contas[d] || [];
        return `<button data-dia="${d}" class="${d === diaSel ? 'on' : ''}${d === hoje ? ' hoje' : ''}" style="${i ? '' : `grid-column-start:${vazios + 1};`}--f:${t ? Math.round(8 + t / max * 32) : 0}%" aria-pressed="${d === diaSel}" aria-label="${rotuloDia(d)}: ${t ? brl(t) + ' gastos' : 'sem gastos'}${cs.length ? `, ${cs.length} ${cs.length > 1 ? 'contas vencem' : 'conta vence'}` : ''}"><span>${i + 1}</span>${t ? `<b>${Math.round(t).toLocaleString('pt-BR')}</b>` : ''}${cs.length ? `<i class="${cs.some(x => !x.pago) ? 'dev' : ''}"></i>` : ''}</button>`; }).join('')}</div></div>
      <div class="grupo-h cal-h"><span>${rotuloDia(diaSel)}</span><button class="btn secondary sm" data-open="lanc" data-data="${diaSel}">Lançar neste dia</button></div>
      <div class="lista">${vence.map(i => linhaItem({ cat: 'Contas', titulo: i.nome, sub: i.pago ? 'Conta paga' : 'Conta a pagar', valor: brl(i.valor) })).join('')}${doDia.map(g => linhaItem({ cat: g.cat, titulo: g.titulo, sub: g.sub, valor: brl(g.v) })).join('') || (vence.length ? '' : '<p class="hint">Nenhum gasto neste dia.</p>')}</div>`;
  }

  function visaoAno() {
    const ano = cur.slice(0, 4), ms = Array.from({ length: 12 }, (_, i) => `${ano}-${String(i + 1).padStart(2, '0')}`).filter(m => m <= hojeMes() && temMovimento(m)).map(m => ({ m, r: resultadoMes(m) }));
    if (!ms.length) return emptyState('i-wallet', `Nada lançado em ${ano}`, 'Os meses aparecem aqui conforme você usa o app.');
    const ent = sum(ms, x => x.r.c.receitas), sai = sum(ms, x => x.r.gastos), max = Math.max(1, ...ms.flatMap(x => [x.r.c.receitas, x.r.gastos]));
    return `<div class="resumo-faixa ano">${tile(`Entrou em ${ano}`, brl(ent), '', 'pos')}${tile('Saiu', brl(sai), ent ? `${pct(sai / ent)} da renda` : '')}${tile('Resultado', brl(ent - sai), '', ent < sai ? 'aviso' : 'pos')}${tile('Guardado em objetivos', brl(sum(state.aportes.filter(a => a.mes.startsWith(ano)))))}</div>
      <div class="ano-lista">${ms.map(({ m, r }) => { const res = r2(r.c.receitas - r.gastos);
        return `<button data-ver-mes="${m}" class="${m === cur ? 'on' : ''}"><span class="an-m"><b>${monthName(m, true)}</b><small>${r.f ? 'fechado' : m === hojeMes() ? 'em andamento' : 'não fechado'}</small></span>
          <span class="an-b"><i class="ent" style="width:${r.c.receitas / max * 100}%"></i><i class="sai" style="width:${r.gastos / max * 100}%"></i><small>${brl(r.c.receitas)} entrou · ${brl(r.gastos)} saiu</small></span>
          <b class="${res < 0 ? 'neg' : 'pos'}">${brl(res)}</b></button>`; }).join('')}</div>`;
  }

  /** Janela de fechamento: pendências, gastos sem categoria, resultado e destino da sobra. */
  function renderFechar() {
    const r = resultadoMes(cur), pend = contasDoMes(cur, true).filter(i => !i.pago), objs = state.objetivos.filter(o => !planoObjetivo(o).concluido);
    const soltos = lancMes(cur).filter(l => l.tipo === 'despesa' && l.categoria === 'Outros').map(l => ({ a: 'lanc', id: l.id, d: l.data, t: l.descricao, v: l.valor, c: l.categoria }))
      .concat(itensFatura(cur).filter(i => i.categoria === 'Outros').map(i => ({ a: 'compra', id: i.compra.id, d: i.compra.data, t: i.compra.descricao, v: i.valor, c: i.categoria })));
    const ops = [['proximo', r.sobra < 0 ? 'Descontar do mês seguinte' : 'Levar para o mês seguinte', `${monthName(addMonths(cur, 1))} começa com ${brl(r.sobra)}.`],
      ...(r.sobra > 0 ? objs.map(o => ['obj:' + o.id, `Guardar em “${o.nome}”`, `Já tem ${brl(guardado(o))} de ${brl(o.valor_alvo)}.`]) : []),
      ['nada', 'Só registrar', 'Não muda nenhum outro mês.']];
    if (!ops.some(o => o[0] === destino)) destino = 'proximo';
    $('#fecharTitulo').textContent = `Fechar ${monthName(cur)}`;
    const passo = (n, ok, titulo, corpo) => `<section class="fch"><h4><span class="pl-ic${ok ? ' ok' : ''}" aria-hidden="true">${ok ? icon('i-check') : n}</span>${titulo}</h4>${corpo}</section>`;
    $('#fecharCorpo').innerHTML =
      passo(1, !pend.length, pend.length ? `${pend.length} ${pend.length > 1 ? 'contas sem marcar' : 'conta sem marcar'}` : 'Contas e receitas conferidas', pend.length
        ? `<p class="hint">O que ficar sem marcar continua entrando no resultado do mês.</p><div class="contas-lista">${pend.map(linhaConta).join('')}</div><button class="btn secondary sm" id="marcarTodas">Marcar todas como pagas ou recebidas</button>` : '') +
      passo(2, !soltos.length, soltos.length ? `${soltos.length} ${soltos.length > 1 ? 'gastos' : 'gasto'} em “Outros”` : 'Gastos com categoria', soltos.length
        ? `<p class="hint">Opcional. Escolher a categoria melhora as comparações.</p><div class="lista compacta fch-rola">${soltos.map(s => linhaItem({ cat: s.c, titulo: s.t, sub: ddmm(s.d), selCat: `<select class="inline" data-cat-${s.a}="${s.id}" aria-label="Categoria de ${esc(s.t)}">${catOptions(s.c)}</select>`, valor: brl(s.v) })).join('')}</div>` : '') +
      passo(3, false, 'Resultado do mês', `<div class="calc">${[r.c.saldoAnterior && ['Saldo do mês anterior', r.c.saldoAnterior], ['Receitas', r.c.receitas], ['Contas fixas', -r.c.fixos], ['Faturas de cartão', -r.c.cartao], ['Gastos à vista', -r.c.variaveis], r.guardado && ['Guardado em objetivos', -r.guardado]].filter(Boolean)
        .map(([t, v]) => `<div class="c-row"><span class="sig ${v < 0 ? 'menos' : 'mais'}" aria-hidden="true">${v < 0 ? '−' : '+'}</span><span>${t}</span><b>${brl(Math.abs(v))}</b></div>`).join('')}<div class="c-total"><span>${r.sobra < 0 ? 'Faltou' : 'Sobrou'}</span><b class="${r.sobra < 0 ? 'neg' : 'pos'}">${brl(Math.abs(r.sobra))}</b></div></div>`) +
      passo(4, false, r.sobra < 0 ? 'O que fazer com a falta' : 'Para onde vai a sobra', `<div class="destinos">${ops.map(([v, t, s]) => `<label><input type="radio" name="destino" value="${esc(v)}"${v === destino ? ' checked' : ''}><span><b>${esc(t)}</b><small>${esc(s)}</small></span></label>`).join('')}</div>`);
  }
  $('#fecharCorpo').addEventListener('change', e => { if (e.target.name === 'destino') destino = e.target.value; });
  $('#fecharOk').onclick = async e => {
    const mk = cur, objetivo_id = destino.startsWith('obj:') ? destino.slice(4) : null;
    if (!await api('fecharMes', { mes: mk, sobra: resultadoMes(mk).sobra, destino: objetivo_id ? 'objetivo' : destino, objetivo_id }, e.currentTarget)) return;
    $('#dlgFechar').close(); toast(`${monthName(mk)} fechado.`);
  };

  // ---------- objetivo: formulário, previsão e pesquisa de preço ----------
  const fo = $('#formObjetivo');
  let modoObj = 'aporte', precoEscolhido = null, ultimaPesquisa = null;
  function setTipoObj(t) {
    fo.tipo.value = t;
    $$('#segTipoObj button').forEach(b => b.classList.toggle('on', b.dataset.t === t));
    $('#oPesquisa').hidden = t !== 'compra';
    $('#oNomeLbl').textContent = t === 'compra' ? 'O que você quer comprar?' : 'Para quê?';
    fo.nome.placeholder = t === 'compra' ? 'Ex.: iPhone 16 Pro 256GB' : 'Ex.: Reserva de emergência, viagem para o Chile';
    $('#oAlvoLbl').textContent = t === 'compra' ? 'Preço que quer juntar' : 'Quanto quer juntar';
    previsaoObj();
  }
  function setModoObj(m) {
    modoObj = m;
    $$('#segModoObj button').forEach(b => b.classList.toggle('on', b.dataset.m === m));
    $('#oAporteField').hidden = m !== 'aporte';
    $('#oPrazoField').hidden = m !== 'prazo';
    previsaoObj();
  }
  $$('#segTipoObj button').forEach(b => b.onclick = () => setTipoObj(b.dataset.t));
  $$('#segModoObj button').forEach(b => b.onclick = () => setModoObj(b.dataset.m));
  function previsaoObj() {
    const alvo = parseValor(fo.valor_alvo.value), ini = parseValor(fo.valor_inicial.value) || 0, inicio = fo.inicio.value || hojeMes();
    const falta = alvo - Math.max(0, ini), renda = calcMes(hojeMes()).receitas, el = $('#oPrevisao');
    if (!(alvo > 0)) { el.innerHTML = ''; return; }
    if (falta <= 0) { el.innerHTML = `<div class="prev ok">${icon('i-check')}<span>Você já tem o valor todo guardado.</span></div>`; return; }
    if (modoObj === 'aporte') {
      const ap = parseValor(fo.aporte_mensal.value);
      if (!(ap > 0)) { el.innerHTML = `<div class="prev">${icon('i-info')}<span>Informe quanto consegue guardar por mês para ver quando chega lá.</span></div>`; return; }
      const meses = Math.ceil(falta / ap), chegada = addMonths(inicio, meses - 1);
      el.innerHTML = `<div class="prev ok">${icon('i-target')}<span>Guardando <b>${brl(ap)}</b> por mês, você chega lá em <b>${monthName(chegada)}</b> (${meses} ${meses === 1 ? 'mês' : 'meses'}).${renda ? ` Isso é ${pct(ap / renda)} da sua renda.` : ''}</span></div>`;
    } else {
      const prazo = fo.prazo.value;
      if (!prazo) { el.innerHTML = `<div class="prev">${icon('i-info')}<span>Escolha até quando quer chegar lá para ver quanto guardar por mês.</span></div>`; return; }
      if (prazo < inicio) { el.innerHTML = `<div class="prev aviso">${icon('i-alert')}<span>O mês de chegada precisa ser depois do início.</span></div>`; return; }
      const meses = monthDiff(inicio, prazo) + 1, mensal = Math.ceil(falta / meses * 100) / 100;
      el.innerHTML = `<div class="prev ${renda && mensal / renda > .3 ? 'aviso' : 'ok'}">${icon('i-target')}<span>Para chegar em <b>${monthName(prazo)}</b>, guarde <b>${brl(mensal)}</b> por mês (${meses} ${meses === 1 ? 'mês' : 'meses'}).${renda ? ` Isso é ${pct(mensal / renda)} da sua renda.` : ''}</span></div>`;
    }
  }
  ['input', 'change'].forEach(ev => fo.addEventListener(ev, e => { if (e.target.id !== 'oBusca') previsaoObj(); }));
  fo.nome.addEventListener('input', () => { if (fo.tipo.value === 'compra' && !$('#oBusca').dataset.editado) $('#oBusca').value = fo.nome.value; });
  $('#oBusca').addEventListener('input', e => { e.target.dataset.editado = e.target.value ? '1' : ''; });
  $('#oBusca').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); pesquisarPreco(); } });
  $('#oBuscar').onclick = () => pesquisarPreco();

  async function pesquisarPreco(consulta) {
    const q = (consulta ?? $('#oBusca').value).trim(), el = $('#oPreco'), b = $('#oBuscar');
    if (q.length < 3) { el.innerHTML = `<div class="prev aviso">${icon('i-alert')}<span>Descreva o item, por exemplo “iPhone 16 Pro 256GB”.</span></div>`; return null; }
    b.setAttribute('aria-busy', 'true');
    el.innerHTML = `<div class="preco-card carregando"><div class="skel" style="height:18px;width:55%"></div><div class="skel" style="height:34px;width:40%;margin-top:10px"></div><div class="skel" style="height:14px;width:80%;margin-top:10px"></div></div>`;
    try {
      const r = await http('/api/preco?q=' + encodeURIComponent(q));
      ultimaPesquisa = r;
      if (!r.encontrado) {
        el.innerHTML = `<div class="prev aviso">${icon('i-alert')}<span>Não encontrei ofertas para “${esc(q)}”. Tente descrever de outro jeito ou informe o valor manualmente.</span></div>`;
        return r;
      }
      const ref = { media: r.media, mediana: r.mediana, min: r.min, max: r.max, amostras: r.amostras, fonte: r.fonte, consulta: r.consulta, consultado_em: r.consultado_em };
      el.innerHTML = `<div class="preco-card">
        <div class="pc-top"><span>Preço típico ${r.condicao === 'usado' ? '(usado)' : '(novo)'}</span><small>${r.amostras} ${r.amostras === 1 ? 'oferta' : 'ofertas'} no ${esc(r.fonte)} · hoje</small></div>
        <div class="pc-v">${brl(r.mediana)}</div>
        <div class="pc-faixa">${r.min !== r.max ? `de ${brl(r.min)} a ${brl(r.max)} · média ${brl(r.media)}` : 'uma oferta encontrada'}${r.condicao === 'novo' && r.usado ? ` · usados a partir de ${brl(r.usado.min)}` : ''}</div>
        <div class="pc-acoes">
          <button type="button" class="btn primary sm" data-usar-preco="${r.mediana}">Usar ${brl(r.mediana)}</button>
          ${r.min !== r.mediana ? `<button type="button" class="btn secondary sm" data-usar-preco="${r.min}">Usar o menor, ${brl(r.min)}</button>` : ''}
        </div>
        <details><summary>Ver ofertas encontradas</summary><ul>${r.exemplos.map(x => `<li><span>${x.url ? `<a href="${esc(x.url)}" target="_blank" rel="noopener noreferrer">${esc(x.nome)}</a>` : esc(x.nome)}${x.usado ? ' <small>(usado)</small>' : ''}</span><b>${brl(x.preco)}</b></li>`).join('')}</ul></details>
        <p class="hint">Preços mudam todo dia; use como referência.</p>
      </div>`;
      el.dataset.ref = JSON.stringify(ref);
      return r;
    } catch (e) {
      el.innerHTML = `<div class="prev aviso">${icon('i-alert')}<span>${esc(e.message)}</span></div>`;
      return null;
    } finally { b.removeAttribute('aria-busy'); }
  }

  function abrirObjetivo(o) {
    fo.reset(); precoEscolhido = o?.preco_ref || null; ultimaPesquisa = null;
    $('#oPreco').innerHTML = ''; $('#oPreco').dataset.ref = ''; $('#oBusca').dataset.editado = '';
    fo.id.value = o?.id || '';
    $('#objTitulo').textContent = o ? 'Editar objetivo' : 'Novo objetivo';
    fo.inicio.value = o?.inicio || hojeMes();
    if (o) {
      fo.nome.value = o.nome;
      fo.valor_alvo.value = String(o.valor_alvo).replace('.', ',');
      fo.valor_inicial.value = o.valor_inicial ? String(o.valor_inicial).replace('.', ',') : '';
      fo.aporte_mensal.value = o.aporte_mensal ? String(o.aporte_mensal).replace('.', ',') : '';
      fo.prazo.value = o.prazo || '';
      $('#oBusca').value = o.preco_ref?.consulta || o.nome;
      if (o.preco_ref?.mediana) $('#oPreco').innerHTML = `<div class="prev">${icon('i-search')}<span>Última pesquisa: ${brl(o.preco_ref.mediana)} em ${dataBR((o.preco_ref.consultado_em || '').slice(0, 10))}. Pesquise de novo para atualizar.</span></div>`;
    }
    setTipoObj(o?.tipo || 'reserva');
    setModoObj(o?.prazo ? 'prazo' : 'aporte');
    $('#dlgObjetivo').showModal(); fo.nome.focus();
  }

  // ---------- meta de gasto: formulário com sugestões ----------
  const fm2 = $('#formMetaGasto');
  const PRESETS = [
    { nome: 'Combustível', palavras: 'posto, shell, ipiranga, petrobras, br mania, ale combustiveis, combustivel, gasolina, etanol' },
    { nome: 'Delivery', palavras: 'ifood, rappi, ze delivery, aiqfome, 99food' },
    { nome: 'Uber e 99', palavras: 'uber, 99 tecnologia, 99app, 99 pop, cabify, indrive' },
    { nome: 'Mercado', categoria: 'Mercado' },
    { nome: 'Restaurantes e lanches', categoria: 'Alimentação' },
    { nome: 'Farmácia', palavras: 'drogaria, farmacia, drogasil, raia, pague menos, panvel, sao joao' },
    { nome: 'Streaming', palavras: 'netflix, spotify, prime video, disney, hbo, max.com, globoplay, youtube, deezer' },
    { nome: 'Lazer', categoria: 'Lazer' },
  ];
  $('#metaPresets').innerHTML = PRESETS.map((p, i) => `<button type="button" class="preset" data-preset="${i}">${esc(p.nome)}</button>`).join('');
  function previsaoMeta() {
    const m = { nome: fm2.nome.value, valor: parseValor(fm2.valor.value) || 0, categoria: fm2.categoria.value || null, palavras: fm2.palavras.value };
    const el = $('#mPrevisao');
    if (!m.categoria && !palavrasDe(m).length) { el.innerHTML = `<div class="prev">${icon('i-info')}<span>Escolha uma categoria ou informe palavras que aparecem no extrato.</span></div>`; return; }
    const mk = hojeMes(), itens = gastosDaMeta(m, mk), tot = sum(itens), med = media(x => sum(gastosDaMeta(m, x)), mk);
    el.innerHTML = `<div class="prev ${m.valor && tot > m.valor ? 'aviso' : 'ok'}">${icon('i-gauge')}<span>Em ${monthName(mk, true)}: <b>${brl(tot)}</b> em ${itens.length} ${itens.length === 1 ? 'gasto' : 'gastos'}${med ? ` · média dos 3 meses anteriores: <b>${brl(med)}</b>` : ''}.${itens.length ? ` Ex.: ${itens.slice(0, 3).map(i => esc(i.descricao)).join(', ')}.` : ''}</span></div>`;
  }
  ['input', 'change'].forEach(ev => fm2.addEventListener(ev, previsaoMeta));
  function abrirMeta(m) {
    fm2.reset(); fillSelects();
    fm2.id.value = m?.id || '';
    $('#metaTitulo').textContent = m ? 'Editar meta de gasto' : 'Nova meta de gasto';
    $('#metaPresets').hidden = !!m;
    if (m) { fm2.nome.value = m.nome; fm2.valor.value = String(m.valor).replace('.', ','); fm2.categoria.value = m.categoria || ''; fm2.palavras.value = m.palavras || ''; }
    previsaoMeta();
    $('#dlgMeta').showModal(); fm2.nome.focus();
  }

  // ---------- importação ----------
  const imp = { trans: [], itens: [], csv: null, destino: 'conta', inverter: false };
  function abrirImportacao(destino) {
    imp.trans = []; imp.itens = []; imp.csv = null; imp.inverter = false;
    $('#impDestino').innerHTML = `<option value="conta">Conta corrente (lançamentos à vista)</option>` + state.cartoes.map(c => `<option value="cartao:${c.id}">Fatura do cartão ${esc(c.nome)}</option>`).join('');
    $('#impDestino').value = destino === 'cartao' && cartaoSel ? 'cartao:' + cartaoSel : 'conta';
    $('#impFatura').value = cur;
    $('#impFile').value = '';
    $('#impDrop').classList.remove('ok');
    $('#impDropTxt').textContent = 'Clique para escolher o arquivo ou arraste aqui';
    $('#impDropSub').textContent = '.ofx, .csv ou .txt · no app do banco, procure “Exportar extrato”';
    $('#impMapa').innerHTML = ''; $('#impPreview').innerHTML = '';
    $('#impOk').disabled = true; $('#impOk').textContent = 'Importar';
    atualizarDestino();
    $('#dlgImp').showModal();
  }
  function atualizarDestino() {
    imp.destino = $('#impDestino').value;
    $('#impFatField').hidden = !imp.destino.startsWith('cartao:');
    if (imp.trans.length) montarItens();
  }
  $('#impDestino').onchange = atualizarDestino;
  $('#impFatura').onchange = () => { if (imp.trans.length) montarItens(); };
  $('#impFile').onchange = e => e.target.files[0] && lerArquivo(e.target.files[0]);
  const drop = $('#impDrop');
  ['dragenter', 'dragover'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('hover'); }));
  ['dragleave', 'drop'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove('hover'); }));
  drop.addEventListener('drop', e => e.dataTransfer.files[0] && lerArquivo(e.dataTransfer.files[0]));

  async function lerArquivo(file) {
    try {
      const txt = await I.lerTexto(file);
      imp.csv = null;
      if (/<OFX>|<STMTTRN>/i.test(txt)) imp.trans = I.parseOFX(txt);
      else {
        const rows = I.linhasCSV(txt);
        if (rows.length < 2) throw new Error('Não encontrei linhas no arquivo.');
        imp.csv = I.sugerirMapa(rows);
        renderMapa();
        imp.trans = I.aplicarMapa(imp.csv.corpo, imp.csv.mapa, Number(cur.slice(0, 4)));
      }
      drop.classList.add('ok');
      $('#impDropTxt').textContent = file.name;
      $('#impDropSub').textContent = `${imp.trans.length} movimentações encontradas · clique para trocar o arquivo`;
      if (!imp.trans.length) { $('#impPreview').innerHTML = `<div class="alert a-warning" style="margin-top:14px"><span class="ic">${icon('i-alert')}</span><div><b>Nenhuma movimentação reconhecida</b><div>${imp.csv ? 'Confira abaixo quais colunas têm a data, a descrição e o valor.' : 'O arquivo OFX não tem transações.'}</div></div></div>`; $('#impOk').disabled = true; return; }
      montarItens();
    } catch (e) { toast('Não consegui ler o arquivo: ' + e.message, true); }
  }

  function renderMapa() {
    const { header, mapa } = imp.csv;
    const opt = (k, opcional) => `<select data-mapa="${k}">${opcional ? '<option value="-1">—</option>' : ''}${header.map((h, i) => `<option value="${i}"${mapa[k] === i ? ' selected' : ''}>${esc(h || 'Coluna ' + (i + 1))}</option>`).join('')}</select>`;
    $('#impMapa').innerHTML = `<div class="mapa">
      <div class="field"><label>Coluna da data</label>${opt('data')}</div>
      <div class="field"><label>Coluna da descrição</label>${opt('desc')}</div>
      <div class="field"><label>Coluna do valor</label>${opt('valor', true)}</div>
      <div class="field"><label>ou débito</label>${opt('debito', true)}</div>
      <div class="field"><label>e crédito</label>${opt('credito', true)}</div></div>`;
    $$('[data-mapa]').forEach(s => s.onchange = () => {
      imp.csv.mapa[s.dataset.mapa] = Number(s.value);
      imp.trans = I.aplicarMapa(imp.csv.corpo, imp.csv.mapa, Number(cur.slice(0, 4)));
      $('#impDropSub').textContent = `${imp.trans.length} movimentações encontradas`;
      montarItens();
    });
  }

  function montarItens() {
    const cartao = imp.destino.startsWith('cartao:');
    const chaveDestino = cartao ? imp.destino : 'conta';
    const comH = I.comHash(imp.trans, chaveDestino);
    const existentes = new Set((cartao ? state.compras : state.lancamentos).map(x => x.hash).filter(Boolean));
    let trans = comH;
    if (cartao) {
      const neg = trans.filter(t => t.valor < 0).length;
      const auto = neg > trans.length / 2;
      trans = trans.map(t => ({ ...t, valor: (auto !== imp.inverter) ? -t.valor : t.valor }));
    }
    imp.itens = trans.map(t => {
      const it = { data: t.data, descricao: t.descricao, hash: t.hash, sel: true, aviso: null };
      if (cartao) { it.tipo = t.valor < 0 ? 'credito' : 'compra'; it.valor = t.valor; }
      else { it.tipo = t.valor < 0 ? 'despesa' : 'receita'; it.valor = Math.abs(t.valor); }
      const sug = I.categorizar(t.descricao, state.regras, state.categorias, it.tipo === 'receita' ? 'receita' : 'despesa');
      it.categoria = it.sugerida = sug.categoria; it.fonte = sug.fonte;
      const fixo = !cartao && recAtivos(t.data.slice(0, 7)).find(r => r.tipo === it.tipo && Math.abs(r.valor - it.valor) <= Math.max(1, r.valor * 0.03));
      if (I.ehPagamentoFatura(t.descricao) && (it.tipo === 'despesa' || it.tipo === 'credito')) { it.sel = false; it.aviso = 'Pagamento de fatura'; }
      else if (fixo) { it.sel = false; it.aviso = `Já conta como fixo: ${fixo.descricao}`; it.categoria = it.sugerida = fixo.categoria || it.categoria; }
      else if (it.tipo === 'credito') it.aviso = 'Estorno / crédito';
      if (existentes.has(t.hash)) { it.sel = false; it.dup = true; }
      return it;
    });
    renderPreview();
  }

  function renderPreview() {
    const cartao = imp.destino.startsWith('cartao:');
    const sel = imp.itens.filter(i => i.sel), dups = imp.itens.filter(i => i.dup).length, pag = imp.itens.filter(i => i.aviso === 'Pagamento de fatura').length;
    const desp = sum(sel.filter(i => i.tipo === 'despesa' || i.tipo === 'compra' || i.tipo === 'credito'));
    const rec = sum(sel.filter(i => i.tipo === 'receita'));
    const auto = imp.itens.filter(i => i.fonte).length;
    $('#impPreview').innerHTML = `
      <div class="imp-resumo">
        <span class="badge b-primary">${sel.length} de ${imp.itens.length} selecionados</span>
        <span class="badge b-green">${auto} categorizados automaticamente</span>
        ${dups ? `<span class="badge b-neutral">${dups} já importados antes</span>` : ''}
        ${pag ? `<span class="badge b-warning">${pag} pagamento${pag > 1 ? 's' : ''} de fatura ignorado${pag > 1 ? 's' : ''}</span>` : ''}
        ${imp.itens.some(i => i.aviso?.startsWith('Já conta como fixo')) ? `<span class="badge b-warning">${imp.itens.filter(i => i.aviso?.startsWith('Já conta como fixo')).length} já cadastrado(s) como fixo</span>` : ''}
        <span class="badge b-neutral">${cartao ? 'Total' : 'Saídas'} ${brl(desp)}${cartao ? '' : ' · entradas ' + brl(rec)}</span>
        ${cartao ? `<label class="check-line" style="margin-left:auto"><input type="checkbox" id="impInv"${imp.inverter ? ' checked' : ''}> Inverter sinais (se compras aparecerem como crédito)</label>` : ''}
      </div>
      <div class="imp-tbl"><table class="list"><thead><tr>
        <th style="width:1%"><input type="checkbox" id="impAll" aria-label="Selecionar todos"${sel.length === imp.itens.length ? ' checked' : ''}></th>
        <th>Data</th><th>Descrição</th><th>Categoria</th><th class="num">Valor</th></tr></thead><tbody>
        ${imp.itens.map((i, k) => `<tr class="${i.sel ? '' : 'off'}">
          <td><input type="checkbox" data-imp-sel="${k}"${i.sel ? ' checked' : ''} aria-label="Importar esta linha"></td>
          <td class="muted">${ddmm(i.data)}</td>
          <td class="desc">${esc(i.descricao)}${i.dup ? '<small>Já importado antes</small>' : i.aviso ? `<small>${i.aviso}</small>` : ''}</td>
          <td><select data-imp-cat="${k}" aria-label="Categoria">${catOptions(i.categoria)}</select></td>
          <td class="num ${i.tipo === 'receita' || i.tipo === 'credito' ? 'pos' : ''}">${i.tipo === 'receita' ? '+ ' : i.tipo === 'credito' ? '' : '− '}${brl(Math.abs(i.valor))}</td></tr>`).join('')}
      </tbody></table></div>
      <p class="hint" style="margin-top:10px">${cartao ? 'Cada linha entra na fatura escolhida acima. Linhas de parcelas (ex.: “3/10”) entram como o valor daquele mês.' : 'Pagamentos de fatura e valores que já são fixos (salário, aluguel) vêm desmarcados para não contar duas vezes. Marque se for o caso.'} Ao trocar uma categoria, o app aprende para as próximas importações.</p>`;
    $('#impOk').disabled = !sel.length;
    $('#impOk').textContent = sel.length ? `Importar ${sel.length} ${sel.length > 1 ? 'itens' : 'item'}` : 'Importar';
    $('#impAll').onchange = e => { imp.itens.forEach(i => i.sel = e.target.checked); renderPreview(); };
    if (cartao) $('#impInv').onchange = e => { imp.inverter = e.target.checked; montarItens(); };
    $$('[data-imp-sel]').forEach(c => c.onchange = () => { imp.itens[c.dataset.impSel].sel = c.checked; renderPreview(); });
    $$('[data-imp-cat]').forEach(s => s.onchange = () => {
      const it = imp.itens[s.dataset.impCat]; it.categoria = s.value;
      // aplica a mesma categoria às linhas com descrição parecida
      const k = I.chave(it.descricao);
      imp.itens.forEach(o => { if (o !== it && I.chave(o.descricao) === k) o.categoria = s.value; });
      renderPreview();
    });
  }

  $('#impOk').onclick = async () => {
    const cartao = imp.destino.startsWith('cartao:');
    const sel = imp.itens.filter(i => i.sel);
    const regras = [], vistos = new Set();
    for (const i of sel) if (i.categoria !== i.sugerida) { const k = I.chave(i.descricao); if (!vistos.has(k)) { vistos.add(k); regras.push({ descricao: i.descricao, categoria: i.categoria }); } }
    const dados = cartao
      ? { destino: 'cartao', cartao_id: imp.destino.slice(7), fatura: $('#impFatura').value, regras, itens: sel.map(i => ({ data: i.data, descricao: i.descricao, valor: i.valor, categoria: i.categoria, hash: i.hash })) }
      : { destino: 'conta', regras, itens: sel.map(i => ({ data: i.data, descricao: i.descricao, valor: i.valor, tipo: i.tipo, categoria: i.categoria, hash: i.hash })) };
    if (cartao && !dados.fatura) return toast('Escolha o mês da fatura.', true);
    const r = await api('importar', dados, $('#impOk'));
    if (!r) return;
    $('#dlgImp').close();
    if (!cartao && sel.length) { const meses = sel.map(i => i.data.slice(0, 7)).sort(); cur = meses[meses.length - 1]; }
    if (cartao) { cartaoSel = dados.cartao_id; cur = dados.fatura; }
    render();
    toast(`${r.inseridos} ${r.inseridos === 1 ? 'item importado' : 'itens importados'}${r.ignorados ? ` · ${r.ignorados} já existiam` : ''}.`);
  };


  // ---------- cliques ----------
  document.addEventListener('click', async e => {
    const t = e.target.closest('button'); if (!t || !state) return;
    const d = t.dataset;
    if (d.open === 'lanc') abrirLanc(null, d.data);
    if (d.editLanc) abrirLanc(state.lancamentos.find(l => l.id === d.editLanc));
    if (d.editCompra) abrirCompra(state.compras.find(c => c.id === d.editCompra));
    if (d.repetir) { const { tipo, descricao, valor, categoria } = state.lancamentos.find(l => l.id === d.repetir); lancar({ tipo, descricao, valor, categoria, data: todayISO() }); }
    if (d.dia) { diaSel = d.dia; renderFechamento(); $(`[data-dia="${d.dia}"]`).focus(); }
    if (d.verMes) goMonth(d.verMes);
    if (d.fechar) { cur = d.fechar; destino = null; render(); $('#dlgFechar').showModal(); renderFechar(); }
    if (d.reabrir) { if (await api('reabrirMes', { mes: d.reabrir }, t)) toast(`${monthName(d.reabrir)} reaberto.`); }
    if (t.id === 'marcarTodas') await api('marcarPagas', { mes: cur, itens: contasDoMes(cur, true).filter(i => !i.pago).map(({ tipo, id, valor }) => ({ tipo, id, valor })) }, t);
    if (d.open === 'rec') { $('#formRec').inicio.value = cur; $('#dlgRec').showModal(); $('#formRec').descricao.focus(); }
    if (d.open === 'objetivo') abrirObjetivo(null);
    if (d.passo) abrirPasso(d.passo);
    if (t.hasAttribute('data-ocultar-passos')) { if (await api('setOnboarding', { checklist_oculto: true })) toast('Primeiros passos ocultos. Você pode mostrar de novo em Ajustes.'); }
    if (t.id === 'verTour') abrirTour();
    if (t.id === 'mostrarPassos') { if (await api('setOnboarding', { checklist_oculto: false })) { $('header.app nav [data-tab="resumo"]').click(); toast('Primeiros passos de volta no Resumo.'); } }
    if (d.open === 'meta') abrirMeta(null);
    if (d.open === 'cartao' || d.editCartao) {
      const f = $('#formCartao'), c = d.editCartao ? cartaoPorId(d.editCartao) : null;
      f.reset(); f.id.value = c?.id || '';
      $('#cartaoTitulo').textContent = c ? 'Editar cartão' : 'Novo cartão';
      if (c) { f.nome.value = c.nome; f.limite.value = c.limite ? String(c.limite).replace('.', ',') : ''; f.dia_fechamento.value = c.dia_fechamento; f.dia_vencimento.value = c.dia_vencimento; }
      $('#dlgCartao').showModal(); f.nome.focus();
    }
    if (d.open === 'compra') abrirCompra(null);
    if (d.open === 'importar') abrirImportacao(d.destino);
    if (t.hasAttribute('data-close')) t.closest('dialog').close();
    if (d.cartao) { cartaoSel = d.cartao; renderCartoes(); }
    if (d.irMes) goMonth(d.irMes);

    // objetivos
    if (d.usarPreco) {
      fo.valor_alvo.value = Number(d.usarPreco).toFixed(2).replace('.', ',');
      try { precoEscolhido = JSON.parse($('#oPreco').dataset.ref || 'null'); } catch { precoEscolhido = null; }
      if (!fo.nome.value.trim()) fo.nome.value = $('#oBusca').value;
      previsaoObj(); toast(`Meta definida em ${brl(Number(d.usarPreco))}.`);
    }
    if (d.preset) {
      const p = PRESETS[d.preset];
      fm2.nome.value = p.nome; fm2.categoria.value = p.categoria || ''; fm2.palavras.value = p.palavras || '';
      previsaoMeta();
      if (!fm2.valor.value) { const med = media(x => sum(gastosDaMeta({ ...p, valor: 0 }, x)), hojeMes()); if (med) fm2.valor.value = String(Math.ceil(med / 50) * 50).replace('.', ','); }
      fm2.valor.focus();
    }
    if (d.editObj) abrirObjetivo(state.objetivos.find(o => o.id === d.editObj));
    if (d.delObj) {
      const o = state.objetivos.find(x => x.id === d.delObj);
      if (await confirmar(`Excluir “${o.nome}”?`, 'O objetivo e os aportes registrados nele serão apagados. O dinheiro que você guardou continua onde está.')) { if (await api('delObjetivo', { id: o.id })) toast('Objetivo excluído.'); }
    }
    if (d.aporte) {
      const o = state.objetivos.find(x => x.id === d.aporte), ja = aporteNoMes(o, cur);
      if (await api('toggleAporte', { objetivo_id: o.id, mes: cur, valor: Number(d.valor) }, t)) toast(ja ? 'Aporte desmarcado.' : `Aporte de ${brl(Number(d.valor))} registrado em “${o.nome}”.`);
    }
    if (d.concluir) {
      const o = state.objetivos.find(x => x.id === d.concluir);
      if (await api('concluirObjetivo', { id: o.id }, t)) toast(o.concluido_em ? 'Objetivo reaberto.' : `“${o.nome}” concluído.`);
    }
    if (d.atualizarPreco) {
      const o = state.objetivos.find(x => x.id === d.atualizarPreco);
      t.setAttribute('aria-busy', 'true');
      try {
        const r = await http('/api/preco?q=' + encodeURIComponent(o.preco_ref?.consulta || o.nome));
        if (!r.encontrado) return toast('Não encontrei ofertas agora. Tente mais tarde.', true);
        const antes = o.preco_ref?.mediana;
        const ref = { media: r.media, mediana: r.mediana, min: r.min, max: r.max, amostras: r.amostras, fonte: r.fonte, consulta: r.consulta, consultado_em: r.consultado_em };
        if (await api('salvarObjetivo', { ...o, preco_ref: ref })) toast(antes && antes !== r.mediana ? `Preço atualizado: ${brl(r.mediana)} (antes ${brl(antes)}). Sua meta continua ${brl(o.valor_alvo)}; edite se quiser acompanhar o preço.` : `Preço confirmado: ${brl(r.mediana)}.`);
      } catch (err) { toast(err.message, true); }
      finally { t.removeAttribute('aria-busy'); }
    }
    // metas de gasto
    if (d.editMeta) abrirMeta(state.metasGasto.find(m => m.id === d.editMeta));
    if (d.delMeta) {
      const m = state.metasGasto.find(x => x.id === d.delMeta);
      if (await confirmar(`Excluir a meta “${m.nome}”?`, 'Os lançamentos não são afetados; só a meta deixa de existir.')) { if (await api('delMetaGasto', { id: m.id })) toast('Meta excluída.'); }
    }

    // cartões, lançamentos, fixos, categorias
    if (d.faturaPaga) {
      const ok = await api('toggleFatura', { cartao_id: d.faturaPaga, mes: cur, valor: totalFatura(cur, d.faturaPaga) }, t);
      if (ok) toast(faturaPaga(d.faturaPaga, cur) ? 'Fatura marcada como paga.' : 'Pagamento desmarcado.');
    }
    if (d.delCartao) {
      const c = cartaoPorId(d.delCartao);
      if (await confirmar(`Excluir o cartão ${c.nome}?`, 'Todas as compras e faturas desse cartão serão apagadas.')) { if (await api('delCartao', { id: c.id })) toast('Cartão excluído.'); }
    }
    if (d.delCompra) {
      const c = state.compras.find(x => x.id === d.delCompra);
      if (await confirmar('Excluir compra?', c.parcelas > 1 ? `Todas as ${c.parcelas} parcelas de “${c.descricao}” serão removidas.` : `“${c.descricao}” será removida da fatura.`)) { if (await api('delCompra', { id: c.id })) toast('Compra excluída.'); }
    }
    if (d.delLanc) {
      if (await confirmar('Excluir lançamento?', 'Ele será removido deste mês.')) { if (await api('delLancamento', { id: d.delLanc })) toast('Lançamento excluído.'); }
    }
    if (d.delRec) {
      const r = state.recorrentes.find(r => r.id === d.delRec);
      if (await confirmar(`Excluir “${r.descricao}”?`, 'Ele some de todos os meses, inclusive os passados. Para parar só daqui para frente, use o botão Encerrar.')) { if (await api('delRecorrente', { id: r.id })) toast('Recorrente excluído.'); }
    }
    if (d.endRec) {
      const r = state.recorrentes.find(r => r.id === d.endRec), fim = addMonths(cur, -1);
      if (fim < r.inicio) return toast('Esse item começa no mês selecionado. Use Excluir.', true);
      if (await confirmar(`Encerrar “${r.descricao}”?`, `O último mês será ${monthName(fim)}. Os meses anteriores continuam como estão.`, 'Encerrar')) { if (await api('encerrarRecorrente', { id: r.id, fim })) toast('Recorrente encerrado.'); }
    }
    if (d.pago) {
      const r = state.recorrentes.find(x => x.id === d.pago), era = !!(state.pagos[cur] || {})[d.pago];
      t.classList.toggle('feito', !era); t.setAttribute('aria-pressed', String(!era));
      if (await api('togglePago', { mes: cur, id: d.pago })) toast(era ? `“${r.descricao}” voltou para a pagar.` : `“${r.descricao}” marcado como ${r.tipo === 'receita' ? 'recebido' : 'pago'}.`);
    }
    if (d.contaTipo) {
      const marcar = t.getAttribute('aria-pressed') !== 'true';
      t.setAttribute('aria-pressed', String(marcar)); t.closest('.conta')?.classList.toggle('paga', marcar);
      const nome = t.closest('.conta')?.querySelector('b')?.textContent || 'Conta';
      const ok = d.contaTipo === 'fatura'
        ? await api('toggleFatura', { cartao_id: d.contaId, mes: cur, valor: totalFatura(cur, d.contaId) })
        : await api('togglePago', { mes: cur, id: d.contaId });
      if (ok) toast(marcar ? `“${nome}” conferida.` : `“${nome}” voltou para pendente.`);
    }
    if (d.delCat) {
      if (await confirmar(`Remover a categoria “${d.delCat}”?`, 'Lançamentos que já usam essa categoria continuam com ela.', 'Remover')) await api('delCategoria', { nome: d.delCat });
    }
    if (d.delRegra) { if (await api('delRegra', { termo: d.delRegra })) toast('Regra removida.'); }
  });

  document.addEventListener('change', async e => {
    const s = e.target;
    if (s.dataset.catLanc) { if (await api('catLancamento', { id: s.dataset.catLanc, categoria: s.value, aprender: true })) toast(`Categoria atualizada. Lançamentos parecidos vão para ${s.value} nas próximas importações.`); }
    if (s.dataset.catCompra) { if (await api('catCompra', { id: s.dataset.catCompra, categoria: s.value, aprender: true })) toast(`Categoria atualizada para ${s.value}.`); }
  });

  // ---------- formulários ----------
  function validarValor(input, permitirNegativo) {
    const v = parseValor(input.value), ok = permitirNegativo ? isFinite(v) && v !== 0 : v > 0;
    input.classList.toggle('invalid', !ok);
    if (!ok) { input.focus(); toast('Informe um valor maior que zero, ex.: 125,90', true); }
    return ok ? v : null;
  }
  $('#formLanc').onsubmit = async e => {
    e.preventDefault(); const f = e.target; const valor = validarValor(f.valor); if (valor == null) return;
    const ok = await api('addLancamento', { id: f.id.value || null, tipo: f.tipo.value, descricao: f.descricao.value, valor, categoria: f.categoria.value, data: f.data.value }, e.submitter);
    if (!ok) return;
    cur = f.data.value.slice(0, 7); $('#dlgLanc').close(); render(); toast(f.id.value ? 'Lançamento atualizado.' : 'Lançamento adicionado.');
  };
  $('#formRec').onsubmit = async e => {
    e.preventDefault(); const f = e.target; const valor = validarValor(f.valor); if (valor == null) return;
    const ok = await api('addRecorrente', { tipo: f.tipo.value, descricao: f.descricao.value, valor, categoria: f.categoria.value, dia: f.dia.value, inicio: f.inicio.value, fim: f.fim.value || null }, e.submitter);
    if (!ok) return;
    f.descricao.value = ''; f.valor.value = ''; f.fim.value = ''; $('#dlgRec').close(); toast('Recorrente adicionado.');
  };
  $('#formCartao').onsubmit = async e => {
    e.preventDefault(); const f = e.target;
    const limite = f.limite.value.trim() ? validarValor(f.limite) : null; if (f.limite.value.trim() && limite == null) return;
    const ok = await api('salvarCartao', { id: f.id.value || null, nome: f.nome.value, limite, dia_fechamento: f.dia_fechamento.value, dia_vencimento: f.dia_vencimento.value }, e.submitter);
    if (!ok) return;
    if (!f.id.value) cartaoSel = state.cartoes[state.cartoes.length - 1]?.id;
    $('#dlgCartao').close(); render(); toast(f.id.value ? 'Cartão atualizado.' : 'Cartão cadastrado.');
  };
  fc.onsubmit = async e => {
    e.preventDefault(); const valor = validarValor(fc.valor_total, true); if (valor == null) return;
    const ok = await api('addCompra', { id: fc.id.value || null, cartao_id: fc.cartao_id.value, descricao: fc.descricao.value, valor_total: valor, parcelas: fc.parcelas.value, data: fc.data.value, primeira_fatura: fc.primeira_fatura.value, categoria: fc.categoria.value }, e.submitter);
    if (!ok) return;
    cartaoSel = fc.cartao_id.value; $('#dlgCompra').close(); render();
    if (fc.id.value) return toast('Compra atualizada.');
    toast(Number(fc.parcelas.value) > 1 ? `Compra em ${fc.parcelas.value}x adicionada a partir da fatura de ${monthName(fc.primeira_fatura.value, true)}.` : `Compra adicionada à fatura de ${monthName(fc.primeira_fatura.value, true)}.`);
  };
  fo.onsubmit = async e => {
    e.preventDefault();
    const alvo = validarValor(fo.valor_alvo); if (alvo == null) return;
    const ini = fo.valor_inicial.value.trim() ? parseValor(fo.valor_inicial.value) : 0;
    if (!isFinite(ini) || ini < 0) return toast('Valor já guardado inválido.', true);
    let aporte = null, prazo = null;
    if (modoObj === 'aporte') { aporte = validarValor(fo.aporte_mensal); if (aporte == null) return; }
    else { prazo = fo.prazo.value; if (!prazo) { fo.prazo.focus(); return toast('Escolha até quando quer chegar lá.', true); } }
    const existente = fo.id.value ? state.objetivos.find(o => o.id === fo.id.value) : null;
    const dados = { id: fo.id.value || null, tipo: fo.tipo.value, nome: fo.nome.value, valor_alvo: alvo, valor_inicial: ini, aporte_mensal: aporte, prazo, inicio: fo.inicio.value,
      preco_ref: fo.tipo.value === 'compra' ? (precoEscolhido || existente?.preco_ref || null) : null };
    if (await api('salvarObjetivo', dados, e.submitter)) { $('#dlgObjetivo').close(); toast(dados.id ? 'Objetivo atualizado.' : 'Objetivo criado.'); }
  };
  fm2.onsubmit = async e => {
    e.preventDefault();
    const valor = validarValor(fm2.valor); if (valor == null) return;
    const dados = { id: fm2.id.value || null, nome: fm2.nome.value, valor, categoria: fm2.categoria.value || null, palavras: fm2.palavras.value };
    if (await api('salvarMetaGasto', dados, e.submitter)) { $('#dlgMeta').close(); toast(dados.id ? 'Meta atualizada.' : 'Meta de gasto criada.'); }
  };
  $('#formMeta').onsubmit = async e => {
    e.preventDefault(); const f = e.target;
    const fixo = f.fixo.value.trim() ? parseValor(f.fixo.value) : null;
    if (await api('setMeta', { pct: f.pct.value, fixo: isFinite(fixo) ? fixo : null }, e.submitter)) { document.activeElement.blur(); render(); toast('Poupança mínima salva.'); }
  };
  $('#formCat').onsubmit = async e => {
    e.preventDefault(); const n = e.target.nome.value.trim();
    if (n && !state.categorias.includes(n) && await api('addCategoria', { nome: n })) toast(`Categoria “${n}” adicionada.`);
    e.target.nome.value = '';
  };

  // ---------- backup ----------
  function download(name, content, type) {
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([content], { type })); a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  $('#exportBtn').onclick = () => download(`controle-pessoal-backup-${todayISO()}.json`, JSON.stringify(state, null, 2), 'application/json');
  $('#exportCsv').onclick = () => {
    const c = calcMes(cur), lines = [['Data', 'Tipo', 'Descrição', 'Categoria', 'Valor']];
    c.recs.forEach(r => lines.push([`${cur}-${String(r.dia).padStart(2, '0')}`, r.tipo + ' fixa', r.descricao, r.categoria, r.valor]));
    c.lanc.forEach(l => lines.push([l.data, l.tipo, l.descricao, l.categoria, l.valor]));
    state.cartoes.forEach(k => itensFatura(cur, k.id).forEach(i => lines.push([i.compra.data, 'cartão ' + k.nome + (i.compra.parcelas > 1 ? ` ${i.n}/${i.compra.parcelas}` : ''), i.compra.descricao, i.categoria, i.valor])));
    const csv = lines.map(l => l.map(v => typeof v === 'number' ? String(v).replace('.', ',') : '"' + String(v).replace(/"/g, '""') + '"').join(';')).join('\r\n');
    download(`gastos-${cur}.csv`, '﻿' + csv, 'text/csv');
  };
  $('#importFile').onchange = e => {
    const file = e.target.files[0]; if (!file) return;
    file.text().then(async t => {
      e.target.value = '';
      let d; try { d = JSON.parse(t); if (!Array.isArray(d.lancamentos) || !Array.isArray(d.recorrentes)) throw 0; } catch { return toast('Esse arquivo não é um backup válido do Controle Pessoal.', true); }
      if (!(await confirmar('Importar backup?', 'Os dados atuais serão substituídos pelos do arquivo.', 'Importar'))) return;
      if (await api('restaurar', { estado: d })) toast('Backup importado.');
    });
  };
  $('#resetBtn').onclick = async () => {
    if (await confirmar('Zerar todos os seus dados?', 'Lançamentos, cartões, recorrentes, metas e regras serão apagados e não dá para desfazer. Sua conta continua ativa. Exporte um backup antes.', 'Zerar dados')) {
      if (await api('apagarTudo', {})) toast('Dados apagados.');
    }
  };

  // ---------- primeiro acesso: primeiros passos + tour guiado ----------
  const PASSOS = [
    { id: 'renda', titulo: 'Cadastre sua renda', texto: 'Salário ou outra receita que cai todo mês.', feito: () => state.recorrentes.some(r => r.tipo === 'receita'), botao: 'Cadastrar renda' },
    { id: 'fixos', titulo: 'Adicione suas contas fixas', texto: 'Aluguel, internet, assinaturas, academia.', feito: () => state.recorrentes.some(r => r.tipo === 'despesa'), botao: 'Adicionar conta fixa' },
    { id: 'extrato', titulo: 'Traga seus gastos', texto: 'Importe o extrato do banco (OFX ou CSV) ou lance um gasto.', feito: () => state.lancamentos.length > 0, botao: 'Importar extrato' },
    { id: 'cartao', titulo: 'Cadastre seu cartão de crédito', texto: 'Com fechamento e vencimento, as parcelas caem na fatura certa.', feito: () => state.cartoes.length > 0, botao: 'Adicionar cartão' },
    { id: 'objetivo', titulo: 'Defina um objetivo ou uma meta', texto: 'Juntar para algo ou limitar um gasto, como combustível.', feito: () => state.objetivos.length + state.metasGasto.length > 0, botao: 'Criar objetivo' },
  ];

  function renderPassos() {
    const el = $('#primeirosPassos'), ob = state.onboarding || {};
    const feitos = PASSOS.filter(p => p.feito()).length;
    if (ob.checklist_oculto || feitos === PASSOS.length) { el.hidden = true; el.innerHTML = ''; return; }
    el.hidden = false;
    const prox = PASSOS.find(p => !p.feito());
    el.innerHTML = `<div class="passos-topo">
        <div><span class="eyebrow">Primeiros passos</span><h2>Deixe seu painel pronto em poucos minutos</h2></div>
        <div class="passos-acoes"><span class="passos-cont">${feitos} de ${PASSOS.length}</span><button class="btn ghost sm" data-ocultar-passos>Ocultar</button></div>
      </div>
      <div class="bar passos-bar"><span style="width:${feitos / PASSOS.length * 100}%"></span></div>
      <ol class="passos-lista">${PASSOS.map(p => {
        const ok = p.feito();
        return `<li class="${ok ? 'feito' : p === prox ? 'agora' : ''}">
          <span class="pl-ic" aria-hidden="true">${ok ? icon('i-check') : PASSOS.indexOf(p) + 1}</span>
          <div class="pl-txt"><b>${p.titulo}</b><span>${p.texto}</span></div>
          ${ok ? '<span class="pl-ok">Feito</span>' : `<button class="btn ${p === prox ? 'primary' : 'secondary'} sm" data-passo="${p.id}">${p.botao}</button>`}
        </li>`;
      }).join('')}</ol>`;
  }

  function abrirPasso(id) {
    const ir = tab => $(`header.app nav [data-tab="${tab}"]`).click();
    if (id === 'renda' || id === 'fixos') {
      ir('fixos'); $('#tab-fixos [data-open="rec"]').click();
      $(`#segTipoRec [data-t="${id === 'renda' ? 'receita' : 'despesa'}"]`).click();
    }
    if (id === 'extrato') { ir('lancamentos'); $('#tab-lancamentos .page-head [data-open="importar"]').click(); }
    if (id === 'cartao') { ir('cartoes'); $('#tab-cartoes .page-head [data-open="cartao"]').click(); }
    if (id === 'objetivo') { ir('objetivos'); abrirObjetivo(null); }
  }

  // Tour: destaca uma parte da tela por vez e explica para que serve.
  const TOUR = [
    { titulo: 'Bem-vindo ao Controle Pessoal', texto: 'Em um minuto você conhece o que o app faz por você. Dá para pular e rever depois em Ajustes.' },
    { aba: 'resumo', alvo: '.kpi.main', titulo: 'Quanto você pode gastar', texto: 'O número mais importante do app: o que ainda dá para gastar no mês sem atrapalhar contas, faturas e o que você quer guardar. Embaixo, quanto isso dá por dia.' },
    { aba: 'resumo', alvo: '#formula', titulo: 'De onde vem esse valor', texto: 'Receitas menos contas fixas, faturas do cartão e o que vai para seus objetivos. Nada fica escondido.' },
    { aba: 'resumo', alvo: '.contas-card', titulo: 'Contas do mês', texto: 'Tudo o que vence no mês, com prazo. Toque no círculo quando pagar e acompanhe o que falta.' },
    { aba: 'resumo', alvo: 'header.app .mes', titulo: 'Navegue entre os meses', texto: 'Volte para ver meses passados ou avance para planejar os próximos.' },
    { aba: 'resumo', alvo: '#rapido', titulo: 'Lance em uma linha', texto: 'Escreva “mercado 85,90” e aperte Enter. O app entende o valor, a data e a categoria. Os gastos que você repete viram atalhos.' },
    { aba: 'fixos', alvo: '#tab-fixos .page-head [data-open="rec"]', titulo: 'Comece pelos fixos', texto: 'Salário, aluguel, contas e assinaturas: cadastre uma vez e eles entram sozinhos em todos os meses.' },
    { aba: 'lancamentos', alvo: '#tab-lancamentos .page-head [data-open="importar"]', titulo: 'Importe o extrato do banco', texto: 'Envie o arquivo OFX ou CSV. O app separa por categoria, ignora o que já foi importado e aprende com suas correções.' },
    { aba: 'cartoes', alvo: '#tab-cartoes .page-head [data-open="cartao"]', titulo: 'Cartões e faturas', texto: 'Informe fechamento e vencimento. Compras parceladas são distribuídas sozinhas pelas próximas faturas.' },
    { aba: 'objetivos', alvo: '#tab-objetivos .page-head [data-open="objetivo"]', titulo: 'Objetivos', texto: 'Diga quanto quer juntar e quando. Para compras, o app pesquisa o preço médio do item na web e calcula quanto guardar por mês.' },
    { aba: 'objetivos', alvo: '#tab-objetivos .page-head [data-open="meta"]', titulo: 'Metas de gasto', texto: 'Um teto mensal para o que você quiser, como R$ 1.100 de combustível. O app compara com o extrato e avisa no ritmo.' },
    { aba: 'fechamento', alvo: '#segVisao', titulo: 'Fechamento do mês', texto: 'Quando o mês acaba, confira as contas, veja o resultado e escolha para onde vai a sobra. Aqui também ficam as comparações, o calendário e o ano.' },
    { aba: 'resumo', alvo: '#primeirosPassos', titulo: 'Seus primeiros passos', texto: 'Esta lista fica no Resumo até seu painel estar pronto. Comece pela renda e pelas contas fixas.', ultimo: true },
  ];
  let tourI = -1;
  const tourEl = document.createElement('div');
  tourEl.id = 'tour'; tourEl.hidden = true;
  tourEl.innerHTML = `<div class="tour-fundo"></div><div class="tour-buraco" aria-hidden="true"></div>
    <div class="tour-balao" role="dialog" aria-modal="true" aria-labelledby="tourTitulo" tabindex="-1">
      <div class="tb-topo"><span id="tourPasso"></span><button class="link" id="tourPular">Pular tour</button></div>
      <h3 id="tourTitulo"></h3><p id="tourTexto"></p>
      <div class="tb-pontos" id="tourPontos" aria-hidden="true"></div>
      <div class="tb-acoes"><button class="btn ghost sm" id="tourVoltar">Voltar</button><button class="btn primary sm" id="tourProx">Próximo</button></div>
    </div>`;
  document.body.appendChild(tourEl);

  function alvoVisivel(sel) {
    if (!sel) return null;
    return [...document.querySelectorAll(sel)].find(el => el.offsetParent !== null || el.getClientRects().length) || null;
  }
  function posicionarTour() {
    if (tourI < 0) return;
    const passo = TOUR[tourI], alvo = alvoVisivel(passo.alvo), buraco = $('.tour-buraco'), balao = $('.tour-balao');
    const celular = innerWidth <= 760;
    tourEl.classList.toggle('sem-alvo', !alvo);
    if (!alvo) { buraco.style.cssText = ''; balao.style.cssText = ''; return; }
    const r = alvo.getBoundingClientRect(), m = 8;
    Object.assign(buraco.style, { left: r.left - m + 'px', top: r.top - m + 'px', width: r.width + m * 2 + 'px', height: r.height + m * 2 + 'px' });
    if (celular) { balao.style.cssText = ''; return; }
    const bw = balao.offsetWidth, bh = balao.offsetHeight, gap = 16;
    let top = r.bottom + gap;
    if (top + bh > innerHeight - 12) top = r.top - bh - gap;
    if (top < 12) top = Math.max(12, Math.min(innerHeight - bh - 12, r.top + 12));
    const left = Math.max(12, Math.min(innerWidth - bw - 12, r.left + r.width / 2 - bw / 2));
    balao.style.left = left + 'px'; balao.style.top = top + 'px';
  }
  function mostrarPasso(i) {
    tourI = i;
    const passo = TOUR[i];
    if (passo.aba) { const b = $(`header.app nav [data-tab="${passo.aba}"]`); if (!b.classList.contains('on')) b.click(); }
    $('#tourPasso').textContent = i === 0 ? 'Tour rápido' : `${i} de ${TOUR.length - 1}`;
    $('#tourTitulo').textContent = i === 0 && state.usuario?.nome ? `Olá, ${state.usuario.nome.split(' ')[0]}. ${passo.titulo}` : passo.titulo;
    $('#tourTexto').textContent = passo.texto;
    $('#tourVoltar').hidden = i === 0;
    $('#tourProx').textContent = i === 0 ? 'Começar o tour' : passo.ultimo ? 'Começar a usar' : 'Próximo';
    $('#tourPular').textContent = i === 0 ? 'Agora não' : 'Pular tour';
    $('#tourPontos').innerHTML = TOUR.slice(1).map((_, k) => `<i class="${k + 1 === i ? 'on' : k + 1 < i ? 'feito' : ''}"></i>`).join('');
    const alvo = alvoVisivel(passo.alvo);
    if (alvo) {
      alvo.scrollIntoView({ block: 'center', behavior: 'instant' });
      if (innerWidth > 760 && !alvo.closest('header')) {   // deixa espaço para o balão logo abaixo do destaque
        const r = alvo.getBoundingClientRect(), precisa = r.height + $('.tour-balao').offsetHeight + 44;
        if (precisa < innerHeight - 16 && r.top + precisa > innerHeight) scrollBy({ top: r.top - Math.max(84, (innerHeight - precisa) / 2), behavior: 'instant' });
      }
      if (innerWidth <= 760) {   // no celular o balão fica embaixo: o destaque precisa ficar acima dele
        const espaco = innerHeight - $('.tour-balao').offsetHeight - 24, r = alvo.getBoundingClientRect();
        if (r.bottom > espaco) scrollBy({ top: r.bottom - espaco + 12, behavior: 'instant' });
      }
    }
    requestAnimationFrame(() => { posicionarTour(); $('.tour-balao').focus({ preventScroll: true }); });
  }
  function abrirTour() {
    $$('dialog[open]').forEach(d => d.close());
    tourEl.hidden = false; document.body.classList.add('em-tour');
    mostrarPasso(0);
  }
  function fecharTour(como) {
    tourEl.hidden = true; document.body.classList.remove('em-tour'); tourI = -1;
    $('header.app nav [data-tab="resumo"]').click(); scrollTo({ top: 0 });
    api('setOnboarding', { tour: como });
  }
  $('#tourProx').onclick = () => (TOUR[tourI].ultimo ? fecharTour('concluido') : mostrarPasso(tourI + 1));
  $('#tourVoltar').onclick = () => tourI > 0 && mostrarPasso(tourI - 1);
  $('#tourPular').onclick = () => fecharTour('pulado');
  tourEl.addEventListener('keydown', e => {
    if (e.key === 'Escape') fecharTour('pulado');
    if (e.key === 'ArrowRight') $('#tourProx').click();
    if (e.key === 'ArrowLeft') $('#tourVoltar').click();
  });
  addEventListener('resize', () => { if (tourI >= 0) posicionarTour(); });
  function talvezTour() { if (!(state.onboarding || {}).tour) setTimeout(abrirTour, 500); }

  iniciar();
})();
