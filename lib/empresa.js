import crypto from 'node:crypto';
import { sistema, comEmpresa, HttpError } from './db.js';
import { texto, valor, mes, data } from './acoes.js';
import '../site/empresa-calc.js';

const { CATEGORIAS, TRIBUTOS, criar, somaMes, dataNoMes } = globalThis.EmpresaCalc;
const PAPEIS = ['dono', 'financeiro', 'leitura'];
const sha = t => crypto.createHash('sha256').update(t).digest('hex');
const erro = (m, s = 400) => { throw new HttpError(s, m); };
const um = (v, lista, campo) => (lista.includes(v) ? v : erro(`${campo} inválido.`));
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const uuid = v => (UUID.test(v || '') ? v : erro('Registro inválido.'));
const opc = (v, max = 120) => String(v ?? '').trim().slice(0, max) || null;
const brl = v => Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const hojeBR = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
const dataReal = v => { data(v); return new Date(v + 'T00:00:00Z').toJSON()?.slice(0, 10) === v ? v : erro('Data inválida.'); };
const naoNegativo = (v, campo) => { const x = Math.round(Number(v || 0) * 100) / 100; return x >= 0 && x < 1e12 ? x : erro(`${campo} inválido.`); };

export function cnpjValido(v) {
  // Desde julho de 2026 o CNPJ pode ter letras; o dígito verificador usa o código do caractere menos 48.
  const c = String(v ?? '').toUpperCase().replace(/[^0-9A-Z]/g, '');
  if (!/^[0-9A-Z]{12}\d{2}$/.test(c) || /^(.)\1+$/.test(c)) return null;
  const dv = n => { let s = 0, p = 2; for (let i = n - 1; i >= 0; i--) { s += (c.charCodeAt(i) - 48) * p; p = p === 9 ? 2 : p + 1; } return s % 11 < 2 ? 0 : 11 - s % 11; };
  return dv(12) === Number(c[12]) && dv(13) === Number(c[13]) ? c : null;
}

/** Vínculo do usuário: { empresa_id, papel } ou null. */
export async function vinculo(usuario) {
  return (await sistema(`select empresa_id, papel, guia from emp_membros where user_id = $1`, [usuario.id]))[0] || null;
}

const registrar = (q, por, txt) => q(`insert into emp_auditoria (por, texto) values ($1, $2)`, [por, txt.slice(0, 300)]);
async function aberto(q, ...meses) {
  const r = await q(`select mes from emp_fechamentos where mes = any($1) limit 1`, [meses.filter(Boolean).map(m => m.slice(0, 7))]);
  if (r.length) erro(`O mês ${r[0].mes.split('-').reverse().join('/')} está fechado. Peça ao dono da empresa para reabrir.`, 409);
}
const TIT = `id, tipo, descricao, contato, categoria, centro, competencia, to_char(vencimento, 'YYYY-MM-DD') as vencimento, valor, to_char(pago_em, 'YYYY-MM-DD') as pago_em, valor_pago, tributo, grupo_id, nota_id`;
async function titulo(q, id) { return (await q(`select ${TIT} from emp_titulos where id = $1`, [uuid(id)]))[0] || erro('Conta não encontrada.', 404); }

async function inserirTitulo(q, t) {
  return (await q(`insert into emp_titulos (tipo, descricao, contato, categoria, centro, competencia, vencimento, valor, tributo, grupo_id, nota_id)
    values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) on conflict do nothing returning id`,
    [t.tipo, t.descricao, t.contato ?? null, t.categoria, t.centro ?? null, t.competencia, t.vencimento, t.valor, t.tributo ?? null, t.grupo_id ?? null, t.nota_id ?? null]))[0]?.id;
}

