

const n = v => (v == null ? null : Number(v));

/** Lê todos os dados do usuário no formato que o app usa. */
export async function lerEstado(tx) {
  const q = (t, p) => tx.query(t, p);
  const [cfg, cats, recs, pagos, lanc, cartoes, compras, faturas, regras] = await Promise.all([
    q(`select chave, valor from config`),
    q(`select nome from categorias order by ordem, nome`),
    q(`select id, tipo, descricao, valor, categoria, dia, inicio, fim from recorrentes order by criado_em`),
    q(`select mes, recorrente_id from pagos`),
    q(`select id, tipo, descricao, valor, categoria, to_char(data, 'YYYY-MM-DD') as data, origem, hash from lancamentos order by data desc, criado_em desc`),
    q(`select id, nome, limite, dia_fechamento, dia_vencimento from cartoes order by criado_em`),
    q(`select id, cartao_id, descricao, valor_total, parcelas, to_char(data, 'YYYY-MM-DD') as data, primeira_fatura, categoria, origem, hash from compras_cartao order by data desc, criado_em desc`),
    q(`select cartao_id, mes, valor, to_char(pago_em, 'YYYY-MM-DD') as pago_em from faturas_pagas`),
    q(`select termo, categoria from regras_categoria order by length(termo) desc`),
  ]);
  const config = Object.fromEntries(cfg.map(r => [r.chave, r.valor]));
  const pg = {};
  pagos.forEach(p => { (pg[p.mes.trim()] ||= {})[p.recorrente_id] = true; });
  const fp = {};
  faturas.forEach(f => { (fp[f.cartao_id] ||= {})[f.mes.trim()] = { valor: n(f.valor), pago_em: f.pago_em }; });
  return {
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
  };
}
