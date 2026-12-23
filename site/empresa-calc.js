// Contas do Finanback Empresas: DRE, estimativa de impostos, vencimentos e projeção de caixa.
// Usado pela tela e pelo servidor (que tira a "foto" do mês no fechamento). Só funções puras.
globalThis.EmpresaCalc = (() => {
  // nome → [tipo, grupo do DRE, dá crédito de PIS/COFINS/CBS]
  const CATEGORIAS = {
    'Vendas de produtos': ['receber', 'vendas'], 'Prestação de serviços': ['receber', 'servicos'], 'Outras receitas': ['receber', 'outras'],
    'Rendimentos financeiros': ['receber', 'finReceita'], 'Empréstimos e aportes': ['receber', 'fora'],
    'Mercadorias e insumos': ['pagar', 'custo', 1], 'Mão de obra direta': ['pagar', 'custo'], 'Frete e logística': ['pagar', 'custo', 1],
    'Serviços de terceiros': ['pagar', 'despesa', 1], 'Salários e pró-labore': ['pagar', 'despesa'], 'Encargos da folha': ['pagar', 'despesa'],
    'Aluguel e condomínio': ['pagar', 'despesa', 1], 'Energia, água e internet': ['pagar', 'despesa', 1], 'Software e assinaturas': ['pagar', 'despesa', 1],
    'Marketing e vendas': ['pagar', 'despesa', 1], 'Contabilidade e jurídico': ['pagar', 'despesa', 1], 'Manutenção': ['pagar', 'despesa', 1],
    'Viagens e veículos': ['pagar', 'despesa'], 'Outras despesas': ['pagar', 'despesa'], 'Juros e tarifas': ['pagar', 'finDespesa'],
    'Impostos sobre vendas': ['pagar', 'impVendas'], 'Impostos sobre o lucro': ['pagar', 'impLucro'],
    'Investimentos': ['pagar', 'fora'], 'Pagamento de empréstimos': ['pagar', 'fora'], 'Distribuição de lucros': ['pagar', 'fora'],
  };
  const grupo = c => CATEGORIAS[c]?.[1] || 'despesa';
  const TRIBUTOS = {
    DAS: 'Impostos sobre vendas', ICMS: 'Impostos sobre vendas', ISS: 'Impostos sobre vendas', IPI: 'Impostos sobre vendas', PIS: 'Impostos sobre vendas',
    COFINS: 'Impostos sobre vendas', CBS: 'Impostos sobre vendas', IBS: 'Impostos sobre vendas', IRPJ: 'Impostos sobre o lucro', CSLL: 'Impostos sobre o lucro',
    FGTS: 'Encargos da folha', INSS: 'Encargos da folha',
  };

  // ---------- datas ----------
  const p2 = n => String(n).padStart(2, '0');
  const iso = d => `${d.getUTCFullYear()}-${p2(d.getUTCMonth() + 1)}-${p2(d.getUTCDate())}`;
  const utc = (y, m, d) => new Date(Date.UTC(y, m - 1, d));
  function somaMes(mk, n) { const [y, m] = mk.split('-').map(Number); return iso(utc(y, m + n, 1)).slice(0, 7); }
  function difMes(a, b) { const [y, m] = a.split('-').map(Number), [z, n] = b.split('-').map(Number); return (z - y) * 12 + n - m; }
  /** Data no mês, limitada ao último dia (31 em fevereiro vira 28 ou 29). */
  function dataNoMes(mk, dia) { const [y, m] = mk.split('-').map(Number); return `${mk}-${p2(Math.min(dia, utc(y, m + 1, 0).getUTCDate()))}`; }

  function pascoa(y) {
    const a = y % 19, b = Math.floor(y / 100), c = y % 100, h = (19 * a + b - (b >> 2) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
    const l = (32 + 2 * (b % 4) + 2 * (c >> 2) - h - (c % 4)) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451), n = h + l - 7 * m + 114;
    return utc(y, Math.floor(n / 31), (n % 31) + 1);
  }
  const FIXOS = ['01-01', '04-21', '05-01', '09-07', '10-12', '11-02', '11-15', '11-20', '12-25'];
  function diaUtil(d) {
    if (d.getUTCDay() % 6 === 0 || FIXOS.includes(iso(d).slice(5))) return false;
    const dif = Math.round((d - pascoa(d.getUTCFullYear())) / 864e5);
    return ![-48, -47, -2, 60].includes(dif); // carnaval, sexta-feira santa, Corpus Christi
  }
  function util(d, passo) { while (!diaUtil(d)) d = new Date(+d + passo * 864e5); return iso(d); }
  function vencimento(tributo, mk, cfg = {}) {
    const [y, m] = mk.split('-').map(Number), prox = dia => utc(y, m + 1, dia);
    if (tributo === 'DAS') return util(prox(20), 1);
    if (tributo === 'ISS') return util(prox(cfg.dia_iss || 10), 1);
    if (tributo === 'ICMS') return util(prox(cfg.dia_icms || 20), 1);
    if (tributo === 'FGTS' || tributo === 'INSS') return util(prox(20), -1);
    if (tributo === 'PIS' || tributo === 'COFINS' || tributo === 'IPI') return util(prox(25), -1);
    return util(utc(y, m + 2, 0), -1); // IRPJ, CSLL, CBS e IBS: último dia útil do mês seguinte
  }

  // ---------- Simples Nacional (LC 123/2006; anexos de 2027 pela LC 214/2025) ----------
  const TETOS = [180e3, 360e3, 720e3, 1.8e6, 3.6e6, 4.8e6];
  const ANEXOS = {
    I: [[4, 0], [7.3, 5940], [9.5, 13860], [10.7, 22500], [14.3, 87300], [19, 378000]],
    II: [[4.5, 0], [7.8, 5940], [10, 13860], [11.2, 22500], [14.7, 85500], [30, 720000]],
    III: [[6, 0], [11.2, 9360], [13.5, 17640], [16, 35640], [21, 125640], [33, 648000]],
    IV: [[4.5, 0], [9, 8100], [10.2, 12420], [14, 39780], [22, 183780], [33, 828000]],
    V: [[15.5, 0], [18, 4500], [19.5, 9900], [20.5, 17100], [23, 62100], [30.5, 540000]],
  };
  function aliquotaSimples(anexo, rbt12, ano) {
    let i = TETOS.findIndex(t => rbt12 <= t); if (i < 0) i = 5;
    let [aliq, ded] = ANEXOS[anexo][i];
    if (i === 5 && (ano === 2027 || ano === 2028)) aliq -= 0.1;
    return rbt12 > 0 ? (rbt12 * aliq / 100 - ded) / rbt12 : aliq / 100;
  }

  // ---------- base: o que foi lançado, com projeção opcional para meses futuros ----------
  const r2 = v => Math.round(v * 100) / 100;
  const soma = (l, f = x => x.valor) => l.reduce((a, x) => a + f(x), 0);
  const CBS = 0.104, IBS = 0.001; // 2027: Resolução do Senado 61/2026; o Senado revisa todo ano

  function criar(E, proj = null) {
    const cfg = E.empresa.config || {}, regime = E.empresa.regime, porMes = {};
    for (const t of E.titulos) (porMes[t.competencia] ||= []).push(t);
    const doGrupo = (mk, g) => soma((porMes[mk] || []).filter(t => grupo(t.categoria) === g));
    const memo = {};
    /** Soma por grupo no mês. Mês futuro com projeção usa o maior entre o já lançado e o projetado. */
    function base(mk) {
      if (memo[mk]) return memo[mk];
      const b = {};
      for (const g of ['vendas', 'servicos', 'outras', 'finReceita', 'custo', 'despesa', 'finDespesa']) b[g] = doGrupo(mk, g);
      b.credito = soma((porMes[mk] || []).filter(t => CATEGORIAS[t.categoria]?.[2]));
      b.encargosGuia = soma((porMes[mk] || []).filter(t => t.tributo && grupo(t.categoria) === 'despesa'));
      if (proj && mk > E.hoje.slice(0, 7)) for (const g of Object.keys(b)) b[g] = Math.max(b[g], proj[g] || 0);
      return (memo[mk] = b);
    }
    const bruta = mk => base(mk).vendas + base(mk).servicos;
    const faturado = mk => cfg.historico?.[mk] ?? bruta(mk);

    function rbt12(mk) {
      const n = cfg.inicio ? Math.min(12, Math.max(0, difMes(cfg.inicio, mk))) : 12;
      if (n === 0) return bruta(mk) * 12;
      let s = 0; for (let i = 1; i <= n; i++) s += faturado(somaMes(mk, -i));
      return s / n * 12;
    }
    const salarios = cfg.salarios || 0, prolabore = cfg.prolabore || 0;
    function simples(mk) {
      const r = rbt12(mk), ano = Number(mk.slice(0, 4)), b = base(mk);
      const fatorR = r > 0 ? (salarios * 1.08 + prolabore) * 12 / r : 0;
      const av = cfg.anexo_vendas || 'I', as = (cfg.anexo_servicos || 'III') === 'R' ? (fatorR >= 0.28 ? 'III' : 'V') : cfg.anexo_servicos || 'III';
      const av1 = aliquotaSimples(av, r, ano), as1 = aliquotaSimples(as, r, ano);
      return { rbt12: r, fatorR, anexoVendas: av, anexoServicos: as, aliqVendas: av1, aliqServicos: as1, das: b.vendas * av1 + b.servicos * as1 };
    }

    /** Imposto estimado da competência: [{ tributo, valor }]. valor null = o app não tem como estimar. */
    // semLucro deixa IRPJ e CSLL de fora: no lucro real eles dependem do DRE, que chama esta função.
    const memoImp = {};
    function impostos(mk, semLucro = false) {
      if (memoImp[mk + semLucro]) return memoImp[mk + semLucro];
      const out = [], add = (tributo, valor) => out.push({ tributo, valor: valor == null ? null : r2(Math.max(0, valor)), vencimento: vencimento(tributo, mk, cfg) });
      const b = base(mk), nova = mk >= '2027-01', fora = nova && regime !== 'simples' ? 1 + CBS + IBS : 1;
      const v = b.vendas / fora, s = b.servicos / fora; // CBS e IBS são cobrados por fora do preço
      let anexoIV = false;
      if (regime === 'simples') {
        const x = simples(mk); anexoIV = x.anexoServicos === 'IV' && b.servicos > 0;
        if (v + s > 0) add('DAS', x.das);
      } else {
        if (v > 0) {
          const notas = (E.notas || []).filter(n => n.emissao.slice(0, 7) === mk), icms = t => soma(notas.filter(n => n.tipo === t), n => n.impostos.icms || 0);
          add('ICMS', notas.some(n => n.tipo === 'saida') ? icms('saida') - icms('entrada') : null);
        }
        if (s > 0) add('ISS', s * (cfg.iss ?? 5) / 100);
        if (v + s > 0) {
          if (nova) { const liq = v + s - b.credito / fora; add('CBS', liq * CBS); add('IBS', liq * IBS); }
          else if (regime === 'presumido') { add('PIS', (v + s) * 0.0065); add('COFINS', (v + s) * 0.03); }
          else { add('PIS', (v + s - b.credito) * 0.0165); add('COFINS', (v + s - b.credito) * 0.076); }
        }
      }
      if (salarios > 0) add('FGTS', salarios * 0.08);
      if ((salarios || prolabore) && (regime !== 'simples' || anexoIV)) add('INSS', salarios * (cfg.encargos ?? 27.8) / 100 + prolabore * 0.2);
      if (!semLucro && regime !== 'simples' && Number(mk.slice(5)) % 3 === 0) {
        const tri = [-2, -1, 0].map(i => somaMes(mk, i));
        let bi, bc;
        if (regime === 'presumido') {
          const f = q => (q >= '2027-01' ? 1 + CBS + IBS : 1), V = soma(tri, q => base(q).vendas / f(q)), S = soma(tri, q => base(q).servicos / f(q));
          // LC 224/2025: +10% na presunção sobre o que passar de R$ 1,25 milhão no trimestre (CSLL desde abril de 2026).
          const extra = mk >= '2026-03' && V + S > 1.25e6 ? 1 + 0.1 * (V + S - 1.25e6) / (V + S) : 1;
          bi = (V * 0.08 + S * 0.32) * extra; bc = (V * 0.12 + S * 0.32) * (mk >= '2026-06' ? extra : 1);
          const o = soma(tri, q => base(q).outras + base(q).finReceita); bi += o; bc += o;
        } else bi = bc = Math.max(0, soma(tri, q => dre(q, true).antesIR));
        if (bi > 0) { add('IRPJ', bi * 0.15 + Math.max(0, bi - 60000) * 0.1); add('CSLL', bc * 0.09); }
      }
      return (memoImp[mk + semLucro] = out);
    }
    /** Guias já lançadas no mês + estimativa das que faltam. */
    function tributos(mk, semLucro) {
      const lanc = (porMes[mk] || []).filter(t => t.tributo), tem = new Set(lanc.map(t => t.tributo));
      const est = impostos(mk, semLucro);
      return [...lanc.map(t => ({ tributo: t.tributo, valor: t.valor, titulo: t, vencimento: t.vencimento })), ...est.filter(x => !tem.has(x.tributo))];
    }
    function dre(mk, semLucro) {
      const b = base(mk), trib = tributos(mk, semLucro);
      const est = cat => soma(trib.filter(x => !x.titulo && TRIBUTOS[x.tributo] === cat), x => x.valor || 0);
      const receita = b.vendas + b.servicos, impVendas = doGrupo(mk, 'impVendas') + est('Impostos sobre vendas');
      const liquida = receita - impVendas, bruto = liquida - b.custo, despesas = b.despesa + est('Encargos da folha');
      const ebitda = bruto - despesas + b.outras, financeiro = b.finReceita - b.finDespesa, antesIR = ebitda + financeiro;
      const impLucro = semLucro ? 0 : doGrupo(mk, 'impLucro') + est('Impostos sobre o lucro');
      const o = { vendas: b.vendas, servicos: b.servicos, receita, impVendas, liquida, custos: b.custo, bruto, despesas, outras: b.outras, ebitda, financeiro, antesIR, impLucro, lucro: antesIR - impLucro };
      for (const k in o) o[k] = r2(o[k]);
      o.estimado = r2(soma(trib.filter(x => !x.titulo), x => x.valor || 0));
      return o;
    }
    return { base, bruta, rbt12, simples, impostos, tributos, dre };
  }

  /** Caixa mês a mês. varR e varD: variação de receitas e despesas sobre a média recente (0.1 = +10%). */
  function projetar(E, { varR = 0, varD = 0, meses = 12 } = {}) {
    const atual = E.hoje.slice(0, 7), real = criar(E), usados = [];
    for (let i = 1; i <= 3; i++) { const mk = somaMes(atual, -i); if (E.titulos.some(t => t.competencia === mk && !t.tributo)) usados.push(mk); }
    const media = g => (usados.length ? soma(usados, mk => real.base(mk)[g]) / usados.length : 0), proj = {};
    for (const g of ['vendas', 'servicos', 'outras', 'finReceita']) proj[g] = media(g) * (1 + varR);
    for (const g of ['custo', 'finDespesa', 'credito']) proj[g] = media(g) * (1 + varD);
    proj.despesa = (media('despesa') - media('encargosGuia')) * (1 + varD); // FGTS e INSS entram pelas guias
    const c = criar(E, proj), abertos = E.titulos.filter(t => !t.pago_em);
    const recMedia = proj.vendas + proj.servicos + proj.outras + proj.finReceita, despMedia = proj.custo + proj.despesa + proj.finDespesa;
    let saldo = E.caixa; const linhas = [];
    for (let i = 0; i < meses; i++) {
      const mk = somaMes(atual, i), aqui = t => { const m = t.vencimento.slice(0, 7); return m === mk || (i === 0 && m < mk); };
      const ab = abertos.filter(aqui), s = f => soma(ab.filter(f)), fora = t => grupo(t.categoria) === 'fora';
      const recCerto = s(t => t.tipo === 'receber' && !fora(t)), despCerto = s(t => t.tipo === 'pagar' && !fora(t) && !t.tributo);
      const outrosMov = s(t => t.tipo === 'receber' && fora(t)) - s(t => t.tipo === 'pagar' && fora(t));
      const receitas = i ? Math.max(recCerto, recMedia) : recCerto, despesas = i ? Math.max(despCerto, despMedia) : despCerto;
      let impostos = s(t => t.tributo);
      for (let k = -2; k <= 0; k++) for (const x of c.tributos(somaMes(mk, k))) if (!x.titulo && x.vencimento.slice(0, 7) === mk && x.vencimento >= E.hoje) impostos += x.valor || 0;
      saldo += receitas - despesas - impostos + outrosMov;
      linhas.push({ mes: mk, receitas: r2(receitas), certo: r2(Math.min(recCerto, receitas)), despesas: r2(despesas), impostos: r2(impostos), outros: r2(outrosMov), saldo: r2(saldo) });
    }
    return { linhas, mesesBase: usados.length };
  }

  return { CATEGORIAS, TRIBUTOS, grupo, somaMes, difMes, dataNoMes, vencimento, aliquotaSimples, criar, projetar };
})();