function lerConfig(d) {
  const c = {
    anexo_vendas: um(d.anexo_vendas || 'I', ['I', 'II'], 'Anexo'), anexo_servicos: um(d.anexo_servicos || 'III', ['III', 'IV', 'V', 'R'], 'Anexo'),
    iss: naoNegativo(d.iss ?? 5, 'ISS'), encargos: naoNegativo(d.encargos ?? 27.8, 'Encargos'), salarios: naoNegativo(d.salarios, 'Folha'), prolabore: naoNegativo(d.prolabore, 'Pró-labore'),
    dia_iss: Math.trunc(Number(d.dia_iss || 10)), dia_icms: Math.trunc(Number(d.dia_icms || 20)), historico: {},
  };
  if (c.iss > 5) erro('O ISS vai até 5%.');
  if (c.encargos > 100) erro('Encargos inválidos.');
  for (const k of ['dia_iss', 'dia_icms']) if (!(c[k] >= 1 && c[k] <= 28)) erro('O dia de vencimento precisa estar entre 1 e 28.');
  if (d.inicio) c.inicio = mes(d.inicio, 'Início das atividades');
  for (const [k, v] of Object.entries(d.historico || {}).slice(0, 24)) if (v !== '' && v != null) c.historico[mes(k, 'Mês')] = naoNegativo(v, 'Faturamento');
  const saldo = Math.round(Number(d.saldo_inicial || 0) * 100) / 100;
  if (!isFinite(saldo)) erro('Saldo inválido.');
  c.saldo_inicial = saldo; // No cadastro vale o saldo da véspera: as baixas de hoje já contam.
  c.saldo_data = d.saldo_data ? dataReal(d.saldo_data) : new Date(Date.parse(hojeBR()) - 864e5).toJSON().slice(0, 10);
  if (c.saldo_data > hojeBR()) erro('A data do saldo não pode ser futura.');
  return c;
}
const lerEmpresa = d => ({
  nome: texto(d.nome, 'nome da empresa', 120), cnpj: cnpjValido(d.cnpj) || erro('CNPJ inválido. Confira os números.'),
  regime: um(d.regime, ['simples', 'presumido', 'real'], 'Regime tributário'), config: lerConfig(d.config || {}),
});

