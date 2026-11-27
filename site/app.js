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

  function toast(msg, err) {
    const el = document.createElement('div'); el.className = 'toast' + (err ? ' err' : ''); el.textContent = msg;
    $('#toasts').appendChild(el); setTimeout(() => el.remove(), err ? 5000 : 3200);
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
      $('#adminTabela').innerHTML = j.erros.length ? `<thead><tr><th>Quando</th><th>Origem</th><th>Mensagem</th><th>Rota</th><th>Request ID</th></tr></thead><tbody>${j.erros.map(x => `
        <tr><td class="muted">${esc(x.quando)}</td><td><span class="badge ${x.origem === 'api' ? 'b-error' : 'b-warning'}">${esc(x.origem)}</span></td><td class="desc" style="white-space:normal">${esc(x.mensagem)}</td><td class="muted">${esc(x.rota || '')}</td><td class="muted" style="font-size:12px">${esc((x.request_id || '').slice(0, 24))}</td></tr>`).join('')}</tbody>`
        : `<tbody><tr><td style="border:0">${emptyState('i-check', 'Nenhum erro registrado', 'Quando algo falhar no servidor ou no navegador de um usuário, aparece aqui.')}</td></tr></tbody>`;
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

  function calcMes(mk) {
    const recs = recAtivos(mk), lanc = lancMes(mk);
    const recFixa = sum(recs.filter(r => r.tipo === 'receita'));
    const recAvulsa = sum(lanc.filter(l => l.tipo === 'receita'));
    const receitas = recFixa + recAvulsa;
    const fixos = sum(recs.filter(r => r.tipo === 'despesa'));
    const variaveis = sum(lanc.filter(l => l.tipo === 'despesa'));
    const cartao = totalFatura(mk);
    const poupanca = state.metaFixo != null ? state.metaFixo : receitas * (state.metaPct / 100);
    const limiteVar = receitas - fixos - cartao - poupanca;
    return { recs, lanc, recFixa, recAvulsa, receitas, fixos, variaveis, cartao, poupanca, limiteVar, restante: limiteVar - variaveis };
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

    if (c.limiteVar < 0) t.push(['error', 'O mês já fecha negativo', `Com fixos, faturas e a meta de poupança faltam ${brl(-c.limiteVar)}. Reduza a meta ou corte algum gasto.`]);

    if (ctx.status === 'atual' && c.limiteVar > 0) {
      const esperado = c.limiteVar * (ctx.dia / ctx.dim), ritmo = c.variaveis / ctx.dia * ctx.dim;
      if (c.restante < 0) t.push(['error', 'Limite estourado', `Você passou ${brl(-c.restante)} do limite de gastos à vista. Esse valor sai da poupança do mês.`]);
      else if (c.variaveis > esperado * 1.15 && ctx.dia >= 5) t.push(['warning', 'Ritmo acima do planejado', `Nesse ritmo os gastos à vista chegam a ${brl(ritmo)}, ${brl(ritmo - c.limiteVar)} acima do limite. Segure até ${brl(c.restante / ctx.rest)} por dia.`]);
      else if (ctx.dia >= 5 && c.variaveis > 0) t.push(['success', 'Gastos no ritmo certo', `Projeção de ${brl(ritmo)} à vista até o fim do mês, dentro do limite de ${brl(c.limiteVar)}.`]);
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
      t.push([p > .3 ? 'warning' : 'info', `Faturas de ${monthName(prox, true)} já somam ${brl(fatProx)}`, `${pct(p)} da renda já comprometida com compras feitas. Cada compra nova no crédito aumenta esse valor.`]);
    }
    const futuras = state.compras.reduce((a, cp2) => { for (let i = 0; i < cp2.parcelas; i++) { const m2 = addMonths(cp2.primeira_fatura, i); if (m2 > prox) a += valorParcela(cp2, i); } return a; }, 0);
    if (futuras > 0) t.push(['info', 'Parcelas a pagar depois disso', `${brl(futuras)} em parcelas para os meses seguintes.`]);

    const ct = catTotals(mk);
    Object.entries(state.orcamentos).forEach(([cat, lim]) => {
      if (!lim) return; const g = ct[cat] || 0;
      if (g > lim) t.push(['error', `${cat} acima do limite`, `${brl(g)} gastos, ${brl(g - lim)} além do limite de ${brl(lim)}.`]);
      else if (g > lim * 0.8) t.push(['warning', `${cat} perto do limite`, `Já usou ${pct(g / lim)} (restam ${brl(lim - g)}).`]);
    });
    const prev = [1, 2, 3].map(i => catTotals(addMonths(mk, -i)));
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
      if (sobra >= c.poupanca && c.poupanca > 0) t.push(['success', 'Meta de poupança batida', `O mês fechou com ${brl(sobra)} de sobra.`]);
      else if (sobra > 0) t.push(['warning', 'Meta de poupança não atingida', `Sobraram ${brl(sobra)}, abaixo da meta de ${brl(c.poupanca)}.`]);
      else t.push(['error', 'Mês fechado no vermelho', `Saldo de ${brl(sobra)}.`]);
    }
    const essen = c.fixos + Object.entries(ct).filter(([k]) => ESSENCIAIS.includes(k)).reduce((a, [, v]) => a + v, 0);
    t.push(['info', 'Regra 50/30/20 para sua renda', `Até ${brl(c.receitas * .5)} em essenciais (hoje ${brl(essen)}, ${pct(essen / c.receitas)}), até ${brl(c.receitas * .3)} em desejos e pelo menos ${brl(c.receitas * .2)} guardados.`]);
    return t;
  }

  // ---------- render ----------
  function render() {
    if (!state) return;
    if (!cartaoSel || !cartaoPorId(cartaoSel)) cartaoSel = state.cartoes[0]?.id || null;
    $('#monthLabel').textContent = monthName(cur);
    $$('[data-mes]').forEach(el => el.textContent = monthName(cur));
    fillSelects(); renderResumo(); renderLanc(); renderCartoes(); renderRec(); renderConfig();
  }

  function renderResumo() {
    const c = calcMes(cur), ctx = diaContext(cur);
    $('#kRestante').textContent = brl(c.restante);
    $('#kRestante').className = 'v' + (c.restante < 0 ? ' neg' : '');
    $('#kPorDia').textContent = ctx.status === 'atual'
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
    const livre = Math.max(0, 1 - uso), R = 36, C = 2 * Math.PI * R;
    $('#ring').innerHTML = `<svg viewBox="0 0 84 84"><circle cx="42" cy="42" r="${R}" fill="none" stroke="rgb(255 255 255/.2)" stroke-width="8"/>
      <circle cx="42" cy="42" r="${R}" fill="none" stroke="#fff" stroke-width="8" stroke-linecap="round" stroke-dasharray="${C * livre} ${C}"/></svg>
      <b><span style="text-align:center">${pct(livre)}<small>livre</small></span></b>`;

    const poupLabel = state.metaFixo != null ? 'Meta de poupança (valor fixo)' : `Meta de poupança (${state.metaPct}%)`;
    $('#formula').innerHTML = `
      <div class="r"><span>Receitas previstas</span><b class="pos">+ ${brl(c.receitas)}</b></div>
      <div class="r"><span>Gastos fixos</span><b>− ${brl(c.fixos)}</b></div>
      <div class="r"><span>Faturas de cartão do mês</span><b>− ${brl(c.cartao)}</b></div>
      <div class="r"><span>${poupLabel}</span><b>− ${brl(c.poupanca)}</b></div>
      <div class="r sub"><span>Limite para gastos à vista</span><b>${brl(c.limiteVar)}</b></div>
      <div class="r"><span>Gastos à vista já lançados</span><b>− ${brl(c.variaveis)}</b></div>
      <div class="r total"><span>Disponível para gastar</span><b class="${c.restante < 0 ? 'neg' : 'pos'}">${brl(c.restante)}</b></div>`;
    $('#usoPct').textContent = pct(uso);
    $('#usoBar').className = 'bar' + (uso > 1 ? ' over' : uso > .8 ? ' warn' : '');
    $('#usoBar span').style.width = Math.min(100, uso * 100) + '%';

    const tips = gerarDicas(cur, c);
    const icn = { success: 'i-check', warning: 'i-alert', error: 'i-x', info: 'i-info' };
    $('#tips').innerHTML = tips.map(([k, tt, tx]) => `<div class="alert a-${k}"><span class="ic">${icon(icn[k])}</span><div><b>${esc(tt)}</b><div>${esc(tx)}</div></div></div>`).join('');
    const nAt = tips.filter(t => t[0] === 'error' || t[0] === 'warning').length;
    $('#tipsCount').textContent = nAt ? `${nAt} ${nAt > 1 ? 'pontos' : 'ponto'} de atenção` : 'tudo em ordem';

    const ct = catTotals(cur), fixCat = {};
    c.recs.filter(r => r.tipo === 'despesa').forEach(r => fixCat[r.categoria] = (fixCat[r.categoria] || 0) + r.valor);
    const all = {}; [ct, fixCat].forEach(o => Object.entries(o).forEach(([k, v]) => all[k] = (all[k] || 0) + v));
    const entries = Object.entries(all).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
    const total = entries.reduce((a, [, v]) => a + v, 0) || 1;
    $('#catList').innerHTML = entries.length ? entries.map(([k, v]) => {
      const lim = state.orcamentos[k], varV = ct[k] || 0, col = catColor(k);
      const w = lim ? Math.min(100, varV / lim * 100) : v / entries[0][1] * 100;
      const cls = lim ? (varV > lim ? ' over' : varV > lim * .8 ? ' warn' : '') : '';
      const extra = lim ? `variáveis ${brl(varV)} de ${brl(lim)}` : `${pct(v / total)} do total${fixCat[k] ? ' · fixo ' + brl(fixCat[k]) : ''}`;
      return `<div class="cat" style="--c:${col}"><div class="row"><span><i style="background:${col}"></i>${esc(k)} <small>${extra}</small></span><b>${brl(v)}</b></div><div class="bar${cls}"><span style="width:${w}%"></span></div></div>`;
    }).join('') : emptyState('i-cart', 'Nenhum gasto neste mês', 'Cadastre seus fixos, lance um gasto ou importe um extrato para ver a divisão por categoria.');

    renderChart();

    // projeção
    const mediaVar = media(varMes, cur) ?? (c.variaveis || 0);
    const mediaCartao = media(m => totalFatura(m), cur) ?? 0;
    let acc = 0;
    const cols = [0, 1, 2, 3, 4, 5].map(i => {
      const m = addMonths(cur, i), x = calcMes(m);
      const varPrev = i === 0 ? Math.max(c.variaveis, ctx.status === 'atual' && ctx.dia > 0 ? c.variaveis / ctx.dia * ctx.dim : c.variaveis) : Math.max(x.variaveis, mediaVar);
      const cartaoNovo = i === 0 ? 0 : Math.max(0, mediaCartao - x.cartao);
      const gastos = varPrev + cartaoNovo;
      const sobra = x.receitas - x.fixos - x.cartao - gastos; acc += sobra;
      return { m, x, gastos, sobra, acc };
    });
    const row = (label, f, cls = '') => `<tr class="${cls}"><td class="first">${label}</td>${cols.map((o, i) => `<td class="${i === 0 ? 'cur' : ''}">${f(o)}</td>`).join('')}</tr>`;
    $('#projTable').innerHTML = `<thead><tr><th class="first">Mês</th>${cols.map((o, i) => `<th class="${i === 0 ? 'cur' : ''}">${monthName(o.m, true)}</th>`).join('')}</tr></thead><tbody>
      ${row('Receitas', o => brl(o.x.receitas))}
      ${row('Gastos fixos', o => brl(o.x.fixos))}
      ${row('Faturas já assumidas', o => brl(o.x.cartao))}
      ${row('Poupança planejada', o => brl(o.x.poupanca), 'muted')}
      ${row('Pode gastar no mês', o => brl(o.x.limiteVar), 'strong')}
      ${row('Gastos previstos', o => brl(o.gastos))}
      ${row('Sobra prevista', o => `<span class="${o.sobra < 0 ? 'neg' : 'pos'}">${brl(o.sobra)}</span>`, 'strong')}
      ${row('Sobra acumulada', o => brl(o.acc))}
    </tbody>`;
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

  function renderLanc() {
    const f = $('#filtroCat').value, mes = lancMes(cur);
    $('#cTodos').textContent = mes.length;
    $('#cDesp').textContent = mes.filter(l => l.tipo === 'despesa').length;
    $('#cRec').textContent = mes.filter(l => l.tipo === 'receita').length;
    const items = mes.filter(l => (!f || l.categoria === f) && (!filtroTipo || l.tipo === filtroTipo)).sort((a, b) => b.data.localeCompare(a.data));
    if (!items.length) {
      $('#lancTable').innerHTML = `<tbody><tr><td style="border:0">${emptyState('i-wallet', 'Nenhum lançamento por aqui', 'Use “Novo lançamento” ou importe o extrato do banco (OFX ou CSV).')}</td></tr></tbody>`;
      return;
    }
    const tot = sum(items, l => l.tipo === 'receita' ? l.valor : -l.valor);
    $('#lancTable').innerHTML = `<thead><tr><th>Data</th><th>Descrição</th><th>Categoria</th><th class="num">Valor</th><th class="act"></th></tr></thead><tbody>${items.map(l => `
      <tr><td class="muted">${ddmm(l.data)}</td>
      <td class="desc">${esc(l.descricao)}${l.origem === 'importado' ? '<small>Importado do extrato</small>' : ''}</td>
      <td><select class="inline" data-cat-lanc="${l.id}" aria-label="Categoria">${catOptions(l.categoria)}</select></td>
      <td class="num ${l.tipo === 'receita' ? 'pos' : ''}">${l.tipo === 'receita' ? '+ ' : '− '}${brl(l.valor)}</td>
      <td class="act"><button class="icon-btn del" data-del-lanc="${l.id}" aria-label="Excluir lançamento">${icon('i-trash')}</button></td></tr>`).join('')}</tbody>
      <tfoot><tr><td colspan="3">Saldo dos lançamentos listados</td><td class="num ${tot < 0 ? '' : 'pos'}">${brl(tot)}</td><td></td></tr></tfoot>`;
  }

  function renderCartoes() {
    const vazio = !state.cartoes.length;
    $('#cartoesConteudo').hidden = vazio;
    $('#btnNovaCompra').hidden = vazio; $('#btnImpFatura').hidden = vazio;
    $('#cartoesVazio').innerHTML = vazio ? `<div class="card">${emptyState('i-card', 'Nenhum cartão cadastrado', 'Cadastre seus cartões com o dia de fechamento e de vencimento. O app distribui cada compra e cada parcela na fatura certa.', '<button class="btn primary" data-open="cartao">Cadastrar cartão</button>')}</div>` : '';
    if (vazio) return;
    const c = cartaoPorId(cartaoSel);
    $('#segCartoes').innerHTML = state.cartoes.map(k => `<button data-cartao="${k.id}" class="${k.id === c.id ? 'on' : ''}">${esc(k.nome)} <small>${brl(totalFatura(cur, k.id))}</small></button>`).join('');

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
      <div class="card kpi"><div class="l">Fechamento e vencimento</div><div class="v" style="font-size:18px">${ddmm(fechamentoDe(c, cur))} → ${ddmm(vencimentoDe(c, cur))}</div><div class="h">Compras a partir do dia ${c.dia_fechamento} vão para a fatura seguinte</div></div>
      <div class="card kpi"><div class="l">Próxima fatura (${monthName(addMonths(cur, 1), true)})</div><div class="v">${brl(prox)}</div><div class="h">já comprometido até agora</div></div>`;

    const meses = [0, 1, 2, 3, 4, 5].map(i => addMonths(cur, i)), vals = meses.map(m => totalFatura(m, c.id)), mx = Math.max(1, ...vals);
    $('#timeline').innerHTML = meses.map((m, i) => `<button data-ir-mes="${m}" class="${i === 0 ? 'on' : ''}"><small>${monthName(m, true)}</small><b>${brl(vals[i])}</b><i style="width:${Math.max(4, vals[i] / mx * 100)}%"></i></button>`).join('');

    $('#fatTitulo').textContent = `Fatura ${c.nome} · ${monthName(cur)}`;
    const paga = faturaPaga(c.id, cur);
    $('#fatAcoes').innerHTML = `
      ${tot > 0 || paga ? `<button class="btn ${paga ? 'secondary' : 'green'} sm" data-fatura-paga="${c.id}">${icon(paga ? 'i-x' : 'i-check')}${paga ? 'Desmarcar pagamento' : 'Marcar fatura como paga'}</button>` : ''}
      <button class="icon-btn" data-edit-cartao="${c.id}" title="Editar cartão" aria-label="Editar cartão">${icon('i-edit')}</button>
      <button class="icon-btn del" data-del-cartao="${c.id}" title="Excluir cartão" aria-label="Excluir cartão">${icon('i-trash')}</button>`;

    const itens = itensFatura(cur, c.id);
    $('#fatTable').innerHTML = itens.length ? `<thead><tr><th>Data</th><th>Descrição</th><th>Categoria</th><th class="num">Valor no mês</th><th class="act"></th></tr></thead><tbody>${itens.map(it => `
      <tr><td class="muted">${ddmm(it.compra.data)}</td>
      <td class="desc">${esc(it.compra.descricao)}<small>${it.compra.parcelas > 1 ? `Parcela ${it.n} de ${it.compra.parcelas} · total ${brl(it.compra.valor_total)}` : it.valor < 0 ? 'Estorno / crédito' : 'À vista no cartão'}${it.compra.origem === 'importado' ? ' · importado' : ''}</small></td>
      <td><select class="inline" data-cat-compra="${it.compra.id}" aria-label="Categoria">${catOptions(it.categoria)}</select></td>
      <td class="num ${it.valor < 0 ? 'pos' : ''}">${brl(it.valor)}</td>
      <td class="act"><button class="icon-btn del" data-del-compra="${it.compra.id}" aria-label="Excluir compra">${icon('i-trash')}</button></td></tr>`).join('')}</tbody>
      <tfoot><tr><td colspan="3">Total da fatura</td><td class="num">${brl(tot)}</td><td></td></tr></tfoot>`
      : `<tbody><tr><td style="border:0">${emptyState('i-card', 'Nenhuma compra nesta fatura', 'Use “Nova compra” ou importe a fatura do cartão (CSV ou OFX).')}</td></tr></tbody>`;
  }

  function renderRec() {
    const ativos = recAtivos(cur);
    $('#cRecMes').textContent = ativos.length; $('#cRecAll').textContent = state.recorrentes.length;
    $('#recHint').hidden = viewRec !== 'mes';
    if (viewRec === 'mes') {
      const recs = ativos.slice().sort((a, b) => a.dia - b.dia);
      if (!recs.length) { $('#recTable').innerHTML = `<tbody><tr><td style="border:0">${emptyState('i-repeat', 'Nenhum recorrente neste mês', 'Cadastre seu salário, aluguel, contas e assinaturas para o app calcular a projeção.')}</td></tr></tbody>`; return; }
      const st = { pago: ['b-success', 'i-check', 'Pago'], pendente: ['b-warning', 'i-clock', 'Pendente'], atrasado: ['b-error', 'i-alert', 'Atrasado'] };
      $('#recTable').innerHTML = `<thead><tr><th>Dia</th><th>Descrição</th><th>Categoria</th><th class="num">Valor</th><th>Status</th></tr></thead><tbody>${recs.map(r => {
        const s = statusRec(r, cur); let [cls, ic, lbl] = st[s];
        if (r.tipo === 'receita') lbl = s === 'pago' ? 'Recebido' : s === 'atrasado' ? 'Não recebido' : 'A receber';
        return `<tr><td><span class="dia">${r.dia}</span></td>
        <td class="desc">${esc(r.descricao)}<small>${r.tipo === 'receita' ? 'Receita fixa' : 'Despesa fixa'}${parcelaInfo(r)}</small></td>
        <td><span class="badge b-neutral">${catDot(r.categoria)}${esc(r.categoria)}</span></td>
        <td class="num ${r.tipo === 'receita' ? 'pos' : ''}">${brl(r.valor)}</td>
        <td><button class="badge ${cls}" data-pago="${r.id}" title="Clique para alternar">${icon(ic)}${lbl}</button></td></tr>`;
      }).join('')}</tbody>`;
    } else {
      const all = state.recorrentes.slice().sort((a, b) => b.tipo.localeCompare(a.tipo) || b.valor - a.valor);
      if (!all.length) { $('#recTable').innerHTML = `<tbody><tr><td style="border:0">${emptyState('i-repeat', 'Nada cadastrado ainda', 'Use “Novo recorrente” para começar.')}</td></tr></tbody>`; return; }
      $('#recTable').innerHTML = `<thead><tr><th>Descrição</th><th>Categoria</th><th>Dia</th><th>Período</th><th class="num">Valor</th><th class="act"></th></tr></thead><tbody>${all.map(r => `
        <tr><td class="desc">${esc(r.descricao)}<small>${r.tipo === 'receita' ? 'Receita fixa' : 'Despesa fixa'}</small></td>
        <td><span class="badge b-neutral">${catDot(r.categoria)}${esc(r.categoria)}</span></td><td>${r.dia}</td>
        <td>${monthName(r.inicio, true)} → ${r.fim ? monthName(r.fim, true) : '<span class="badge b-green">sem fim</span>'}</td>
        <td class="num">${brl(r.valor)}</td>
        <td class="act"><button class="icon-btn" data-end-rec="${r.id}" title="Encerrar a partir do mês selecionado" aria-label="Encerrar">${icon('i-stop')}</button><button class="icon-btn del" data-del-rec="${r.id}" title="Excluir de todos os meses" aria-label="Excluir">${icon('i-trash')}</button></td></tr>`).join('')}</tbody>`;
    }
  }
  function parcelaInfo(r) {
    if (!r.fim) return '';
    return ` · parcela ${monthDiff(r.inicio, cur) + 1} de ${monthDiff(r.inicio, r.fim) + 1}`;
  }

  function renderConfig() {
    const fm = $('#formMeta');
    if (document.activeElement?.form !== fm) { fm.pct.value = state.metaPct; fm.fixo.value = state.metaFixo != null ? String(state.metaFixo).replace('.', ',') : ''; }
    $('#catChips').innerHTML = state.categorias.map(c => `<span class="badge b-neutral">${catDot(c)}${esc(c)}<button data-del-cat="${esc(c)}" aria-label="Remover ${esc(c)}">${icon('i-x')}</button></span>`).join('');
    const ct = catTotals(cur), media3 = {};
    [1, 2, 3].forEach(i => Object.entries(catTotals(addMonths(cur, -i))).forEach(([k, v]) => media3[k] = (media3[k] || 0) + v / 3));
    $('#orcTable').innerHTML = `<thead><tr><th>Categoria</th><th class="num">Gasto neste mês</th><th class="num">Média 3 meses</th><th>Limite mensal</th></tr></thead><tbody>${state.categorias.filter(c => c !== 'Salário').map(c => `
      <tr><td class="desc">${esc(c)}</td><td class="num">${brl(ct[c] || 0)}</td><td class="num muted">${brl(media3[c] || 0)}</td>
      <td><div class="field money" style="max-width:180px"><span>R$</span><input data-orc="${esc(c)}" inputmode="decimal" placeholder="sem limite" aria-label="Limite para ${esc(c)}" value="${state.orcamentos[c] ? String(state.orcamentos[c]).replace('.', ',') : ''}"></div></td></tr>`).join('')}</tbody>`;
    $('#regras').innerHTML = state.regras.length
      ? `<div class="tbl-wrap"><table class="list"><thead><tr><th>Quando a descrição contém</th><th>Categoria</th><th class="act"></th></tr></thead><tbody>${state.regras.map(r => `
        <tr><td class="desc">“${esc(r.termo)}”</td><td><span class="badge b-neutral">${catDot(r.categoria)}${esc(r.categoria)}</span></td>
        <td class="act"><button class="icon-btn del" data-del-regra="${esc(r.termo)}" aria-label="Remover regra">${icon('i-trash')}</button></td></tr>`).join('')}</tbody></table></div>`
      : '<p class="hint">Nenhuma regra ainda. Ao trocar a categoria de um lançamento ou de uma linha do extrato, o app lembra para as próximas vezes.</p>';
  }

  function fillSelects() {
    const opts = state.categorias.map(c => `<option>${esc(c)}</option>`).join('');
    $$('select[name=categoria]').forEach(s => { const v = s.value; s.innerHTML = opts; if (v && state.categorias.includes(v)) s.value = v; });
    const fc = $('#filtroCat'), v = fc.value;
    fc.innerHTML = '<option value="">Todas as categorias</option>' + opts; fc.value = v;
    const ks = $('#kCartaoSel'), kv = ks.value;
    ks.innerHTML = state.cartoes.map(c => `<option value="${c.id}">${esc(c.nome)}</option>`).join('');
    ks.value = kv || cartaoSel || '';
  }

  // ---------- navegação ----------
  $$('header.app nav button').forEach(b => b.onclick = () => {
    $$('header.app nav button').forEach(x => x.classList.toggle('on', x === b));
    $$('main > section').forEach(s => s.hidden = s.id !== 'tab-' + b.dataset.tab);
    if (b.dataset.tab === 'admin') carregarAdmin();
    window.scrollTo({ top: 0 });
  });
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
    if (d.open === 'lanc') { const f = $('#formLanc'); f.data.value = cur === monthKey(new Date()) ? todayISO() : cur + '-01'; $('#dlgLanc').showModal(); f.descricao.focus(); }
    if (d.open === 'rec') { $('#formRec').inicio.value = cur; $('#dlgRec').showModal(); $('#formRec').descricao.focus(); }
    if (d.open === 'cartao' || d.editCartao) {
      const f = $('#formCartao'), c = d.editCartao ? cartaoPorId(d.editCartao) : null;
      f.reset(); f.id.value = c?.id || '';
      $('#cartaoTitulo').textContent = c ? 'Editar cartão' : 'Novo cartão';
      if (c) { f.nome.value = c.nome; f.limite.value = c.limite ? String(c.limite).replace('.', ',') : ''; f.dia_fechamento.value = c.dia_fechamento; f.dia_vencimento.value = c.dia_vencimento; }
      $('#dlgCartao').showModal(); f.nome.focus();
    }
    if (d.open === 'compra') {
      fc.reset(); fillSelects(); fc.cartao_id.value = cartaoSel;
      fc.data.value = todayISO(); fc.parcelas.value = '1'; atualizarFaturaCompra();
      $('#dlgCompra').showModal(); fc.descricao.focus();
    }
    if (d.open === 'importar') abrirImportacao(d.destino);
    if (t.hasAttribute('data-close')) t.closest('dialog').close();
    if (d.cartao) { cartaoSel = d.cartao; renderCartoes(); }
    if (d.irMes) goMonth(d.irMes);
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
    if (d.pago) await api('togglePago', { mes: cur, id: d.pago });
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
    const ok = await api('addLancamento', { tipo: f.tipo.value, descricao: f.descricao.value, valor, categoria: f.categoria.value, data: f.data.value }, e.submitter);
    if (!ok) return;
    cur = f.data.value.slice(0, 7); f.descricao.value = ''; f.valor.value = ''; $('#dlgLanc').close(); render(); toast('Lançamento adicionado.');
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
    const ok = await api('addCompra', { cartao_id: fc.cartao_id.value, descricao: fc.descricao.value, valor_total: valor, parcelas: fc.parcelas.value, data: fc.data.value, primeira_fatura: fc.primeira_fatura.value, categoria: fc.categoria.value }, e.submitter);
    if (!ok) return;
    cartaoSel = fc.cartao_id.value; $('#dlgCompra').close(); render();
    toast(Number(fc.parcelas.value) > 1 ? `Compra em ${fc.parcelas.value}x adicionada a partir da fatura de ${monthName(fc.primeira_fatura.value, true)}.` : `Compra adicionada à fatura de ${monthName(fc.primeira_fatura.value, true)}.`);
  };
  $('#formMeta').onsubmit = async e => {
    e.preventDefault(); const f = e.target;
    const fixo = f.fixo.value.trim() ? parseValor(f.fixo.value) : null;
    if (await api('setMeta', { pct: f.pct.value, fixo: isFinite(fixo) ? fixo : null }, e.submitter)) { document.activeElement.blur(); render(); toast('Meta de poupança salva.'); }
  };
  $('#formCat').onsubmit = async e => {
    e.preventDefault(); const n = e.target.nome.value.trim();
    if (n && !state.categorias.includes(n) && await api('addCategoria', { nome: n })) toast(`Categoria “${n}” adicionada.`);
    e.target.nome.value = '';
  };
  $('#saveOrc').onclick = async e => {
    const o = {};
    $$('[data-orc]').forEach(i => { const v = parseValor(i.value); if (v > 0) o[i.dataset.orc] = v; });
    if (await api('setOrcamentos', { orcamentos: o }, e.currentTarget)) toast('Limites salvos.');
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

  iniciar();
})();
