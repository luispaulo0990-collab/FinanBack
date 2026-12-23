

const n = v => (v == null ? null : Number(v));

/** Lê todos os dados do usuário no formato que o app usa. */
export async function lerEstado(tx) {
  const q = (t, p) => tx.query(t, p);
  const [cfg, cats, recs, pagos, lanc, cartoes, compras, faturas, regras, objetivos, aportes, metas] = await Promise.all([
    q(`select chave, valor from config`),
    q(`select nome from categorias order by ordem, nome`),
    q(`select id, tipo, descricao, valor, categoria, dia, inicio, fim from recorrentes order by criado_em`),
    q(`select mes, recorrente_id, to_char(pago_em, 'YYYY-MM-DD') as pago_em from pagos`),
    q(`select id, tipo, descricao, valor, categoria, to_char(data, 'YYYY-MM-DD') as data, origem, hash from lancamentos order by data desc, criado_em desc`),
    q(`select id, nome, limite, dia_fechamento, dia_vencimento from cartoes order by criado_em`),
    q(`select id, cartao_id, descricao, valor_total, parcelas, to_char(data, 'YYYY-MM-DD') as data, primeira_fatura, categoria, origem, hash from compras_cartao order by data desc, criado_em desc`),
    q(`select cartao_id, mes, valor, to_char(pago_em, 'YYYY-MM-DD') as pago_em from faturas_pagas`),
    q(`select termo, categoria from regras_categoria order by length(termo) desc`),
    q(`select id, tipo, nome, valor_alvo, valor_inicial, aporte_mensal, prazo, inicio, preco_ref, to_char(concluido_em, 'YYYY-MM-DD') as concluido_em from objetivos order by criado_em`),
    q(`select objetivo_id, mes, valor from aportes order by mes`),
    q(`select id, nome, valor, categoria, palavras from metas_gasto order by criado_em`),
  ]);
  const config = Object.fromEntries(cfg.map(r => [r.chave, r.valor]));
  const pg = {};
  pagos.forEach(p => { (pg[p.mes.trim()] ||= {})[p.recorrente_id] = p.pago_em || true; });
  const fp = {};
  faturas.forEach(f => { (fp[f.cartao_id] ||= {})[f.mes.trim()] = { valor: n(f.valor), pago_em: f.pago_em }; });
  return {
    onboarding: config.onboarding || {},
    fechamentos: config.fechamentos || {},
    metaPct: config.metaPct ?? 10,
    metaFixo: config.metaFixo ?? null,
    orcamentos: config.orcamentos || {},
    categorias: cats.map(c => c.nome),
    recorrentes: recs.map(r => ({ ...r, valor: n(r.valor), inicio: r.inicio.trim(), fim: r.fim ? r.fim.trim() : null })),
    pagos: pg,
    lancamentos: lanc.map(l => ({ ...l, valor: n(l.valor) })),
    cartoes: cartoes.map(c => ({ ...c, limite: n(c.limite) })),
    compras: compras.map(c => ({ ...c, valor_total: n(c.valor_total), primeira_fatura: c.primeira_fatura.trim() })),
    faturasPagas: fp,
    regras,
    objetivos: objetivos.map(o => ({ ...o, valor_alvo: n(o.valor_alvo), valor_inicial: n(o.valor_inicial), aporte_mensal: n(o.aporte_mensal), prazo: o.prazo ? o.prazo.trim() : null, inicio: o.inicio.trim() })),
    aportes: aportes.map(a => ({ ...a, mes: a.mes.trim(), valor: n(a.valor) })),
    metasGasto: metas.map(m => ({ ...m, valor: n(m.valor) })),
  };
}