/** Ações sobre os dados da empresa. Rodam numa transação com RLS; as de SO_DONO exigem o papel de dono. */
export const acoesEmpresa = {
  async salvarEmpresa(q, d, por) {
    const e = lerEmpresa(d);
    await q(`update empresas set nome = $1, cnpj = $2, regime = $3, config = $4::jsonb`, [e.nome, e.cnpj, e.regime, JSON.stringify(e.config)]);
    await registrar(q, por, 'Alterou os dados da empresa');
  },

  async salvarTitulo(q, d, por) {
    const cat = CATEGORIAS[d.categoria] || erro('Escolha uma categoria.');
    const tipo = um(d.tipo, ['receber', 'pagar'], 'Tipo');
    if (cat[0] !== tipo) erro('Essa categoria não combina com o tipo da conta.');
    const tributo = d.tributo ? um(d.tributo, Object.keys(TRIBUTOS), 'Tributo') : null;
    if (tributo && TRIBUTOS[tributo] !== d.categoria) erro(`A guia ${tributo} pertence à categoria ${TRIBUTOS[tributo]}.`);
    const t = { tipo, tributo, categoria: d.categoria, descricao: texto(d.descricao, 'descrição', 160), contato: opc(d.contato), centro: opc(d.centro, 60),
      competencia: mes(d.competencia, 'Competência'), vencimento: dataReal(d.vencimento), valor: tributo ? naoNegativo(d.valor, 'Valor') : valor(d.valor) };
    if (d.id) {
      const a = await titulo(q, d.id);
      await aberto(q, a.competencia, t.competencia, a.pago_em);
      if (a.pago_em) erro('Desfaça a baixa antes de editar esta conta.');
      if (tributo && (await q(`select 1 from emp_titulos where tributo = $1 and competencia = $2 and id <> $3`, [tributo, t.competencia, d.id])).length) erro(`Já existe a guia ${tributo} dessa competência.`);
      await q(`update emp_titulos set tipo=$2, descricao=$3, contato=$4, categoria=$5, centro=$6, competencia=$7, vencimento=$8, valor=$9, tributo=$10 where id=$1`,
        [d.id, t.tipo, t.descricao, t.contato, t.categoria, t.centro, t.competencia, t.vencimento, t.valor, t.tributo]);
      return registrar(q, por, `Editou ${t.descricao} (${brl(a.valor)} → ${brl(t.valor)})`).then(() => null);
    }
    const vezes = tributo ? 1 : Math.trunc(Number(d.repetir || 1));
    if (!(vezes >= 1 && vezes <= 36)) erro('Repita entre 1 e 36 meses.');
    const grupo_id = vezes > 1 ? crypto.randomUUID() : null, dia = Number(t.vencimento.slice(8));
    await aberto(q, ...Array.from({ length: vezes }, (_, i) => somaMes(t.competencia, i)));
    for (let i = 0; i < vezes; i++) {
      const ok = await inserirTitulo(q, { ...t, grupo_id, competencia: somaMes(t.competencia, i), vencimento: dataNoMes(somaMes(t.vencimento.slice(0, 7), i), dia) });
      if (!ok) erro(`Já existe a guia ${tributo} dessa competência.`);
    }
    await registrar(q, por, `Lançou ${t.descricao}, ${brl(t.valor)}${vezes > 1 ? ` por ${vezes} meses` : ''}`);
  },

  async baixar(q, d, por) {
    const t = await titulo(q, d.id);
    if (d.desfazer) {
      if (!t.pago_em) return;
      await aberto(q, t.pago_em);
      await q(`update emp_titulos set pago_em = null, valor_pago = null where id = $1`, [t.id]);
      return registrar(q, por, `Desfez a baixa de ${t.descricao}`).then(() => null);
    }
    if (t.pago_em) erro('Essa conta já foi baixada.');
    const em = dataReal(d.pago_em || hojeBR()), v = valor(d.valor_pago ?? t.valor);
    if (em > hojeBR()) erro('A data do pagamento não pode ser futura.');
    await aberto(q, em);
    // Guia estimada em zero: o valor pago passa a ser o valor da guia.
    if (Number(t.valor) === 0) { await aberto(q, t.competencia); await q(`update emp_titulos set valor = $2 where id = $1`, [t.id, v]); }
    await q(`update emp_titulos set pago_em = $2, valor_pago = $3 where id = $1`, [t.id, em, v]);
    await registrar(q, por, `${t.tipo === 'receber' ? 'Recebeu' : 'Pagou'} ${t.descricao}, ${brl(v)}`);
  },

  async excluirTitulo(q, d, por) {
    const t = await titulo(q, d.id);
    if (t.nota_id) erro('Esta conta veio de uma nota. Exclua a nota na tela Fiscal.');
    const alvos = d.seguintes && t.grupo_id ? await q(`select ${TIT} from emp_titulos where grupo_id = $1 and vencimento >= $2 and pago_em is null`, [t.grupo_id, t.vencimento]) : [t];
    if (alvos.some(x => x.pago_em)) erro('Desfaça a baixa antes de excluir.');
    await aberto(q, ...alvos.map(x => x.competencia));
    await q(`delete from emp_titulos where id = any($1)`, [alvos.map(x => x.id)]);
    await registrar(q, por, `Excluiu ${t.descricao}, ${brl(t.valor)}${alvos.length > 1 ? ` (${alvos.length} meses)` : ''}`);
  },

  async importarNotas(q, d, por) {
    const lista = Array.isArray(d.notas) ? d.notas : [];
    if (!lista.length || lista.length > 100) erro('Envie de 1 a 100 notas por vez.');
    let novas = 0, repetidas = 0;
    for (const x of lista) {
      if (!/^[0-9A-Z]{44}$/.test(x.chave || '')) erro('Nota com chave de acesso inválida.');
      const n = { chave: x.chave, numero: texto(x.numero, 'número da nota', 20), tipo: um(x.tipo, ['entrada', 'saida'], 'Tipo da nota'), contato: texto(x.contato, 'nome na nota', 120), emissao: dataReal(x.emissao), valor: valor(x.valor) };
      const cat = CATEGORIAS[x.categoria], tipo = n.tipo === 'saida' ? 'receber' : 'pagar';
      if (cat?.[0] !== tipo) erro(`Escolha a categoria da nota ${n.numero}.`);
      const impostos = {}; for (const k of ['icms', 'ipi', 'pis', 'cofins', 'cbs', 'ibs']) impostos[k] = naoNegativo(x.impostos?.[k], k.toUpperCase());
      const parcelas = (Array.isArray(x.parcelas) && x.parcelas.length ? x.parcelas : [{ vencimento: n.emissao, valor: n.valor }]).slice(0, 60);
      const comp = n.emissao.slice(0, 7);
      await aberto(q, comp);
      const r = await q(`insert into emp_notas (chave, numero, tipo, contato, contato_doc, emissao, valor, impostos) values ($1,$2,$3,$4,$5,$6,$7,$8::jsonb) on conflict (empresa_id, chave) do nothing returning id`,
        [n.chave, n.numero, n.tipo, n.contato, opc(x.contato_doc, 20), n.emissao, n.valor, JSON.stringify(impostos)]);
      if (!r.length) { repetidas++; continue; }
      novas++;
      // A receita ou o custo é da emissão; só o vencimento muda por parcela. A última absorve diferença entre parcelas e total.
      let falta = Math.round(n.valor * 100);
      for (const [i, p] of parcelas.entries()) {
        const c = i === parcelas.length - 1 ? falta : Math.min(falta, Math.round(valor(p.valor) * 100)); falta -= c;
        if (c > 0) await inserirTitulo(q, { tipo, descricao: `NF ${n.numero}${parcelas.length > 1 ? ` ${i + 1}/${parcelas.length}` : ''}`, contato: n.contato, categoria: x.categoria, competencia: comp, vencimento: dataReal(p.vencimento), valor: c / 100, nota_id: r[0].id });
      }
    }
    if (novas) await registrar(q, por, `Importou ${novas} nota${novas > 1 ? 's' : ''} fiscal${novas > 1 ? 'is' : ''}`);
    return { novas, repetidas };
  },
  async excluirNota(q, d, por) {
    const n = (await q(`select numero, valor, to_char(emissao, 'YYYY-MM-DD') as emissao from emp_notas where id = $1`, [uuid(d.id)]))[0] || erro('Nota não encontrada.', 404);
    const ts = await q(`select competencia, pago_em from emp_titulos where nota_id = $1`, [d.id]);
    if (ts.some(t => t.pago_em)) erro('Desfaça as baixas das contas desta nota antes de excluir.');
    await aberto(q, n.emissao, ...ts.map(t => t.competencia));
    await q(`delete from emp_notas where id = $1`, [d.id]);
    await registrar(q, por, `Excluiu a NF ${n.numero}, ${brl(n.valor)}`);
  },

  /** Lança as guias estimadas que ainda não existem na competência. */
  async gerarGuias(q, d, por, estado) {
    const mk = mes(d.mes, 'Competência'); await aberto(q, mk);
    let n = 0;
    for (const x of criar(await estado()).impostos(mk))
      if (await inserirTitulo(q, { tipo: 'pagar', tributo: x.tributo, categoria: TRIBUTOS[x.tributo], descricao: `${x.tributo} ${mk.split('-').reverse().join('/')}`, competencia: mk, vencimento: x.vencimento, valor: x.valor ?? 0 })) n++;
    if (!n) erro('Não há guias novas para este mês. Lance o faturamento e a folha primeiro.');
    await registrar(q, por, `Gerou ${n} guia${n > 1 ? 's' : ''} de ${mk.split('-').reverse().join('/')}`);
    return { n };
  },

  // shortcut: comprovantes ficam no Postgres (2 MB cada), mudar para armazenamento de arquivos se o banco passar de poucos GB
  async anexar(q, d, por) {
    const t = await titulo(q, d.id), tipo = um(d.tipo, ['application/pdf', 'image/png', 'image/jpeg'], 'Formato do arquivo (use PDF, PNG ou JPG)');
    const b = Buffer.from(String(d.dados || ''), 'base64');
    if (!b.length) erro('Arquivo vazio.');
    if (b.length > 2 * 1024 * 1024) erro('O arquivo passa de 2 MB.');
    const ok = tipo === 'application/pdf' ? b.subarray(0, 4).toString() === '%PDF' : tipo === 'image/png' ? b.readUInt32BE(0) === 0x89504e47 : b[0] === 0xff && b[1] === 0xd8;
    if (!ok) erro('O conteúdo do arquivo não confere com o formato.');
    if ((await q(`select 1 from emp_comprovantes where titulo_id = $1`, [t.id])).length) await aberto(q, t.competencia, t.pago_em);
    await q(`insert into emp_comprovantes (titulo_id, nome, tipo, dados) values ($1,$2,$3,$4) on conflict (titulo_id) do update set nome = excluded.nome, tipo = excluded.tipo, dados = excluded.dados`, [t.id, texto(d.nome, 'nome do arquivo', 120), tipo, b.toString('base64')]);
    await registrar(q, por, `Anexou comprovante em ${t.descricao}`);
  },

  async fecharMes(q, d, por, estado) {
    const mk = mes(d.mes, 'Mês');
    if (mk >= hojeBR().slice(0, 7)) erro('Só dá para fechar um mês que já terminou.');
    await aberto(q, mk);
    const E = await estado();
    if (!E.titulos.some(t => t.competencia === mk)) erro('Não há contas nesta competência.');
    await q(`insert into emp_fechamentos (mes, resumo, por) values ($1, $2::jsonb, $3)`, [mk, JSON.stringify(criar(E).dre(mk)), por]);
    await registrar(q, por, `Fechou ${mk.split('-').reverse().join('/')}`);
  },
  async reabrirMes(q, d, por) {
    const r = await q(`delete from emp_fechamentos where mes = $1 returning mes`, [mes(d.mes, 'Mês')]);
    if (!r.length) erro('Esse mês não está fechado.');
    await registrar(q, por, `Reabriu ${d.mes.split('-').reverse().join('/')}`);
  },
};
const SO_DONO = ['salvarEmpresa', 'reabrirMes'];

