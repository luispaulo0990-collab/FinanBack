(() => {
  const C = window.EmpresaCalc, num = window.Importador.numero;
  let E = null, c = null, tab = 'visao', mk = '', filtro = 'todas', busca = '', varR = 0, varD = 0, enviarDlg = null, tourVisto = false, tourI = 0, TOUR = [];

  // ---------- util ----------
  const $ = s => document.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, x => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[x]));
  const fmt = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }), fmt0 = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
  const brl = v => fmt.format(v || 0), brl0 = v => fmt0.format(v || 0);
  const pct = (v, d = 1) => (v * 100).toLocaleString('pt-BR', { maximumFractionDigits: d }) + '%';
  const dBR = s => s.split('-').reverse().join('/'), curto = s => s.slice(8) + '/' + s.slice(5, 7);
  const nomeMes = (m, o = { month: 'long', year: 'numeric' }) => new Date(m + '-15T12:00').toLocaleDateString('pt-BR', o).replace('.', '');
  const maius = s => s[0].toUpperCase() + s.slice(1), soma = (l, f = x => x.valor) => l.reduce((a, x) => a + f(x), 0);
  const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
  const dias = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
  const opcoes = (l, sel) => l.map(x => { const [v, t] = Array.isArray(x) ? x : [x, x]; return `<option value="${esc(v)}"${String(v) === String(sel) ? ' selected' : ''}>${esc(t)}</option>`; }).join('');
  const campo = (rot, nome, val = '', o = {}) => `<label class="c${o.todo ? ' todo' : ''}">${rot}<input name="${nome}" value="${esc(val)}" type="${o.tipo || 'text'}" ${o.dinheiro ? 'inputmode="decimal" placeholder="0,00"' : ''} ${o.extra || ''}>${o.dica ? `<small>${o.dica}</small>` : ''}</label>`;
  const escolha = (rot, nome, lista, sel, o = {}) => `<label class="c${o.todo ? ' todo' : ''}">${rot}<select name="${nome}">${opcoes(lista, sel)}</select>${o.dica ? `<small>${o.dica}</small>` : ''}</label>`;
  const din = v => (v ? Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2 }) : '');
  const PAPEL = { dono: 'Dono', financeiro: 'Financeiro', leitura: 'Só leitura' }, REGIME = { simples: 'Simples Nacional', presumido: 'Lucro Presumido', real: 'Lucro Real' };
  const cnpjBR = s => s.replace(/^(.{2})(.{3})(.{3})(.{4})(.{2})$/, '$1.$2.$3/$4-$5');

  function avisar(msg, ruim) {
    const a = $('#avisos'), p = document.createElement('p'); p.textContent = msg; if (ruim) p.className = 'ruim'; a.append(p);
    if (a.matches(':popover-open')) a.hidePopover(); a.showPopover(); // volta para cima do diálogo aberto
    setTimeout(() => { p.remove(); if (!a.children.length) a.hidePopover(); }, ruim ? 6000 : 3500);
  }
  async function http(url, corpo) {
    const r = await fetch(url, corpo ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) } : {});
    const j = await r.json().catch(() => ({}));
    if (r.status === 401) { location.replace('/entrar?volta=' + encodeURIComponent(location.pathname + location.search)); throw new Error('Entre para continuar.'); }
    if (!r.ok) throw new Error(j.erro || 'Não foi possível falar com o servidor. Tente de novo.');
    return j;
  }
  /** Envia uma ação e redesenha. Lança o erro para quem chamou mostrar. */
  async function enviar(acao, dados) { const j = await http('/api/empresa', { acao, dados }); receber(j.estado); return j.resultado; }
  function receber(e) { E = e; if (E.empresa) { c = C.criar(E); mk ||= E.hoje.slice(0, 7); } desenhar(); if (E.empresa && !E.eu.guia.tour && !tourVisto) { tourVisto = true; setTimeout(abrirTour, 500); } }

  function dialogo(titulo, corpo, ok, aoEnviar) {
    $('#dlgTitulo').textContent = titulo; $('#dlgCorpo').innerHTML = corpo; $('#dlgOk').textContent = ok; $('#dlgOk').hidden = !aoEnviar; $('#dlgErro').hidden = true;
    enviarDlg = aoEnviar; if (!$('#dlg').open) $('#dlg').showModal();
  }
  $('#dlgForm').onsubmit = async e => {
    e.preventDefault(); const b = $('#dlgOk'); b.setAttribute('aria-busy', 'true'); $('#dlgErro').hidden = true;
    try { const msg = await enviarDlg(Object.fromEntries(new FormData(e.target))); if (msg !== false) { $('#dlg').close(); if (msg) avisar(msg); } }
    catch (x) { $('#dlgErro').textContent = x.message; $('#dlgErro').hidden = false; }
    finally { b.removeAttribute('aria-busy'); }
  };
  const confirmar = (titulo, texto, ok, fn) => dialogo(titulo, `<p>${esc(texto)}</p>`, ok, fn);

  // ---------- moldura ----------
  const TITULOS = { visao: 'Visão', controle: 'Controle', projecoes: 'Projeções', fechamento: 'Fechamento', fiscal: 'Fiscal', empresa: 'Empresa' };
  function desenhar() {
    $('#carregando').hidden = true; $('#app').hidden = !E.empresa; $('#entrada').hidden = !!E.empresa;
    if (!E.empresa) return entrada();
    document.body.classList.toggle('so-leitura', E.eu.papel === 'leitura'); document.body.classList.toggle('nao-dono', E.eu.papel !== 'dono');
    $('#nomeEmpresa').textContent = E.empresa.nome; $('#nomeEu').textContent = `${E.eu.nome}, ${PAPEL[E.eu.papel].toLowerCase()}`;
    document.querySelectorAll('.lado nav button').forEach(b => (b.dataset.tab === tab ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current')));
    $('#titulo').textContent = TITULOS[tab]; $('#mesNome').textContent = maius(nomeMes(mk)); $('#mes').hidden = tab === 'projecoes' || tab === 'empresa';
    const nova = '<button class="btn forte escreve" data-act="conta">Nova conta</button>', xml = '<button class="btn escreve" data-act="xml">Importar notas (XML)</button>';
    $('#acoes').innerHTML = { visao: nova, controle: xml + nova, fiscal: xml }[tab] || '';
    $('#tela').innerHTML = TELAS[tab](); depois();
  }
  function depois() { const g = $('.graf'); if (g) ligarGrafico(g); if (tab === 'empresa') camposRegime(); }

  function entrada() {
    const token = new URLSearchParams(location.search).get('convite');
    $('#entrada').innerHTML = `<a class="marca" href="/empresa">Finanback <span>Empresas</span></a>` + (token
      ? `<div><h1>Você foi convidado para uma equipe</h1><p class="fraco" style="margin:10px 0 24px">Ao entrar, você passa a ver as contas da empresa que enviou o convite.</p><button class="btn forte" data-act="aceitar">Entrar na equipe</button></div>`
      : `<div><h1>Cadastre sua empresa</h1><p class="fraco" style="margin-top:10px">Leva um minuto. O restante você ajusta depois, na tela Empresa.</p></div>
      <form id="formCriar" class="pagina" novalidate><div class="campos">${campo('Nome da empresa', 'nome', '', { todo: 1, extra: 'autocomplete="organization"' })}${campo('CNPJ', 'cnpj')}${escolha('Regime tributário', 'regime', Object.entries(REGIME), 'simples')}
      ${campo('Saldo em conta hoje', 'saldo_inicial', '', { dinheiro: 1, dica: 'Ponto de partida do caixa' })}</div><p class="erro" role="alert" hidden></p><div class="botoes"><button class="btn forte">Cadastrar empresa</button></div></form>
      <p class="mini fraco">Vai entrar na equipe de uma empresa já cadastrada? Peça o link de convite ao dono dela. <a href="/app">Ir para finanças pessoais</a></p>`);
  }

  // ---------- gráfico de saldo ----------
  function grafico(linhas) {
    const W = innerWidth < 820 ? 350 : 860, H = W < 400 ? 210 : 250, x0 = 8, x1 = W - 8, y0 = 34, y1 = H - 52, vs = linhas.map(l => l.saldo), max = Math.max(0, ...vs), min = Math.min(0, ...vs), am = max - min || 1;
    const X = i => x0 + (x1 - x0) * i / (linhas.length - 1), Y = v => y1 - (v - min) / am * (y1 - y0), pior = vs.indexOf(Math.min(...vs)), fim = vs.length - 1;
    const pts = linhas.map((l, i) => `${X(i).toFixed(1)},${Y(l.saldo).toFixed(1)}`).join(' L');
    const rot = i => `<circle cx="${X(i)}" cy="${Y(vs[i])}" r="4.5" fill="${vs[i] < 0 ? '#b3372c' : '#0b7a5b'}" stroke="#fff" stroke-width="2"/><text class="dest" x="${X(i)}" y="${Y(vs[i]) + (i === pior && (pior !== fim || vs[fim] < vs[fim - 1]) ? 22 : -12)}" text-anchor="${i === 0 ? 'start' : i === fim ? 'end' : 'middle'}">${brl0(vs[i])}</text>`;
    return `<div class="graf" data-l='${esc(JSON.stringify(linhas.map(l => [maius(nomeMes(l.mes)), l.saldo])))}'><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Saldo projetado no fim de cada mês: de ${brl0(vs[0])} em ${nomeMes(linhas[0].mes)} a ${brl0(vs[fim])} em ${nomeMes(linhas[fim].mes)}. Menor saldo: ${brl0(vs[pior])} em ${nomeMes(linhas[pior].mes)}.">
      <path d="M${X(0)},${Y(0)} L${pts} L${X(fim)},${Y(0)} Z" fill="#0b7a5b" opacity=".09"/><line x1="${x0}" x2="${x1}" y1="${Y(0)}" y2="${Y(0)}" stroke="#b9c8c8"/>
      <path d="M${pts}" fill="none" stroke="#0b7a5b" stroke-width="2.5" stroke-linejoin="round"/><line class="mira" y1="${y0 - 10}" y2="${y1}" stroke="#12303a" stroke-dasharray="3 4" visibility="hidden"/>${pior !== fim ? rot(pior) : ''}${rot(fim)}
      ${linhas.map((l, i) => (i % 2 && i !== fim) || (i === fim - 1) ? '' : `<text x="${X(i)}" y="${H - 6}" text-anchor="${i === 0 ? 'start' : i === fim ? 'end' : 'middle'}">${nomeMes(l.mes, { month: 'short' })}</text>`).join('')}</svg><div class="dica" hidden></div></div>`;
  }
  function ligarGrafico(g) {
    const l = JSON.parse(g.dataset.l), svg = g.querySelector('svg'), mira = g.querySelector('.mira'), dica = g.querySelector('.dica'), W = svg.viewBox.baseVal.width;
    g.onpointermove = e => {
      const r = svg.getBoundingClientRect(), i = Math.max(0, Math.min(l.length - 1, Math.round((e.clientX - r.left) / r.width * (l.length - 1)))), x = 8 + (W - 16) * i / (l.length - 1);
      mira.setAttribute('x1', x); mira.setAttribute('x2', x); mira.setAttribute('visibility', 'visible');
      dica.textContent = `${l[i][0]}: ${brl(l[i][1])}`; dica.hidden = false; const px = x / W * r.width, m = dica.offsetWidth / 2; dica.style.left = Math.max(m, Math.min(r.width - m, px)) + 'px';
    };
    g.onpointerleave = () => { mira.setAttribute('visibility', 'hidden'); dica.hidden = true; };
  }

  // ---------- telas ----------
  const abertos = () => E.titulos.filter(t => !t.pago_em);
  function avisosDe() {
    const l = [], h = E.hoje, atual = h.slice(0, 7), ab = abertos(), add = (txt, sub, ir, cls = 'alerta', rot = 'Atenção') => l.push({ txt, sub, ir, cls, rot });
    const atras = tipo => ab.filter(t => t.tipo === tipo && t.vencimento < h), ap = atras('pagar'), ar = atras('receber');
    if (ap.length) add(plural(ap.length, 'conta atrasada', 'contas atrasadas'), `${brl(soma(ap))} a pagar`, 'atrasadas', 'erro', 'Atrasado');
    if (ar.length) add(plural(ar.length, 'recebimento atrasado', 'recebimentos atrasados'), `${brl(soma(ar))} a cobrar`, 'atrasadas', 'erro', 'Atrasado');
    const sem = ab.filter(t => t.tipo === 'pagar' && t.vencimento >= h && dias(h, t.vencimento) <= 7);
    if (sem.length) add(`${plural(sem.length, 'conta vence', 'contas vencem')} em até 7 dias`, brl(soma(sem)), 'controle', '', 'Em breve');
    const neg = C.projetar(E).linhas.find(x => x.saldo < 0);
    if (neg) add(`O caixa pode ficar negativo em ${nomeMes(neg.mes)}`, `Saldo projetado de ${brl(neg.saldo)}`, 'projecoes', 'erro', 'Caixa');
    const ant = C.somaMes(atual, -1), temAnt = E.titulos.some(t => t.competencia === ant);
    if (temAnt && c.tributos(ant).some(x => !x.titulo)) add(`Faltam guias de ${nomeMes(ant)}`, 'Gere as estimativas para entrarem nas contas a pagar', 'fiscal', '', 'Fiscal');
    if (temAnt && !E.fechamentos[ant]) add(`${maius(nomeMes(ant))} ainda não foi fechado`, 'Confira o resultado e trave o mês', 'fechamento', '', 'Fechamento');
    if (E.empresa.regime === 'simples') { const r = c.rbt12(C.somaMes(atual, 1)); if (r > 3.6e6) add(r > 4.8e6 ? 'Faturamento acima do limite do Simples' : 'Faturamento acima de R$ 3,6 milhões', `${brl(r)} em 12 meses. ${r > 4.8e6 ? 'Fale com o contador sobre a troca de regime' : 'ICMS e ISS passam a ser pagos fora do DAS'}`, 'fiscal'); }
    return l;
  }
  const TELAS = {};
  TELAS.visao = () => {
    const { linhas } = C.projetar(E), atual = E.hoje.slice(0, 7), d = c.dre(mk), tem = E.titulos.some(t => t.competencia === mk), av = avisosDe();
    const margem = d.receita ? d.lucro / d.receita : 0, saidas = d.custos + d.despesas, passos = primeirosPassos();
    return `<p class="frase">Você tem <b class="${E.caixa < 0 ? 'neg' : ''}">${brl(E.caixa)}</b> em caixa. ${linhas[0].saldo === E.caixa ? 'Nada mais está marcado para este mês.' : `Com o que está marcado, termina ${nomeMes(atual, { month: 'long' })} com <b class="${linhas[0].saldo < 0 ? 'neg' : ''}">${brl(linhas[0].saldo)}</b>.`}</p>
    ${passos}${E.titulos.length ? `<section class="bloco"><div class="cab"><h2>Saldo nos próximos 12 meses</h2><button class="link" data-tab="projecoes">Simular cenários</button></div>${grafico(linhas)}</section>` : passos ? '' : `<div class="bloco nota"><p>Comece lançando o que a empresa tem a receber e a pagar, ou importe os XMLs das notas. As projeções e os impostos se montam sozinhos a partir daí.</p></div>`}
    <div class="dois"><section class="bloco"><h2>Precisa da sua atenção</h2>${av.length ? `<ul class="linhas">${av.map(a => `<li><div class="d"><button class="link" ${a.ir === 'atrasadas' ? 'data-act="atrasadas"' : `data-tab="${a.ir}"`}>${a.txt}</button><small>${a.sub}</small></div><span class="tag ${a.cls}">${a.rot}</span></li>`).join('')}</ul>` : '<p class="vazio">Nada pendente. Contas, guias e fechamento estão em dia.</p>'}</section>
    <section class="bloco"><div class="cab"><h2>Resultado de ${nomeMes(mk, { month: 'long' })}</h2><button class="link" data-tab="fechamento">Ver completo</button></div>${tem ? `<ul class="linhas"><li><span>Receita</span><span class="v">${brl(d.receita + d.outras)}</span></li><li><span>Custos e despesas</span><span class="v">${brl(saidas)}</span></li><li><span>Impostos</span><span class="v">${brl(d.impVendas + d.impLucro)}</span></li>
      <li><span><b>Lucro</b>${d.receita ? ` <span class="fraco">margem de ${pct(margem)}</span>` : ''}</span><span class="v ${d.lucro < 0 ? 'neg' : 'pos'}">${brl(d.lucro)}</span></li></ul>` : '<p class="vazio">Sem contas nesta competência.</p>'}</section></div>
    <p class="bloco mini pe-cel"><a class="link" href="/app">Finanças pessoais</a> &nbsp; <button class="link" data-act="sair">Sair</button></p>`;
  };

  function linhaConta(t) {
    const atrasada = !t.pago_em && t.vencimento < E.hoje, rec = t.tipo === 'receber';
    const st = t.pago_em ? `<span class="tag ok">${rec ? 'Recebida' : 'Paga'} em ${curto(t.pago_em)}</span>` : atrasada ? `<span class="tag erro">Atrasada desde ${curto(t.vencimento)}</span>` : `<span class="tag">Vence ${curto(t.vencimento)}</span>`;
    const op = [t.pago_em ? `<button class="link escreve" data-act="desfazer" data-id="${t.id}">Desfazer baixa</button>` : `<button class="link escreve" data-act="baixar" data-id="${t.id}">${rec ? 'Receber' : 'Pagar'}</button><button class="link escreve" data-act="conta" data-id="${t.id}">Editar</button>`,
      t.comprovante ? `<a class="link" href="/api/empresa?comprovante=${t.id}">Comprovante</a>` : `<button class="link escreve" data-act="anexar" data-id="${t.id}">Anexar</button>`,
      t.pago_em || t.nota_id ? '' : `<button class="link perigo escreve" data-act="excluir" data-id="${t.id}">Excluir</button>`].join('');
    return `<li class="conta"><div class="d">${esc(t.descricao)}${t.contato ? ` <span class="fraco">${esc(t.contato)}</span>` : ''}<small>${esc(t.categoria)}${t.centro ? `, ${esc(t.centro)}` : ''} &nbsp;${st}</small></div>
      <div class="v ${rec ? 'pos' : ''}">${rec ? '+' : '−'} ${brl(t.pago_em ? t.valor_pago : t.valor)}${t.pago_em && t.valor_pago !== t.valor ? `<small>previsto ${brl(t.valor)}</small>` : ''}${!t.pago_em && t.tributo && !t.valor ? '<small>informe o valor</small>' : ''}</div><div class="op">${op}</div></li>`;
  }
  function listaContas() {
    let l = filtro === 'atrasadas' ? abertos().filter(t => t.vencimento < E.hoje) : E.titulos.filter(t => t.vencimento.slice(0, 7) === mk);
    if (filtro === 'receber' || filtro === 'pagar') l = l.filter(t => t.tipo === filtro);
    const b = busca.toLowerCase(); if (b) l = l.filter(t => [t.descricao, t.contato, t.categoria, t.centro].join(' ').toLowerCase().includes(b));
    return l.length ? `<ul class="linhas">${l.map(linhaConta).join('')}</ul>` : `<div class="vazio"><p>${busca ? 'Nenhuma conta com esse texto.' : filtro === 'atrasadas' ? 'Nenhuma conta atrasada.' : `Nenhuma conta vence em ${nomeMes(mk)}.`}</p></div>`;
  }
  function quebra(chave) {
    const m = {}; for (const t of E.titulos) if (t.tipo === 'pagar' && t.competencia === mk && C.grupo(t.categoria) !== 'fora') { const k = t[chave] || 'Sem centro de custo'; m[k] = (m[k] || 0) + t.valor; }
    const l = Object.entries(m).sort((a, b) => b[1] - a[1]), tot = soma(l, x => x[1]);
    return l.length ? `<ul class="linhas">${l.map(([k, v]) => `<li><span class="d">${esc(k)}</span><span class="v">${brl(v)} <span class="fraco">${pct(tot ? v / tot : 0, 0)}</span></span><div class="barra"><i style="width:${tot ? v / tot * 100 : 0}%"></i></div></li>`).join('')}</ul>` : '<p class="vazio">Sem custos nesta competência.</p>';
  }
  TELAS.controle = () => {
    const m = E.titulos.filter(t => t.vencimento.slice(0, 7) === mk), r = m.filter(t => t.tipo === 'receber'), p = m.filter(t => t.tipo === 'pagar'), feito = l => soma(l.filter(t => t.pago_em), t => t.valor_pago);
    return `<div class="dois" style="gap:24px"><ul class="linhas"><li><span class="d">A receber no mês<small>${brl(feito(r))} já recebidos</small></span><span class="v" style="font-size:22px">${brl(soma(r))}</span></li></ul><ul class="linhas"><li><span class="d">A pagar no mês<small>${brl(feito(p))} já pagos</small></span><span class="v" style="font-size:22px">${brl(soma(p))}</span></li></ul></div>
    <section class="bloco" style="margin-top:32px"><div class="filtros"><div class="chips" role="group" aria-label="Filtrar contas">${[['todas', 'Todas'], ['receber', 'A receber'], ['pagar', 'A pagar'], ['atrasadas', 'Atrasadas']].map(([k, t]) => `<button data-act="filtro" data-f="${k}" aria-pressed="${filtro === k}">${t}</button>`).join('')}</div><input id="busca" type="search" placeholder="Buscar" aria-label="Buscar contas" value="${esc(busca)}"></div><div id="lista">${listaContas()}</div></section>
    <div class="dois"><section class="bloco"><h2>Custos por categoria</h2>${quebra('categoria')}</section><section class="bloco"><h2>Custos por centro</h2>${quebra('centro')}</section></div><p class="mini fraco" style="margin-top:16px">Os custos seguem a competência de ${nomeMes(mk)}; a lista de contas segue o vencimento.</p>`;
  };

  const CENARIOS = [['Cauteloso', -0.15, 0.05], ['Como está', 0, 0], ['Crescimento', 0.15, 0.05]];
  function corpoProj() {
    const { linhas, mesesBase } = C.projetar(E, { varR, varD }), neg = linhas.find(l => l.saldo < 0), fim = linhas[11];
    return `<p class="frase" style="font-size:clamp(23px,2.8vw,34px)">${neg ? `Nesse ritmo, o caixa fica negativo em <b class="neg">${nomeMes(neg.mes)}</b>.` : `Nesse ritmo, o caixa chega a ${nomeMes(fim.mes)} com <b>${brl(fim.saldo)}</b>.`}</p>
    <section class="bloco" style="margin-top:28px">${grafico(linhas)}</section>
    <section class="bloco rolar"><table><caption class="mini fraco" style="text-align:left;padding-bottom:10px">Movimento de caixa por mês</caption><thead><tr><th scope="col">Mês</th><th scope="col">Entradas</th><th scope="col">Já contratado</th><th scope="col">Saídas</th><th scope="col">Impostos</th>${linhas.some(l => l.outros) ? '<th scope="col">Outros</th>' : ''}<th scope="col">Saldo final</th></tr></thead><tbody>${linhas.map(l => `<tr><td>${maius(nomeMes(l.mes, { month: 'short', year: 'numeric' }))}</td><td>${brl0(l.receitas)}</td><td class="fraco">${brl0(l.certo)}</td><td>${brl0(l.despesas)}</td><td>${brl0(l.impostos)}</td>${linhas.some(x => x.outros) ? `<td>${brl0(l.outros)}</td>` : ''}<td class="final ${l.saldo < 0 ? 'neg' : ''}">${brl0(l.saldo)}</td></tr>`).join('')}</tbody></table></section>
    <p class="nota" style="margin-top:28px">${mesesBase ? `A base é a média ${mesesBase === 1 ? 'do último mês' : `dos últimos ${mesesBase} meses`} com lançamentos. Quando o que já está contratado passa da média, vale o contratado.` : 'Ainda não há meses anteriores com lançamentos, então a projeção usa só o que já está contratado.'} O mês atual considera apenas as contas em aberto. Impostos são estimados pelo regime da empresa.</p>`;
  }
  TELAS.projecoes = () => `<div class="filtros" style="gap:20px 40px;margin-bottom:36px"><div class="chips" role="group" aria-label="Cenário">${CENARIOS.map(([n, r, d], i) => `<button data-act="cenario" data-i="${i}" aria-pressed="${varR === r && varD === d}">${n}</button>`).join('')}</div>
    ${[['varR', 'Receitas', varR], ['varD', 'Custos e despesas', varD]].map(([id, t, v]) => `<label class="c" style="flex:1 1 200px;max-width:280px"><span>${t} <output id="${id}O">${v > 0 ? '+' : ''}${pct(v, 0)}</output></span><input type="range" id="${id}" min="-50" max="50" step="5" value="${Math.round(v * 100)}"></label>`).join('')}</div><div id="proj">${corpoProj()}</div>`;

  TELAS.fechamento = () => {
    const f = E.fechamentos[mk], d = f || c.dre(mk), a = E.fechamentos[C.somaMes(mk, -1)] || c.dre(C.somaMes(mk, -1)), passou = mk < E.hoje.slice(0, 7), doMes = E.titulos.filter(t => t.competencia === mk);
    if (!doMes.length && !f) return `<div class="vazio"><p>Não há contas na competência de ${nomeMes(mk)}. Escolha outro mês ou lance uma conta.</p><button class="btn escreve" data-act="conta">Nova conta</button></div>`;
    const v = (x, sinal) => (sinal && x ? '− ' : '') + brl(x), lin = (rot, k, o = {}) => `<div class="${o.c || ''}"><span>${rot}${o.sub ? `<small>${o.sub}</small>` : ''}</span><span class="${d[k] < 0 ? 'neg' : ''}">${v(d[k], o.menos)}</span><span class="ant fraco">${v(a[k], o.menos)}</span></div>`;
    const marg = k => (d.receita ? `${pct(d[k] / d.receita)} da receita` : '');
    const pend = [], zero = doMes.filter(t => t.tributo && !t.valor), falta = c.tributos(mk).filter(x => !x.titulo), venc = doMes.filter(t => !t.pago_em && t.vencimento < E.hoje);
    if (falta.length) pend.push([`Guias ainda não lançadas: ${falta.map(x => x.tributo).join(', ')}`, 'O resultado usa a estimativa', 'data-tab="fiscal"', 'Ver guias']);
    if (zero.length) pend.push([`Guias sem valor: ${zero.map(t => t.tributo).join(', ')}`, 'Informe o valor calculado pelo contador', 'data-tab="fiscal"', 'Informar']);
    if (venc.length) pend.push([`${plural(venc.length, 'conta vencida', 'contas vencidas')} sem baixa`, brl(soma(venc)), 'data-act="atrasadas"', 'Ver contas']);
    return `${f ? `<p class="nota">Mês fechado por ${esc(f.por)} em ${new Date(f.em).toLocaleDateString('pt-BR')}. As contas desta competência estão travadas. <button class="link dono" data-act="reabrir">Reabrir mês</button></p>` : ''}
    <div class="dois" style="${f ? 'margin-top:36px' : ''}"><section style="flex:2"><div class="cab"><h2>Resultado do mês</h2><span class="mini fraco">ao lado, ${nomeMes(C.somaMes(mk, -1))}</span></div><div class="dre">
      ${lin('Vendas de produtos', 'vendas')}${lin('Prestação de serviços', 'servicos')}${lin('Receita bruta', 'receita', { c: 'r' })}${lin('Impostos sobre vendas', 'impVendas', { menos: 1 })}${lin('Receita líquida', 'liquida', { c: 'r' })}${lin('Custos diretos', 'custos', { menos: 1 })}
      ${lin('Lucro bruto', 'bruto', { c: 'r', sub: marg('bruto') })}${lin('Despesas', 'despesas', { menos: 1 })}${d.outras || a.outras ? lin('Outras receitas', 'outras') : ''}${lin('Resultado operacional (EBITDA)', 'ebitda', { c: 'r', sub: marg('ebitda') })}${lin('Resultado financeiro', 'financeiro')}${lin('IRPJ e CSLL', 'impLucro', { menos: 1, sub: E.empresa.regime !== 'simples' ? 'do trimestre inteiro, em março, junho, setembro e dezembro' : '' })}${lin('Lucro líquido', 'lucro', { c: 'fim r', sub: marg('lucro') })}</div>
      ${!f && d.estimado ? `<p class="mini fraco" style="margin-top:12px">Inclui ${brl(d.estimado)} de impostos estimados.</p>` : ''}</section>
    ${f ? '' : `<section><h2 style="margin-bottom:16px">Antes de fechar</h2>${pend.length ? `<ul class="linhas">${pend.map(([t, s, ir, b]) => `<li><div class="d">${t}<small>${s}</small></div><button class="link" ${ir}>${b}</button></li>`).join('')}</ul>` : '<p class="fraco">Tudo conferido: guias lançadas e nenhuma conta vencida sem baixa.</p>'}
      ${passou ? '<button class="btn forte escreve" style="margin-top:20px" data-act="fecharMes">Fechar mês</button><p class="mini fraco" style="margin-top:12px">Fechar trava as contas desta competência. Pagamentos posteriores continuam liberados, e só o dono pode reabrir.</p>' : `<p class="nota" style="margin-top:20px">Este mês pode ser fechado a partir de ${dBR(C.somaMes(mk, 1) + '-01')}.</p>`}</section>`}</div>`;
  };

  TELAS.fiscal = () => {
    const l = c.tributos(mk).sort((a, b) => a.vencimento.localeCompare(b.vencimento)), falta = l.filter(x => !x.titulo), s = E.empresa.regime === 'simples' && c.simples(mk), notas = E.notas.filter(n => n.emissao.slice(0, 7) === mk), fechado = E.fechamentos[mk];
    const cfg = E.empresa.config;
    return `<section><div class="cab"><h2>Guias da competência</h2>${falta.length && !fechado ? `<button class="btn forte menor escreve" data-act="guias">Lançar ${plural(falta.length, 'guia estimada', 'guias estimadas')}</button>` : ''}</div>
    ${l.length ? `<ul class="linhas">${l.map(x => (x.titulo ? linhaConta(x.titulo) : `<li class="conta"><div class="d">${x.tributo}<small>Vence ${dBR(x.vencimento)} &nbsp;<span class="tag alerta">${x.valor == null ? 'Informe ao lançar' : 'Estimativa'}</span></small></div><div class="v">${x.valor == null ? '<span class="fraco">sem estimativa</span>' : brl(x.valor)}</div><div class="op"></div></li>`)).join('')}</ul>` : `<p class="vazio">Sem faturamento nem folha em ${nomeMes(mk)}. As guias aparecem quando você lança receitas nesta competência${cfg.salarios || cfg.prolabore ? '' : ' ou informa a folha na tela Empresa'}.</p>`}</section>
    ${s ? `<section class="bloco"><h2>Simples Nacional</h2><ul class="linhas"><li><span class="d">Faturamento dos 12 meses anteriores<small>Base da alíquota. Complete os meses sem lançamento na tela Empresa</small></span><span class="v">${brl(s.rbt12)}</span><div class="barra"><i style="width:${Math.min(100, s.rbt12 / 48000)}%"></i></div><small class="fraco">${pct(s.rbt12 / 4.8e6)} do limite de R$ 4,8 milhões</small></li>
      <li><span class="d">Alíquota sobre produtos<small>Anexo ${s.anexoVendas}</small></span><span class="v">${pct(s.aliqVendas, 2)}</span></li><li><span class="d">Alíquota sobre serviços<small>Anexo ${s.anexoServicos}${cfg.anexo_servicos === 'R' ? `, pelo fator R de ${pct(s.fatorR)} (a partir de 28% vale o Anexo III)` : ''}</small></span><span class="v">${pct(s.aliqServicos, 2)}</span></li></ul></section>` : ''}
    <section class="bloco"><div class="cab"><h2>Notas do mês</h2></div>${notas.length ? `<ul class="linhas">${notas.map(n => `<li class="conta"><div class="d">NF ${esc(n.numero)} <span class="fraco">${esc(n.contato)}</span><small>${n.tipo === 'saida' ? 'Venda' : 'Compra'} em ${dBR(n.emissao)}${n.impostos.icms ? `, ICMS ${brl(n.impostos.icms)}` : ''}</small></div><div class="v ${n.tipo === 'saida' ? 'pos' : ''}">${n.tipo === 'saida' ? '+' : '−'} ${brl(n.valor)}</div><div class="op"><button class="link perigo escreve" data-act="excluirNota" data-id="${n.id}">Excluir</button></div></li>`).join('')}</ul>` : '<div class="vazio"><p>Nenhuma nota neste mês. Envie os XMLs de NF-e de compra e de venda: cada um vira conta a pagar ou a receber, com os vencimentos das parcelas.</p></div>'}</section>
    <div class="bloco nota"><p><b>Os valores são estimativas para planejar.</b> A apuração oficial é do contador. ${{ simples: 'O cálculo não separa receitas com substituição tributária, exportação ou retenção, nem a opção de pagar CBS e IBS fora do DAS.', presumido: 'Presunção usada: 8% e 12% para produtos, 32% para serviços, com o acréscimo de 10% da LC 224/2025 acima de R$ 1,25 milhão por trimestre, que está em discussão na Justiça. ICMS só com notas importadas, sem substituição tributária.', real: 'IRPJ e CSLL saem do resultado do trimestre, sem adições, exclusões ou prejuízo de anos anteriores. ICMS só com notas importadas, sem substituição tributária.' }[E.empresa.regime]}${mk >= '2027-01' && E.empresa.regime !== 'simples' ? ' Em 2027, CBS de 10,4% e IBS de 0,1% são calculados por fora do preço, com crédito cheio nas compras: fornecedor do Simples pode gerar crédito menor.' : ''}</p></div>`;
  };

  TELAS.empresa = () => {
    const e = E.empresa, g = e.config, atual = E.hoje.slice(0, 7);
    return `<form id="formEmpresa" class="pagina dono" novalidate><h2 style="margin-bottom:16px">Dados e impostos</h2><div class="campos">${campo('Nome', 'nome', e.nome)}${campo('CNPJ', 'cnpj', cnpjBR(e.cnpj))}${escolha('Regime tributário', 'regime', Object.entries(REGIME), e.regime)}${campo('Início das atividades', 'inicio', g.inicio || '', { tipo: 'month', dica: 'Só se tiver menos de 12 meses' })}</div>
      <div class="campos" data-regime="simples" style="margin-top:16px">${escolha('Produtos', 'anexo_vendas', [['I', 'Comércio (Anexo I)'], ['II', 'Indústria (Anexo II)']], g.anexo_vendas)}${escolha('Serviços', 'anexo_servicos', [['III', 'Anexo III'], ['IV', 'Anexo IV'], ['V', 'Anexo V'], ['R', 'Anexo III ou V, pelo fator R']], g.anexo_servicos)}</div>
      <div class="campos" data-regime="presumido real" style="margin-top:16px">${campo('ISS (%)', 'iss', String(g.iss ?? 5).replace('.', ','), { extra: 'inputmode="decimal"', dica: 'Definido pela prefeitura' })}${campo('Dia do ISS', 'dia_iss', g.dia_iss || 10, { tipo: 'number', extra: 'min="1" max="28"' })}${campo('Dia do ICMS', 'dia_icms', g.dia_icms || 20, { tipo: 'number', extra: 'min="1" max="28"', dica: 'Definido pelo estado' })}</div>
      <h2 style="margin:40px 0 16px">Folha e caixa</h2><div class="campos" id="folha">${campo('Salários por mês (bruto)', 'salarios', din(g.salarios), { dinheiro: 1 })}${campo('Pró-labore por mês', 'prolabore', din(g.prolabore), { dinheiro: 1 })}${campo('INSS sobre salários (%)', 'encargos', String(g.encargos ?? 27.8).replace('.', ','), { extra: 'inputmode="decimal"', dica: 'Empresa, RAT e terceiros' })}${campo('Saldo em conta', 'saldo_inicial', din(g.saldo_inicial), { dinheiro: 1 })}${campo('No fim do dia', 'saldo_data', g.saldo_data, { tipo: 'date', extra: `max="${E.hoje}"`, dica: 'O caixa soma as baixas depois dessa data' })}</div>
      <div data-regime="simples"><h2 style="margin:40px 0 6px">Faturamento antes do Finanback</h2><p class="fraco" style="margin-bottom:16px">Preencha os meses que não foram lançados aqui. O valor informado substitui os lançamentos do mês no cálculo da alíquota.</p><div class="meses">${Array.from({ length: 12 }, (_, i) => C.somaMes(atual, i - 12)).map(m => campo(maius(nomeMes(m, { month: 'short', year: '2-digit' })), 'h_' + m, din(g.historico?.[m]), { dinheiro: 1 })).join('')}</div></div>
      <p class="erro" role="alert" hidden></p><div class="botoes"><button class="btn forte">Salvar alterações</button></div></form>
    ${E.eu.papel !== 'dono' ? `<section><h2 style="margin-bottom:12px">${esc(e.nome)}</h2><p>CNPJ ${cnpjBR(e.cnpj)}, ${REGIME[e.regime]}</p><p class="fraco">Só o dono altera os dados da empresa e a equipe.</p></section>` : ''}
    <section class="bloco"><div class="cab"><h2>Equipe</h2><button class="btn menor dono" data-act="convidar">Convidar pessoa</button></div><ul class="linhas">${E.membros.map(m => `<li><div class="d">${esc(m.nome)}${m.user_id === E.eu.id ? ' <span class="fraco">(você)</span>' : ''}<small>${esc(m.email)}</small></div><div class="v">${m.user_id === E.eu.id || E.eu.papel !== 'dono' ? PAPEL[m.papel] : `<select data-papel="${m.user_id}" aria-label="Permissão de ${esc(m.nome)}" style="width:auto">${opcoes(Object.entries(PAPEL), m.papel)}</select> <button class="link perigo" data-act="remover" data-id="${m.user_id}">Remover</button>`}</div></li>`).join('')}
      ${E.convites.map(v => `<li><div class="d">${esc(v.email)}<small>Convite como ${PAPEL[v.papel].toLowerCase()}, vale até ${new Date(v.expira_em).toLocaleDateString('pt-BR')}</small></div><button class="link perigo" data-act="cancelarConvite" data-id="${v.id}">Cancelar</button></li>`).join('')}</ul></section>
    <section class="bloco"><h2>Tutorial</h2><div class="chips"><button class="btn menor" data-act="verTour">Ver de novo</button>${E.eu.guia.passos_ocultos && E.eu.papel !== 'leitura' ? '<button class="btn menor" data-act="mostrarPassos">Mostrar primeiros passos</button>' : ''}</div></section>
    <section class="bloco"><h2>Histórico de alterações</h2><ul class="linhas">${E.auditoria.map(a => `<li><div class="d">${esc(a.texto)}<small>${esc(a.por)}, ${new Date(a.em).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</small></div></li>`).join('')}</ul></section>
    <section class="bloco dono"><h2>Excluir empresa</h2><p class="fraco" style="margin-bottom:14px">Apaga contas, notas, comprovantes, fechamentos e a equipe. Não dá para desfazer.</p><button class="btn perigo" data-act="excluirEmpresa">Excluir empresa</button></section>`;
  };
  function camposRegime() { const f = $('#formEmpresa'); f.querySelectorAll('[data-regime]').forEach(d => (d.hidden = !d.dataset.regime.includes(f.regime.value))); }

  // ---------- formulários ----------
  const valorOu = (v, nome) => { if (!String(v ?? '').trim()) return 0; const n = num(v); if (isNaN(n)) throw new Error(`Confira o valor de ${nome}.`); return n; };
  function formConta(id, tipoNovo = 'pagar') {
    const t = id ? E.titulos.find(x => x.id === id) : null, tipo = t?.tipo || tipoNovo, cats = tp => Object.keys(C.CATEGORIAS).filter(k => C.CATEGORIAS[k][0] === tp);
    const centros = [...new Set(E.titulos.map(x => x.centro).filter(Boolean))], contatos = [...new Set(E.titulos.map(x => x.contato).filter(Boolean))], venc = t?.vencimento || E.hoje;
    dialogo(t ? 'Editar conta' : 'Nova conta', `<div class="campos">${escolha('Tipo', 'tipo', [['pagar', 'A pagar'], ['receber', 'A receber']], tipo)}${campo('Valor', 'valor', din(t?.valor), { dinheiro: 1 })}${campo('Descrição', 'descricao', t?.descricao, { todo: 1 })}
      ${escolha('Categoria', 'categoria', cats(tipo), t?.categoria || (tipo === 'pagar' ? 'Outras despesas' : ''))}<label class="c" id="cTributo">Guia<select name="tributo"></select></label>${campo('Cliente ou fornecedor', 'contato', t?.contato, { extra: 'list="lContatos"' })}${campo('Centro de custo', 'centro', t?.centro, { extra: 'list="lCentros"', dica: 'Projeto, filial ou área' })}
      ${campo('Vencimento', 'vencimento', venc, { tipo: 'date' })}${campo('Competência', 'competencia', t?.competencia || (mk <= E.hoje.slice(0, 7) ? mk : venc.slice(0, 7)), { tipo: 'month', dica: 'Mês a que a conta pertence' })}${t ? '' : campo('Repetir por quantos meses', 'repetir', 1, { tipo: 'number', extra: 'min="1" max="36"' })}</div>
      <datalist id="lContatos">${opcoes(contatos)}</datalist><datalist id="lCentros">${opcoes(centros)}</datalist>`, t ? 'Salvar alterações' : 'Lançar conta', async d => {
      await enviar('salvarTitulo', { ...d, id, valor: valorOu(d.valor, 'valor') }); return t ? 'Conta salva' : 'Conta lançada';
    });
    const f = $('#dlgForm'), guia = () => { const l = Object.keys(C.TRIBUTOS).filter(k => C.TRIBUTOS[k] === f.categoria.value); $('#cTributo').hidden = !l.length; f.tributo.innerHTML = opcoes([['', 'Nenhuma'], ...l], t?.tributo || ''); };
    f.tipo.onchange = () => { f.categoria.innerHTML = opcoes(cats(f.tipo.value)); guia(); }; f.categoria.onchange = guia; guia(); f.valor.focus();
  }
  const base64 = arq => new Promise((ok, ruim) => { const r = new FileReader(); r.onload = () => ok(r.result.split(',')[1] || ''); r.onerror = () => ruim(new Error('Não foi possível ler o arquivo.')); r.readAsDataURL(arq); });

  /** Lê o XML de uma NF-e autorizada. Lança erro com o motivo quando a nota não pode virar conta. */
  function lerNFe(xml, cnpj) {
    const doc = new DOMParser().parseFromString(xml, 'application/xml'), pega = (el, tag) => el?.getElementsByTagNameNS('*', tag)[0], tx = (el, tag) => pega(el, tag)?.textContent.trim() || '';
    const inf = pega(doc, 'infNFe'); if (pega(doc, 'parsererror') || !inf) throw new Error('não é um XML de NF-e');
    if (!['100', '150'].includes(tx(pega(doc, 'infProt'), 'cStat'))) throw new Error('sem autorização da SEFAZ no arquivo');
    if (tx(inf, 'finNFe') === '4') throw new Error('é nota de devolução; lance à mão');
    if (tx(inf, 'tpAmb') === '2') throw new Error('é nota de teste (homologação)');
    const emit = pega(inf, 'emit'), dest = pega(inf, 'dest'), raiz = cnpj.slice(0, 8), e = tx(emit, 'CNPJ').slice(0, 8) === raiz, d = tx(dest, 'CNPJ').slice(0, 8) === raiz;
    if (e === d) throw new Error(e ? 'é transferência entre unidades da empresa' : 'não é desta empresa (CNPJ diferente)');
    if (e && tx(inf, 'tpNF') === '0') throw new Error('é nota de entrada emitida pela própria empresa; lance à mão');
    const tot = pega(inf, 'total'), icms = pega(tot, 'ICMSTot'), rt = pega(tot, 'IBSCBSTot'), outro = e ? dest : emit, n = (el, t) => Number(tx(el, t)) || 0, emissao = (tx(inf, 'dhEmi') || tx(inf, 'dEmi')).slice(0, 10);
    return { chave: (inf.getAttribute('Id') || '').replace(/^NFe/, ''), numero: tx(inf, 'nNF'), tipo: e ? 'saida' : 'entrada', contato: tx(outro, 'xNome') || 'Consumidor', contato_doc: tx(outro, 'CNPJ') || tx(outro, 'CPF'), emissao, valor: n(tot, 'vNFTot') || n(icms, 'vNF'),
      impostos: { icms: n(icms, 'vICMS'), ipi: n(icms, 'vIPI'), pis: n(icms, 'vPIS'), cofins: n(icms, 'vCOFINS'), cbs: n(rt, 'vCBS'), ibs: n(rt, 'vIBS') },
      parcelas: [...inf.getElementsByTagNameNS('*', 'dup')].map(p => ({ vencimento: tx(p, 'dVenc') || emissao, valor: n(p, 'vDup') })).filter(p => p.valor > 0), categoria: e ? 'Vendas de produtos' : 'Mercadorias e insumos' };
  }
  function formXML() {
    let notas = [];
    dialogo('Importar notas (XML)', `<label class="c">Arquivos XML de NF-e<input type="file" id="xmls" accept=".xml,text/xml" multiple><small>Compra ou venda, até 100 por vez. Notas repetidas são ignoradas.</small></label><div id="xmlLista" style="margin-top:18px"></div>`, 'Importar', async () => {
      if (!notas.length) throw new Error('Escolha ao menos um XML válido.');
      document.querySelectorAll('[data-cat]').forEach(s => (notas[s.dataset.cat].categoria = s.value));
      const r = await enviar('importarNotas', { notas }); return `${plural(r.novas, 'nota importada', 'notas importadas')}${r.repetidas ? `, ${plural(r.repetidas, 'já existia', 'já existiam')}` : ''}`;
    });
    $('#xmls').onchange = async e => {
      notas = []; const ruins = [];
      for (const a of [...e.target.files].slice(0, 100)) try { notas.push(lerNFe(await a.text(), E.empresa.cnpj)); } catch (x) { ruins.push(`${a.name}: ${x.message}`); }
      const cats = tp => Object.keys(C.CATEGORIAS).filter(k => C.CATEGORIAS[k][0] === tp && !k.startsWith('Impostos'));
      $('#xmlLista').innerHTML = `<ul class="linhas">${notas.map((n, i) => `<li><div class="d">NF ${esc(n.numero)} <span class="fraco">${esc(n.contato)}</span><small>${n.tipo === 'saida' ? 'A receber' : 'A pagar'}, ${n.parcelas.length > 1 ? `${n.parcelas.length} parcelas` : 'à vista ou parcela única'}</small></div><div class="v">${brl(n.valor)}</div><select data-cat="${i}" aria-label="Categoria da nota ${esc(n.numero)}" style="grid-column:1/-1">${opcoes(cats(n.tipo === 'saida' ? 'receber' : 'pagar'), n.categoria)}</select></li>`).join('')}</ul>${ruins.length ? `<p class="erro">Não entram:<br>${ruins.map(esc).join('<br>')}</p>` : ''}`;
    };
  }

  // ---------- primeiro acesso ----------
  function primeirosPassos() {
    if (E.eu.papel === 'leitura' || E.eu.guia.passos_ocultos) return '';
    const g = E.empresa.config, dono = E.eu.papel === 'dono', tem = f => E.titulos.some(f);
    const l = [
      ['Lance o que tem a receber', 'Contratos, vendas e mensalidades. Use "repetir" para os que voltam todo mês', tem(t => t.tipo === 'receber'), 'data-act="conta" data-tipo="receber"', 'Lançar'],
      ['Lance o que tem a pagar', 'Folha, aluguel, fornecedores. Ou importe os XMLs das compras em Controle', tem(t => t.tipo === 'pagar' && !t.tributo), 'data-act="conta" data-tipo="pagar"', 'Lançar'],
      dono && ['Informe a folha', E.empresa.regime === 'simples' ? 'E o faturamento dos últimos 12 meses: sem ele, a alíquota do Simples sai errada' : 'Base do FGTS e do INSS da empresa', !!(g.salarios || g.prolabore || Object.keys(g.historico || {}).length), 'data-act="irFolha"', 'Informar'],
      ['Lance as guias de imposto', 'O app estima pelo regime da empresa e coloca nas contas a pagar', tem(t => t.tributo), 'data-tab="fiscal"', 'Ver guias'],
      dono && ['Convide o financeiro ou o contador', 'Cada pessoa entra com a própria conta e permissão', E.membros.length + E.convites.length > 1, 'data-act="convidar"', 'Convidar'],
    ].filter(Boolean), feitos = l.filter(x => x[2]).length;
    return feitos === l.length ? '' : `<section class="bloco passos" id="passos"><div class="cab"><h2>Primeiros passos</h2><span class="mini fraco">${feitos} de ${l.length} feitos &nbsp;<button class="link" data-act="ocultarPassos">Ocultar</button></span></div><ul class="linhas">${l.map(([t, s, ok, ir, b]) => `<li class="${ok ? 'feito' : ''}"><div class="d">${t}${ok ? '' : `<small>${s}</small>`}</div>${ok ? '<span class="tag ok">Feito</span>' : `<button class="btn menor" ${ir}>${b}</button>`}</li>`).join('')}</ul></section>`;
  }
  // [permissões, tela, alvo, título, texto]
  const PASSOS_TOUR = [
    ['dfl', 'visao', null, 'Bem-vindo ao Finanback Empresas', 'Em um minuto você conhece as telas. Dá para sair agora e rever depois, na tela Empresa.'],
    ['dfl', 'visao', '.frase', 'O caixa em uma frase', 'Quanto a empresa tem hoje e com quanto termina o mês, contando tudo o que está marcado. Abaixo aparecem o saldo dos próximos 12 meses e o que precisa de atenção.'],
    ['df', 'controle', '#acoes [data-act=conta]', 'Contas a pagar e a receber', 'Lance cada conta com vencimento e competência, o mês a que ela pertence. Aluguel, folha e contratos podem se repetir por vários meses de uma vez.'],
    ['df', 'controle', '#acoes [data-act=xml]', 'Notas viram contas', 'Envie o XML da NF-e de compra ou de venda. O app cria as contas com os vencimentos das parcelas.'],
    ['l', 'controle', '.filtros', 'Contas a pagar e a receber', 'Filtre por tipo ou por atraso e busque por cliente, fornecedor ou categoria. Os comprovantes anexados podem ser baixados.'],
    ['dfl', 'projecoes', '.filtros', 'Teste antes de decidir', 'Escolha um cenário ou ajuste receitas e custos. O app mostra se o caixa fica negativo e em que mês.'],
    ['dfl', 'fiscal', '#tela section', 'Guias de imposto', 'O app estima as guias do mês e os vencimentos pelo regime da empresa. São valores para planejar: a apuração oficial é do contador.'],
    ['dfl', 'fechamento', '.lado [data-tab=fechamento]', 'Fechamento do mês', 'Quando o mês termina, confira da receita ao lucro e feche. As contas ficam travadas, e só o dono pode reabrir.'],
    ['d', 'empresa', '#folha', 'Folha e saldo', 'Informe os salários e confira o saldo em conta. No Simples, preencha logo abaixo o faturamento dos últimos 12 meses, que define a alíquota.'],
    ['d', 'empresa', '[data-act=convidar]', 'Traga a equipe', 'Convide o financeiro para lançar e pagar, e o contador só para consultar. Cada alteração fica no histórico com o nome de quem fez.'],
    ['df', 'visao', '#passos', 'Comece por aqui', 'Esta lista acompanha você até a empresa estar pronta. Comece pelo que tem a receber.'],
  ];
  function abrirTour() {
    if ($('#dlg').open || $('#tour').open) return;
    TOUR = PASSOS_TOUR.filter(p => p[0].includes(E.eu.papel[0]) && (p[2] !== '#passos' || primeirosPassos())); $('#tour').showModal(); passoTour(0);
  }
  function passoTour(i) {
    const [, tela, sel, titulo, texto] = TOUR[(tourI = i)], ult = i === TOUR.length - 1; if (tab !== tela) ir(tela);
    $('#tourPasso').textContent = i ? `${i} de ${TOUR.length - 1}` : ''; $('#tourTitulo').textContent = titulo; $('#tourTexto').textContent = texto;
    $('[data-act=tourVoltar]').hidden = !i; $('[data-act=tourPular]').hidden = ult; $('[data-act=tourPular]').textContent = i ? 'Sair do tutorial' : 'Agora não'; $('[data-act=tourProx]').textContent = !i ? 'Começar' : ult ? 'Concluir' : 'Próximo';
    const alvo = sel && $(sel);
    if (alvo && !alvo.closest('.lado')) { const r = alvo.getBoundingClientRect(); scrollBy(0, r.top - (innerWidth <= 820 ? 120 : Math.max(24, (innerHeight - r.height - 260) / 2))); }
    focarTour(); $('.balao').focus({ preventScroll: true });
  }
  function focarTour() {
    if (!$('#tour').open) return;
    const sel = TOUR[tourI][2], alvo = sel && $(sel), f = $('.foco'), b = $('.balao'); $('#tour').classList.toggle('solto', !alvo); f.style.cssText = b.style.cssText = ''; if (!alvo) return;
    const r = alvo.getBoundingClientRect(), base = innerWidth <= 820 ? innerHeight - b.offsetHeight - 24 : innerHeight - 12, y = r.top - 8, h = Math.min(r.height + 16, base - y), px = v => v + 'px';
    Object.assign(f.style, { left: px(r.left - 8), top: px(y), width: px(r.width + 16), height: px(h) });
    let top = y + h + 14; if (top + b.offsetHeight > innerHeight - 12) top = Math.max(12, Math.min(y - b.offsetHeight - 14, innerHeight - b.offsetHeight - 12));
    b.style.top = px(top); b.style.left = px(Math.max(12, Math.min(innerWidth - b.offsetWidth - 12, r.left - 8)));
  }
  function fecharTour() { $('#tour').close(); ir('visao'); if (!E.eu.guia.tour) enviar('guia', { tour: true }).catch(e => avisar(e.message, true)); }
  $('#tour').addEventListener('cancel', e => { e.preventDefault(); fecharTour(); });
  addEventListener('resize', focarTour);

  // ---------- ações ----------
  const T = id => E.titulos.find(t => t.id === id);
  const ACOES = {
    mes: b => { mk = C.somaMes(mk, Number(b.dataset.n)); desenhar(); },
    filtro: b => { filtro = b.dataset.f; desenhar(); },
    atrasadas: () => { filtro = 'atrasadas'; ir('controle'); },
    cenario: b => { [, varR, varD] = CENARIOS[b.dataset.i]; desenhar(); },
    conta: b => formConta(b.dataset.id, b.dataset.tipo), xml: formXML, fecharDlg: () => $('#dlg').close(),
    baixar: b => { const t = T(b.dataset.id), r = t.tipo === 'receber'; dialogo(`${r ? 'Receber' : 'Pagar'} ${t.descricao}`, `<div class="campos">${campo('Data', 'pago_em', E.hoje, { tipo: 'date', extra: `max="${E.hoje}"` })}${campo('Valor', 'valor_pago', din(t.valor), { dinheiro: 1, dica: 'Ajuste se houve juros ou desconto' })}</div>`, r ? 'Confirmar recebimento' : 'Confirmar pagamento', async d => { await enviar('baixar', { id: t.id, pago_em: d.pago_em, valor_pago: valorOu(d.valor_pago, 'valor') }); return r ? 'Recebimento confirmado' : 'Pagamento confirmado'; }); },
    desfazer: b => direto(b, 'baixar', { id: b.dataset.id, desfazer: true }, 'Baixa desfeita'),
    excluir: b => { const t = T(b.dataset.id); dialogo('Excluir conta', `<p>${esc(t.descricao)}, ${brl(t.valor)}. Não dá para desfazer.</p>${t.grupo_id ? '<p style="margin-top:14px"><label><input type="checkbox" name="seguintes" value="1"> Excluir também os próximos meses em aberto</label></p>' : ''}`, 'Excluir conta', async d => { await enviar('excluirTitulo', { id: t.id, seguintes: !!d.seguintes }); return 'Conta excluída'; }); },
    anexar: b => { const t = T(b.dataset.id); dialogo('Anexar comprovante', `<label class="c">${esc(t.descricao)}<input type="file" id="arq" accept="application/pdf,image/png,image/jpeg"><small>PDF, PNG ou JPG de até 2 MB</small></label>`, 'Anexar', async () => { const a = $('#arq').files[0]; if (!a) throw new Error('Escolha um arquivo.'); if (a.size > 2 * 1024 * 1024) throw new Error('O arquivo passa de 2 MB.'); await enviar('anexar', { id: t.id, nome: a.name, tipo: a.type, dados: await base64(a) }); return 'Comprovante anexado'; }); },
    guias: b => direto(b, 'gerarGuias', { mes: mk }, 'Guias lançadas nas contas a pagar'),
    excluirNota: b => { const n = E.notas.find(x => x.id === b.dataset.id); confirmar(`Excluir a NF ${n.numero}?`, 'As contas criadas por ela também são excluídas.', 'Excluir nota', async () => { await enviar('excluirNota', { id: n.id }); return 'Nota excluída'; }); },
    fecharMes: () => confirmar(`Fechar ${nomeMes(mk)}?`, `Lucro líquido de ${brl(c.dre(mk).lucro)}. As contas desta competência ficam travadas.`, 'Fechar mês', async () => { await enviar('fecharMes', { mes: mk }); return 'Mês fechado'; }),
    reabrir: () => confirmar(`Reabrir ${nomeMes(mk)}?`, 'A equipe volta a poder alterar as contas desta competência. A reabertura fica no histórico.', 'Reabrir mês', async () => { await enviar('reabrirMes', { mes: mk }); return 'Mês reaberto'; }),
    convidar: () => dialogo('Convidar pessoa', `<div class="campos">${campo('E-mail', 'email', '', { tipo: 'email', todo: 1 })}${escolha('Permissão', 'papel', [['financeiro', 'Financeiro: lança, paga e fecha o mês'], ['leitura', 'Só leitura: indicado para o contador'], ['dono', 'Dono: acesso total']], 'financeiro', { todo: 1 })}</div>`, 'Criar convite', async d => {
      const r = await enviar('convidar', d), url = `${location.origin}/empresa?convite=${r.token}`;
      dialogo('Convite criado', `<p>Envie este link para ${esc(r.email)}. Ele vale por 7 dias e só funciona com esse e-mail.</p><label class="c" style="margin-top:16px">Link do convite<input readonly id="linkConvite" value="${esc(url)}"></label>`, 'Copiar link', async () => { $('#linkConvite').select(); await navigator.clipboard.writeText(url).catch(() => { throw new Error('Copie o link selecionado manualmente.'); }); return 'Link copiado'; }); return false;
    }),
    cancelarConvite: b => direto(b, 'cancelarConvite', { id: b.dataset.id }, 'Convite cancelado'),
    remover: b => { const m = E.membros.find(x => x.user_id === b.dataset.id); confirmar(`Remover ${m.nome}?`, 'A pessoa perde o acesso à empresa na hora.', 'Remover', async () => { await enviar('removerMembro', { user_id: m.user_id }); return 'Pessoa removida'; }); },
    excluirEmpresa: () => dialogo('Excluir empresa', `<p style="margin-bottom:16px">Tudo será apagado para sempre. Para confirmar, digite <b>${esc(E.empresa.nome)}</b>.</p>${campo('Nome da empresa', 'nome')}`, 'Excluir para sempre', async d => { await enviar('excluirEmpresa', d); return 'Empresa excluída'; }),
    aceitar: async b => { if (await direto(b, 'aceitarConvite', { token: new URLSearchParams(location.search).get('convite') }, 'Você entrou na equipe')) history.replaceState(null, '', '/empresa'); },
    irFolha: () => { ir('empresa'); $('#formEmpresa').salarios.focus(); },
    ocultarPassos: b => direto(b, 'guia', { passos_ocultos: true }, 'Primeiros passos ocultos. Para rever, abra a tela Empresa'),
    mostrarPassos: async b => { if (await direto(b, 'guia', { passos_ocultos: false }, 'Primeiros passos de volta na Visão')) ir('visao'); },
    verTour: () => abrirTour(), tourPular: () => fecharTour(), tourVoltar: () => passoTour(tourI - 1), tourProx: () => (tourI === TOUR.length - 1 ? fecharTour() : passoTour(tourI + 1)),
    sair: async () => { await http('/api/auth', { acao: 'sair' }).catch(() => {}); location.replace('/'); },
  };
  async function direto(b, acao, dados, msg) { b.setAttribute('aria-busy', 'true'); try { await enviar(acao, dados); avisar(msg); return true; } catch (e) { avisar(e.message, true); } finally { b.removeAttribute('aria-busy'); } }
  function ir(t) { tab = t; desenhar(); scrollTo(0, 0); const n = $('.lado nav'), b = $('.lado nav [aria-current]'); n.scrollLeft = b.offsetLeft - n.offsetWidth / 2 + b.offsetWidth / 2; }

  document.addEventListener('click', e => { const b = e.target.closest('[data-act],[data-tab]'); if (!b) return; if (b.dataset.tab) ir(b.dataset.tab); else ACOES[b.dataset.act](b); });
  document.addEventListener('input', e => {
    if (e.target.id === 'busca') { busca = e.target.value; $('#lista').innerHTML = listaContas(); }
    if (e.target.id === 'varR' || e.target.id === 'varD') {
      varR = Number($('#varR').value) / 100; varD = Number($('#varD').value) / 100;
      for (const [k, v] of [['varR', varR], ['varD', varD]]) $(`#${k}O`).textContent = (v > 0 ? '+' : '') + pct(v, 0);
      document.querySelectorAll('[data-act=cenario]').forEach((b, i) => b.setAttribute('aria-pressed', varR === CENARIOS[i][1] && varD === CENARIOS[i][2]));
      $('#proj').innerHTML = corpoProj(); ligarGrafico($('.graf'));
    }
  });
  document.addEventListener('change', async e => {
    if (e.target.name === 'regime' && e.target.form.id === 'formEmpresa') camposRegime();
    if (e.target.dataset.papel) { if (!(await direto(e.target, 'mudarPapel', { user_id: e.target.dataset.papel, papel: e.target.value }, 'Permissão alterada'))) desenhar(); }
  });
  document.addEventListener('submit', async e => {
    const f = e.target; if (f.id !== 'formCriar' && f.id !== 'formEmpresa') return;
    e.preventDefault(); const er = f.querySelector('.erro'), b = e.submitter || f.querySelector('.forte'), d = Object.fromEntries(new FormData(f)); er.hidden = true; b.setAttribute('aria-busy', 'true');
    try {
      const config = { ...d, saldo_inicial: valorOu(d.saldo_inicial, 'saldo') };
      if (f.id === 'formEmpresa') {
        for (const [k, n] of [['salarios', 'salários'], ['prolabore', 'pró-labore'], ['iss', 'ISS'], ['encargos', 'INSS']]) config[k] = valorOu(d[k], n);
        config.historico = { ...E.empresa.config.historico }; for (const k in d) if (k.startsWith('h_')) { if (d[k].trim()) config.historico[k.slice(2)] = valorOu(d[k], 'faturamento'); else delete config.historico[k.slice(2)]; }
      }
      const criando = f.id === 'formCriar'; await enviar(criando ? 'criarEmpresa' : 'salvarEmpresa', { nome: d.nome, cnpj: d.cnpj, regime: d.regime, config }); avisar(criando ? 'Empresa cadastrada' : 'Alterações salvas');
    } catch (x) { er.textContent = x.message; er.hidden = false; } finally { b.removeAttribute('aria-busy'); }
  });

  http('/api/empresa').then(receber).catch(e => { $('#carregando').textContent = e.message; });
})();
