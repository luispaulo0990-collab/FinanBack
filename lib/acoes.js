import crypto from 'node:crypto';
import { HttpError } from './db.js';
import { CATEGORIAS_PADRAO } from './schema.js';

const id = () => crypto.randomUUID();
const MES = /^\d{4}-(0[1-9]|1[0-2])$/;
const DATA = /^\d{4}-\d{2}-\d{2}$/;

export function texto(v, campo, max = 200) {
  const s = String(v ?? '').trim();
  if (!s) throw new HttpError(400, `Preencha o campo ${campo}.`);
  return s.slice(0, max);
}
export function valor(v, campo = 'valor', { permitirNegativo = false } = {}) {
  const x = Math.round(Number(v) * 100) / 100;
  if (!isFinite(x) || (permitirNegativo ? x === 0 : x <= 0)) throw new HttpError(400, `O ${campo} precisa ser um número maior que zero.`);
  return x;
}
export function mes(v, campo) { if (!MES.test(v || '')) throw new HttpError(400, `${campo} inválido (use AAAA-MM).`); return v; }
export function data(v) { if (!DATA.test(v || '')) throw new HttpError(400, 'Data inválida.'); return v; }
function dia(v) { const d = Math.trunc(Number(v)); if (!(d >= 1 && d <= 31)) throw new HttpError(400, 'O dia precisa estar entre 1 e 31.'); return d; }
function tipo(v) { if (v !== 'receita' && v !== 'despesa') throw new HttpError(400, 'Tipo inválido.'); return v; }
const cat = v => (v ? String(v).slice(0, 60) : 'Outros');

/** Chave usada para aprender a categoria de uma descrição. Igual à do app. */
export function chaveDescricao(desc) {
  return String(desc).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z\s]/g, ' ').split(/\s+/).filter(w => w.length > 1).slice(0, 3).join(' ');
}

async function aprender(q, descricao, categoria) {
  const termo = chaveDescricao(descricao);
  if (termo.length < 3 || !categoria) return;
  await q(`insert into regras_categoria (termo, categoria) values ($1, $2)
           on conflict (user_id, termo) do update set categoria = excluded.categoria`, [termo, categoria]);
}

async function setConfig(q, chave, v) {
  await q(`insert into config (chave, valor) values ($1, $2::jsonb)
           on conflict (user_id, chave) do update set valor = excluded.valor`, [chave, JSON.stringify(v)]);
}

/** Insere várias linhas de uma vez, ignorando as que já existem (mesmo hash). */
async function inserirLote(q, tabela, colunas, linhas) {
  let inseridos = 0;
  for (let i = 0; i < linhas.length; i += 300) {
    const parte = linhas.slice(i, i + 300), params = [];
    const values = parte.map(l => '(' + l.map(v => { params.push(v); return '$' + params.length; }).join(',') + ')').join(',');
    const r = await q(`insert into ${tabela} (${colunas.join(',')}) values ${values} on conflict (user_id, hash) do nothing returning id`, params);
    inseridos += r.length;
  }
  return inseridos;
}