export async function lerEstadoEmpresa(q) {
  const hoje = hojeBR(), desde = somaMes(hoje.slice(0, 7), -24);
  const [emp] = await q(`select nome, cnpj, regime, config from empresas`);
  const titulos = await q(`select ${TIT}, exists (select 1 from emp_comprovantes c where c.titulo_id = t.id) as comprovante from emp_titulos t where competencia >= $1 or pago_em is null order by vencimento, criado_em`, [desde]);
  const notas = await q(`select id, chave, numero, tipo, contato, to_char(emissao, 'YYYY-MM-DD') as emissao, valor, impostos from emp_notas where emissao >= $1 order by emissao desc`, [desde + '-01']);
  const fech = await q(`select mes, resumo, por, em from emp_fechamentos order by mes desc`);
  const auditoria = await q(`select por, texto, em from emp_auditoria order by id desc limit 40`);
  const [cx] = await q(`select coalesce(sum(case when tipo = 'receber' then valor_pago else -valor_pago end), 0) as v from emp_titulos where pago_em > $1`, [emp.config.saldo_data || '1900-01-01']);
  const num = v => (v == null ? null : Number(v));
  return {
    hoje, empresa: emp, caixa: Math.round(((emp.config.saldo_inicial || 0) + Number(cx.v)) * 100) / 100,
    titulos: titulos.map(t => ({ ...t, valor: num(t.valor), valor_pago: num(t.valor_pago) })), notas: notas.map(n => ({ ...n, valor: num(n.valor) })),
    fechamentos: Object.fromEntries(fech.map(f => [f.mes, { ...f.resumo, por: f.por, em: f.em }])), auditoria,
  };
}

// ---------- equipe (tabelas fora da RLS: toda consulta filtra por empresa_id) ----------
const equipe = {
  async convidar(v, d, u) {
    const email = String(d.email || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 200) erro('Informe um e-mail válido.');
    const papel = um(d.papel, PAPEIS, 'Permissão'), token = crypto.randomBytes(32).toString('base64url');
    await sistema(`insert into emp_convites (empresa_id, email, papel, token_hash, expira_em) values ($1,$2,$3,$4, now() + interval '7 days')
      on conflict (empresa_id, email) do update set papel = excluded.papel, token_hash = excluded.token_hash, expira_em = excluded.expira_em`, [v.empresa_id, email, papel, sha(token)]);
    return [`Convidou ${email} (${papel})`, { token, email }];
  },
  async cancelarConvite(v, d) {
    const r = await sistema(`delete from emp_convites where id = $1 and empresa_id = $2 returning email`, [uuid(d.id), v.empresa_id]);
    return [`Cancelou o convite de ${r[0]?.email || erro('Convite não encontrado.', 404)}`];
  },
  async mudarPapel(v, d, u) {
    if (d.user_id === u.id) erro('Peça a outro dono para mudar a sua permissão.');
    const r = await sistema(`update emp_membros m set papel = $3 from usuarios u where u.id = m.user_id and m.user_id = $1 and m.empresa_id = $2 returning u.email`, [uuid(d.user_id), v.empresa_id, um(d.papel, PAPEIS, 'Permissão')]);
    return [`Mudou ${r[0]?.email || erro('Pessoa não encontrada.', 404)} para ${d.papel}`];
  },
  async removerMembro(v, d, u) {
    if (d.user_id === u.id) erro('Você não pode remover a si mesmo.');
    const r = await sistema(`delete from emp_membros m using usuarios u where u.id = m.user_id and m.user_id = $1 and m.empresa_id = $2 returning u.email`, [uuid(d.user_id), v.empresa_id]);
    return [`Removeu ${r[0]?.email || erro('Pessoa não encontrada.', 404)} da equipe`];
  },
};