export const acoes = {
  // ----- lançamentos -----
  async addLancamento(q, d) {
    const v = [d.id || id(), tipo(d.tipo), texto(d.descricao, 'descrição'), valor(d.valor), cat(d.categoria), data(d.data)];
    if (d.id) await q(`update lancamentos set tipo=$2, descricao=$3, valor=$4, categoria=$5, data=$6 where id=$1`, v);
    else await q(`insert into lancamentos (id, tipo, descricao, valor, categoria, data) values ($1,$2,$3,$4,$5,$6)`, v);
    return { id: v[0] };
  },
  async delLancamento(q, d) { await q(`delete from lancamentos where id = $1`, [d.id]); },
  async catLancamento(q, d) {
    const r = await q(`update lancamentos set categoria = $2 where id = $1 returning descricao`, [d.id, cat(d.categoria)]);
    if (r[0] && d.aprender) await aprender(q, r[0].descricao, d.categoria);
  },

  // ----- recorrentes -----
  async addRecorrente(q, d) {
    const ini = mes(d.inicio, 'Mês inicial'), fim = d.fim ? mes(d.fim, 'Mês final') : null;
    if (fim && fim < ini) throw new HttpError(400, 'O mês final precisa ser igual ou depois do mês inicial.');
    await q(`insert into recorrentes (id, tipo, descricao, valor, categoria, dia, inicio, fim) values ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [id(), tipo(d.tipo), texto(d.descricao, 'descrição'), valor(d.valor), cat(d.categoria), dia(d.dia), ini, fim]);
  },
  async delRecorrente(q, d) { await q(`delete from recorrentes where id = $1`, [d.id]); },
  async encerrarRecorrente(q, d) { await q(`update recorrentes set fim = $2 where id = $1`, [d.id, mes(d.fim, 'Mês final')]); },
  async togglePago(q, d) {
    const m = mes(d.mes, 'Mês');
    const r = await q(`delete from pagos where mes = $1 and recorrente_id = $2 returning mes`, [m, d.id]);
    if (!r.length) await q(`insert into pagos (mes, recorrente_id) values ($1, $2)`, [m, d.id]);
  },

  // ----- cartões -----
  async salvarCartao(q, d) {
    const v = [texto(d.nome, 'nome', 60), d.limite ? valor(d.limite, 'limite') : null, dia(d.dia_fechamento), dia(d.dia_vencimento)];
    if (d.id) await q(`update cartoes set nome=$2, limite=$3, dia_fechamento=$4, dia_vencimento=$5 where id=$1`, [d.id, ...v]);
    else await q(`insert into cartoes (id, nome, limite, dia_fechamento, dia_vencimento) values ($1,$2,$3,$4,$5)`, [id(), ...v]);
  },
  async delCartao(q, d) { await q(`delete from cartoes where id = $1`, [d.id]); },
  async addCompra(q, d) {
    const parcelas = Math.trunc(Number(d.parcelas) || 1);
    if (parcelas < 1 || parcelas > 72) throw new HttpError(400, 'Parcelas precisam estar entre 1 e 72.');
    const v = [d.id || id(), texto(d.cartao_id, 'cartão'), texto(d.descricao, 'descrição'), valor(d.valor_total, 'valor', { permitirNegativo: true }),
      parcelas, data(d.data), mes(d.primeira_fatura, 'Mês da fatura'), cat(d.categoria)];
    if (d.id) await q(`update compras_cartao set cartao_id=$2, descricao=$3, valor_total=$4, parcelas=$5, data=$6, primeira_fatura=$7, categoria=$8 where id=$1`, v);
    else await q(`insert into compras_cartao (id, cartao_id, descricao, valor_total, parcelas, data, primeira_fatura, categoria)
             values ($1,$2,$3,$4,$5,$6,$7,$8)`, v);
  },
  async delCompra(q, d) { await q(`delete from compras_cartao where id = $1`, [d.id]); },
  async catCompra(q, d) {
    const r = await q(`update compras_cartao set categoria = $2 where id = $1 returning descricao`, [d.id, cat(d.categoria)]);
    if (r[0] && d.aprender) await aprender(q, r[0].descricao, d.categoria);
  },
  async toggleFatura(q, d) {
    const m = mes(d.mes, 'Mês');
    const r = await q(`delete from faturas_pagas where cartao_id = $1 and mes = $2 returning mes`, [d.cartao_id, m]);
    if (!r.length) await q(`insert into faturas_pagas (cartao_id, mes, valor) values ($1, $2, $3)`, [d.cartao_id, m, Number(d.valor) || 0]);
  },

  // ----- fechamento do mês -----
  async marcarPagas(q, d) {
    const m = mes(d.mes, 'Mês');
    for (const i of (d.itens || []).slice(0, 200)) {
      if (i.tipo === 'fatura') await q(`insert into faturas_pagas (cartao_id, mes, valor) values ($1, $2, $3) on conflict do nothing`, [i.id, m, Number(i.valor) || 0]);
      else await q(`insert into pagos (mes, recorrente_id) values ($1, $2) on conflict do nothing`, [m, i.id]);
    }
  },
  /** Guarda a sobra do mês e para onde ela vai: 'proximo' mês, 'objetivo' ou 'nada'. */
  async fecharMes(q, d) {
    const m = mes(d.mes, 'Mês'), sobra = Math.round(Number(d.sobra) * 100) / 100;
    if (d.sobra == null || !isFinite(sobra)) throw new HttpError(400, 'Valor da sobra inválido.');
    if (!['proximo', 'objetivo', 'nada'].includes(d.destino)) throw new HttpError(400, 'Escolha para onde vai a sobra.');
    const f = { sobra, destino: d.destino, em: new Date().toISOString() };
    if (d.destino === 'objetivo') {
      const o = await q(`select nome from objetivos where id = $1`, [d.objetivo_id]);
      if (!o.length) throw new HttpError(400, 'Escolha um objetivo.');
      valor(sobra, 'valor da sobra');
      f.objetivo_id = d.objetivo_id;
    }
    // o "where" impede fechar duas vezes, mesmo com dois cliques ao mesmo tempo
    const r = await q(`insert into config (chave, valor) values ('fechamentos', $1::jsonb)
      on conflict (user_id, chave) do update set valor = config.valor || excluded.valor where not (config.valor ? $2::text) returning chave`, [JSON.stringify({ [m]: f }), m]);
    if (!r.length) throw new HttpError(409, 'Esse mês já está fechado.');
    if (f.objetivo_id) await q(`insert into aportes (objetivo_id, mes, valor) values ($1, $2, $3)
      on conflict (objetivo_id, mes) do update set valor = aportes.valor + excluded.valor`, [f.objetivo_id, m, sobra]);
  },
  async reabrirMes(q, d) {
    const m = mes(d.mes, 'Mês');
    const r = await q(`select valor -> $1::text as f from config where chave = 'fechamentos' for update`, [m]);
    const f = r[0]?.f;
    if (!f) return;
    if (f.objetivo_id) {
      await q(`update aportes set valor = valor - $3 where objetivo_id = $1 and mes = $2`, [f.objetivo_id, m, f.sobra]);
      await q(`delete from aportes where objetivo_id = $1 and mes = $2 and valor <= 0`, [f.objetivo_id, m]);
    }
    await q(`update config set valor = valor - $1::text where chave = 'fechamentos'`, [m]);
  },

  // ----- importação de extrato -----
  async importar(q, d) {
    const itens = Array.isArray(d.itens) ? d.itens.slice(0, 5000) : [];
    if (!itens.length) throw new HttpError(400, 'Nenhum item selecionado para importar.');
    let inseridos;
    if (d.destino === 'cartao') {
      const cartao = texto(d.cartao_id, 'cartão'), fatura = mes(d.fatura, 'Mês da fatura');
      inseridos = await inserirLote(q, 'compras_cartao',
        ['id', 'cartao_id', 'descricao', 'valor_total', 'parcelas', 'data', 'primeira_fatura', 'categoria', 'origem', 'hash'],
        itens.map(i => [id(), cartao, texto(i.descricao, 'descrição'), valor(i.valor, 'valor', { permitirNegativo: true }), 1, data(i.data), fatura, cat(i.categoria), 'importado', String(i.hash)]));
    } else {
      inseridos = await inserirLote(q, 'lancamentos',
        ['id', 'tipo', 'descricao', 'valor', 'categoria', 'data', 'origem', 'hash'],
        itens.map(i => [id(), tipo(i.tipo), texto(i.descricao, 'descrição'), valor(i.valor), cat(i.categoria), data(i.data), 'importado', String(i.hash)]));
    }
    for (const r of (d.regras || []).slice(0, 200)) await aprender(q, r.descricao, r.categoria);
    return { inseridos, ignorados: itens.length - inseridos };
  },

  // ----- metas, categorias, orçamento -----
  async setMeta(q, d) {
    await setConfig(q, 'metaPct', Math.min(100, Math.max(0, Number(d.pct) || 0)));
    await setConfig(q, 'metaFixo', d.fixo == null || d.fixo === '' ? null : valor(d.fixo, 'valor fixo'));
  },
  async addCategoria(q, d) {
    const nome = texto(d.nome, 'nome', 60);
    await q(`insert into categorias (nome, ordem) values ($1, (select coalesce(max(ordem),0)+1 from categorias)) on conflict do nothing`, [nome]);
  },
  async delCategoria(q, d) { await q(`delete from categorias where nome = $1`, [d.nome]); },
  async setOrcamentos(q, d) {
    const o = {};
    for (const [k, v] of Object.entries(d.orcamentos || {})) if (Number(v) > 0) o[k] = Math.round(Number(v) * 100) / 100;
    await setConfig(q, 'orcamentos', o);
  },
  async delRegra(q, d) { await q(`delete from regras_categoria where termo = $1`, [d.termo]); },

  // ----- tutorial de primeiro acesso (guardado por conta) -----
  async setOnboarding(q, d) {
    const r = await q(`select valor from config where chave = 'onboarding'`);
    const atual = (r[0] && r[0].valor) || {};
    const novo = { ...atual };
    if (['concluido', 'pulado', 'reiniciar'].includes(d.tour)) { novo.tour = d.tour === 'reiniciar' ? null : d.tour; novo.tour_em = new Date().toISOString(); }
    if (typeof d.checklist_oculto === 'boolean') novo.checklist_oculto = d.checklist_oculto;
    await setConfig(q, 'onboarding', novo);
  },

  // ----- objetivos: guardar dinheiro e comprar algo -----
  async salvarObjetivo(q, d) {
    const t = d.tipo === 'compra' ? 'compra' : 'reserva';
    const alvo = valor(d.valor_alvo, 'valor do objetivo');
    const inicial = d.valor_inicial ? Math.max(0, Math.round(Number(d.valor_inicial) * 100) / 100) : 0;
    if (!isFinite(inicial)) throw new HttpError(400, 'Valor já guardado inválido.');
    const aporte = d.aporte_mensal ? valor(d.aporte_mensal, 'valor mensal') : null;
    const prazo = d.prazo ? mes(d.prazo, 'Mês de chegada') : null;
    if (!aporte && !prazo) throw new HttpError(400, 'Informe quanto quer guardar por mês ou até quando quer chegar lá.');
    const inicio = mes(d.inicio, 'Mês inicial');
    if (prazo && prazo < inicio) throw new HttpError(400, 'O mês de chegada precisa ser depois do mês inicial.');
    let preco = null;
    if (d.preco_ref && typeof d.preco_ref === 'object') {
      const p = d.preco_ref, num = x => (isFinite(Number(x)) ? Math.round(Number(x) * 100) / 100 : null);
      preco = { media: num(p.media), mediana: num(p.mediana), min: num(p.min), max: num(p.max), amostras: Math.trunc(Number(p.amostras) || 0),
        fonte: String(p.fonte || '').slice(0, 60), consulta: String(p.consulta || '').slice(0, 120), consultado_em: String(p.consultado_em || '').slice(0, 30) };
    }
    const v = [t, texto(d.nome, 'nome', 120), alvo, inicial, aporte, prazo, inicio, preco ? JSON.stringify(preco) : null];
    if (d.id) await q(`update objetivos set tipo=$2, nome=$3, valor_alvo=$4, valor_inicial=$5, aporte_mensal=$6, prazo=$7, inicio=$8, preco_ref=$9::jsonb where id=$1`, [d.id, ...v]);
    else await q(`insert into objetivos (id, tipo, nome, valor_alvo, valor_inicial, aporte_mensal, prazo, inicio, preco_ref) values ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb)`, [id(), ...v]);
  },
  async delObjetivo(q, d) { await q(`delete from objetivos where id = $1`, [d.id]); },
  async concluirObjetivo(q, d) {
    await q(`update objetivos set concluido_em = case when concluido_em is null then current_date else null end where id = $1`, [d.id]);
  },
  async toggleAporte(q, d) {
    const m = mes(d.mes, 'Mês');
    // o aporte de um mês fechado pode conter a sobra dele; mexer aqui perderia esse valor
    const f = await q(`select 1 from config where chave = 'fechamentos' and valor -> $1::text ->> 'objetivo_id' = $2`, [m, d.objetivo_id]);
    if (f.length) throw new HttpError(409, 'A sobra desse mês fechado foi para este objetivo. Reabra o mês em Fechamento para mudar.');
    const r = await q(`delete from aportes where objetivo_id = $1 and mes = $2 returning mes`, [d.objetivo_id, m]);
    if (!r.length) await q(`insert into aportes (objetivo_id, mes, valor) values ($1, $2, $3)`, [d.objetivo_id, m, valor(d.valor, 'valor do aporte')]);
  },

  // ----- metas de gasto (ex.: combustível até R$ 1.100 por mês) -----
  async salvarMetaGasto(q, d) {
    const categoria = d.categoria ? String(d.categoria).slice(0, 60) : null;
    const palavras = String(d.palavras || '').split(',').map(p => p.trim().toLowerCase()).filter(Boolean).slice(0, 30).join(', ') || null;
    if (!categoria && !palavras) throw new HttpError(400, 'Escolha uma categoria ou informe palavras do extrato (ex.: posto, shell, ipiranga).');
    const v = [texto(d.nome, 'nome', 60), valor(d.valor, 'valor da meta'), categoria, palavras];
    if (d.id) await q(`update metas_gasto set nome=$2, valor=$3, categoria=$4, palavras=$5 where id=$1`, [d.id, ...v]);
    else await q(`insert into metas_gasto (id, nome, valor, categoria, palavras) values ($1,$2,$3,$4,$5)`, [id(), ...v]);
  },
  async delMetaGasto(q, d) { await q(`delete from metas_gasto where id = $1`, [d.id]); },

  // ----- backup -----
  async restaurar(q, d) {
    const s = d.estado || {};
    if (!Array.isArray(s.lancamentos) || !Array.isArray(s.recorrentes)) throw new HttpError(400, 'Esse arquivo não é um backup do Controle Pessoal.');
    await acoes.apagarTudo(q);
    if (Array.isArray(s.categorias) && s.categorias.length) {
      await q(`delete from categorias`);
      for (const [i, nome] of s.categorias.entries()) await q(`insert into categorias (nome, ordem) values ($1,$2) on conflict do nothing`, [nome, i]);
    }
    await setConfig(q, 'metaPct', s.metaPct ?? 10);
    await setConfig(q, 'metaFixo', s.metaFixo ?? null);
    await setConfig(q, 'orcamentos', s.orcamentos || {});
    await setConfig(q, 'fechamentos', s.fechamentos || {});
    for (const r of s.recorrentes) await q(`insert into recorrentes (id, tipo, descricao, valor, categoria, dia, inicio, fim) values ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [r.id || id(), r.tipo, r.descricao, r.valor, r.categoria, r.dia || 1, r.inicio, r.fim || null]);
    for (const [m, ids] of Object.entries(s.pagos || {})) for (const rid of Object.keys(ids))
      await q(`insert into pagos (mes, recorrente_id) values ($1,$2) on conflict do nothing`, [m, rid]).catch(() => {});
    for (const l of s.lancamentos) await q(`insert into lancamentos (id, tipo, descricao, valor, categoria, data, origem, hash) values ($1,$2,$3,$4,$5,$6,$7,$8) on conflict do nothing`,
      [l.id || id(), l.tipo, l.descricao, l.valor, l.categoria, l.data, l.origem || 'manual', l.hash || null]);
    for (const c of s.cartoes || []) await q(`insert into cartoes (id, nome, limite, dia_fechamento, dia_vencimento) values ($1,$2,$3,$4,$5)`,
      [c.id, c.nome, c.limite, c.dia_fechamento, c.dia_vencimento]);
    for (const c of s.compras || []) await q(`insert into compras_cartao (id, cartao_id, descricao, valor_total, parcelas, data, primeira_fatura, categoria, origem, hash) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) on conflict do nothing`,
      [c.id, c.cartao_id, c.descricao, c.valor_total, c.parcelas, c.data, c.primeira_fatura, c.categoria, c.origem || 'manual', c.hash || null]);
    for (const [cid, meses] of Object.entries(s.faturasPagas || {})) for (const [m, f] of Object.entries(meses))
      await q(`insert into faturas_pagas (cartao_id, mes, valor, pago_em) values ($1,$2,$3,$4) on conflict do nothing`, [cid, m, f.valor, f.pago_em || new Date().toISOString().slice(0, 10)]);
    for (const r of s.regras || []) await q(`insert into regras_categoria (termo, categoria) values ($1,$2) on conflict do nothing`, [r.termo, r.categoria]);
    for (const o of s.objetivos || []) await q(`insert into objetivos (id, tipo, nome, valor_alvo, valor_inicial, aporte_mensal, prazo, inicio, preco_ref, concluido_em) values ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10) on conflict do nothing`,
      [o.id, o.tipo, o.nome, o.valor_alvo, o.valor_inicial || 0, o.aporte_mensal, o.prazo, o.inicio, o.preco_ref ? JSON.stringify(o.preco_ref) : null, o.concluido_em || null]);
    for (const a of s.aportes || []) await q(`insert into aportes (objetivo_id, mes, valor) values ($1,$2,$3) on conflict do nothing`, [a.objetivo_id, a.mes, a.valor]).catch(() => {});
    for (const m of s.metasGasto || []) await q(`insert into metas_gasto (id, nome, valor, categoria, palavras) values ($1,$2,$3,$4,$5) on conflict do nothing`, [m.id, m.nome, m.valor, m.categoria, m.palavras]);
  },
  async apagarTudo(q) {
    for (const t of ['aportes', 'objetivos', 'metas_gasto', 'pagos', 'faturas_pagas', 'compras_cartao', 'cartoes', 'lancamentos', 'recorrentes', 'regras_categoria']) await q(`delete from ${t}`);
    await q(`delete from categorias`);
    for (const [i, nome] of CATEGORIAS_PADRAO.entries()) await q(`insert into categorias (nome, ordem) values ($1,$2)`, [nome, i]);
    await setConfig(q, 'metaPct', 10); await setConfig(q, 'metaFixo', null); await setConfig(q, 'orcamentos', {}); await setConfig(q, 'fechamentos', {});
  },
};