async function criarEmpresa(d, u) {
  const e = lerEmpresa(d), id = crypto.randomUUID();
  if (await vinculo(u)) erro('Você já participa de uma empresa.');
  await comEmpresa(id, async tx => {
    await tx.query(`insert into empresas (id, nome, cnpj, regime, config) values ($1,$2,$3,$4,$5::jsonb)`, [id, e.nome, e.cnpj, e.regime, JSON.stringify(e.config)]);
    await registrar((t, p) => tx.query(t, p), u.nome, 'Criou a empresa');
  });
  const r = await sistema(`insert into emp_membros (user_id, empresa_id, papel) values ($1,$2,'dono') on conflict do nothing returning user_id`, [u.id, id]);
  if (!r.length) { await apagarEmpresa(id); erro('Você já participa de uma empresa.'); }
}
const apagarEmpresa = id => comEmpresa(id, tx => tx.query(`delete from empresas`));

async function aceitarConvite(d, u) {
  if (await vinculo(u)) erro('Você já participa de uma empresa.');
  const c = (await sistema(`select id, empresa_id, papel, email from emp_convites where token_hash = $1 and expira_em > now()`, [sha(String(d.token || ''))]))[0];
  if (!c) erro('Este convite não vale mais. Peça um novo link.', 404);
  if (c.email !== u.email) erro('Este convite é para outro e-mail. Entre com a conta convidada.', 403);
  await sistema(`insert into emp_membros (user_id, empresa_id, papel) values ($1,$2,$3)`, [u.id, c.empresa_id, c.papel]);
  await sistema(`delete from emp_convites where id = $1`, [c.id]);
  await comEmpresa(c.empresa_id, tx => registrar((t, p) => tx.query(t, p), u.nome, 'Entrou na equipe'));
}

async function estadoCompleto(v, u, estado) {
  const membros = await sistema(`select m.user_id, m.papel, u.nome, u.email from emp_membros m join usuarios u on u.id = m.user_id where m.empresa_id = $1 order by m.criado_em`, [v.empresa_id]);
  const convites = v.papel === 'dono' ? await sistema(`select id, email, papel, expira_em from emp_convites where empresa_id = $1 and expira_em > now() order by email`, [v.empresa_id]) : [];
  return { ...estado, eu: { id: u.id, nome: u.nome, papel: v.papel, guia: v.guia }, membros, convites };
}
export async function carregar(u) {
  const v = await vinculo(u);
  if (!v) return { empresa: null, eu: { nome: u.nome } };
  return estadoCompleto(v, u, await comEmpresa(v.empresa_id, tx => lerEstadoEmpresa((t, p) => tx.query(t, p))));
}

export async function comprovante(u, id) {
  const v = await vinculo(u) || erro('Você não participa de uma empresa.', 403);
  return comEmpresa(v.empresa_id, async tx => (await tx.query(`select nome, tipo, dados from emp_comprovantes where titulo_id = $1`, [uuid(id)]))[0]).then(r => r || erro('Comprovante não encontrado.', 404));
}

export async function executar(u, acao, d) {
  if (acao === 'criarEmpresa') { await criarEmpresa(d, u); return { resultado: true, estado: await carregar(u) }; }
  if (acao === 'aceitarConvite') { await aceitarConvite(d, u); return { resultado: true, estado: await carregar(u) }; }
  const v = await vinculo(u) || erro('Você não participa de uma empresa.', 403);
  if (acao === 'guia') { // preferência da própria pessoa: vale para qualquer permissão e não entra no histórico
    const g = {}; for (const k of ['tour', 'passos_ocultos']) if (typeof d[k] === 'boolean') g[k] = d[k];
    await sistema(`update emp_membros set guia = guia || $2::jsonb where user_id = $1`, [u.id, JSON.stringify(g)]);
    return { resultado: true, estado: await carregar(u) };
  }
  if (v.papel === 'leitura') erro('Sua permissão é só de leitura.', 403);
  if (Object.hasOwn(equipe, acao) || acao === 'excluirEmpresa' || SO_DONO.includes(acao)) if (v.papel !== 'dono') erro('Só o dono da empresa pode fazer isso.', 403);
  if (acao === 'excluirEmpresa') {
    const nome = await comEmpresa(v.empresa_id, async tx => (await tx.query(`select nome from empresas`))[0].nome);
    if (String(d.nome || '').trim() !== nome) erro('Digite o nome da empresa exatamente como aparece.');
    await apagarEmpresa(v.empresa_id);
    return { resultado: true, estado: await carregar(u) };
  }
  if (Object.hasOwn(equipe, acao)) {
    const [txt, resultado] = await equipe[acao](v, d, u);
    await comEmpresa(v.empresa_id, tx => registrar((t, p) => tx.query(t, p), u.nome, txt));
    return { resultado: resultado ?? true, estado: await carregar(u) };
  }
  if (!Object.hasOwn(acoesEmpresa, acao)) erro('Ação desconhecida.');
  const r = await comEmpresa(v.empresa_id, async tx => {
    const q = (t, p) => tx.query(t, p);
    await q(`select pg_advisory_xact_lock(hashtext($1))`, [v.empresa_id]); // uma escrita por vez: ninguém lança num mês enquanto ele é fechado
    const resultado = await acoesEmpresa[acao](q, d, u.nome, () => lerEstadoEmpresa(q));
    return { resultado: resultado ?? true, estado: await lerEstadoEmpresa(q) };
  });
  return { resultado: r.resultado, estado: await estadoCompleto(v, u, r.estado) };
}

/** Antes de apagar uma conta de usuário: a empresa sem outras pessoas vai junto; com equipe, precisa de outro dono. */
export async function sairDaEmpresa(u) {
  const v = await vinculo(u); if (!v) return;
  const outros = await sistema(`select papel from emp_membros where empresa_id = $1 and user_id <> $2`, [v.empresa_id, u.id]);
  if (!outros.length) return apagarEmpresa(v.empresa_id);
  if (v.papel === 'dono' && !outros.some(o => o.papel === 'dono')) erro('Você é o único dono da sua empresa no Finanback Empresas. Torne outra pessoa dona ou exclua a empresa antes de apagar a conta.');
}
