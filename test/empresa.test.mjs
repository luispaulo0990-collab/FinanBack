// npm test — Finanback Empresas: contas de imposto, projeção, permissões, trava do mês e isolamento.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import '../site/empresa-calc.js';
const C = globalThis.EmpresaCalc;

const t = (categoria, competencia, valor, x = {}) => ({ id: categoria + competencia, tipo: C.CATEGORIAS[categoria][0], categoria, competencia, valor, vencimento: competencia + '-28', pago_em: competencia + '-28', ...x });
const E = (regime, titulos, config = {}, x = {}) => ({ hoje: '2026-12-23', caixa: 0, empresa: { regime, config }, titulos, notas: [], ...x });
const mapa = l => Object.fromEntries(l.map(x => [x.tributo, x.valor]));
const meses = (ini, n) => Array.from({ length: n }, (_, i) => C.somaMes(ini, i));

test('vencimentos seguem dia útil e feriados', () => {
  assert.equal(C.vencimento('DAS', '2026-11'), '2026-12-21'); // dia 20 é domingo: vai para segunda
  assert.equal(C.vencimento('FGTS', '2026-11'), '2026-12-18'); // antecipa
  assert.equal(C.vencimento('DAS', '2026-10'), '2026-11-23'); // 20/11 é feriado, sexta
  assert.equal(C.vencimento('CBS', '2027-01'), '2027-02-26');
  assert.equal(C.vencimento('IRPJ', '2026-12'), '2027-01-29');
  assert.equal(C.vencimento('FGTS', '2027-12'), '2028-01-20');
  assert.equal(C.dataNoMes('2027-02', 31), '2027-02-28');
});

test('Simples: alíquota efetiva, última faixa de 2027 e fator R', () => {
  // RBT12 de 600 mil, Anexo III: (600.000 × 13,5% − 17.640) ÷ 600.000 = 10,56%
  assert.equal(C.aliquotaSimples('III', 600000, 2026).toFixed(4), '0.1056');
  assert.equal((C.aliquotaSimples('I', 4e6, 2026) - C.aliquotaSimples('I', 4e6, 2027)).toFixed(4), '0.0010');
  const tit = meses('2025-12', 13).map(m => t('Prestação de serviços', m, 50000));
  assert.deepEqual(mapa(C.criar(E('simples', tit)).impostos('2026-12')), { DAS: 5280 });
  const semFolha = C.criar(E('simples', tit, { anexo_servicos: 'R' })).simples('2026-12');
  const comFolha = C.criar(E('simples', tit, { anexo_servicos: 'R', salarios: 10000, prolabore: 5000 })).simples('2026-12');
  assert.deepEqual([semFolha.anexoServicos, comFolha.anexoServicos], ['V', 'III']);
  // empresa com 2 meses de vida: média anualizada
  assert.equal(C.criar(E('simples', tit, { inicio: '2026-10' })).rbt12('2026-12'), 600000);
});

test('Lucro Presumido em 2026 e CBS em 2027', () => {
  const tit = meses('2026-10', 6).map(m => t('Prestação de serviços', m, 110500));
  const c = C.criar(E('presumido', tit, { iss: 2 }));
  // trimestre 331.500 × 32% = 106.080 → IRPJ 15.912 + 10% de 46.080; CSLL 9%
  assert.deepEqual(mapa(c.impostos('2026-12')), { ISS: 2210, PIS: 718.25, COFINS: 3315, IRPJ: 20520, CSLL: 9547.2 });
  // 110.500 já com CBS e IBS por fora: base de 100.000
  assert.deepEqual(mapa(c.impostos('2027-01')), { ISS: 2000, CBS: 10400, IBS: 100 });
  const grande = C.criar(E('presumido', meses('2026-10', 3).map(m => t('Vendas de produtos', m, 1e6))));
  // 3 mi no trimestre: 1,75 mi com presunção 10% maior
  const base = 3e6 * 0.08 + 1.75e6 * 0.008;
  assert.equal(mapa(grande.impostos('2026-12')).IRPJ, base * 0.15 + (base - 60000) * 0.1);
  assert.equal(mapa(grande.impostos('2026-12')).ICMS, null);
});

test('Lucro Real usa o DRE; guia lançada substitui a estimativa', () => {
  const tit = meses('2026-10', 3).flatMap(m => [t('Vendas de produtos', m, 100000), t('Mercadorias e insumos', m, 40000), t('Salários e pró-labore', m, 20000)]);
  const c = C.criar(E('real', tit));
  // PIS/COFINS 9,25% de 60 mil = 5.550 → antes do IR 34.450 por mês, 103.350 no trimestre
  assert.equal(c.dre('2026-11').antesIR, 34450);
  assert.equal(mapa(c.impostos('2026-12')).IRPJ, 103350 * 0.15 + 43350 * 0.1);
  const guia = t('Impostos sobre vendas', '2026-11', 1000, { tributo: 'PIS' });
  assert.equal(C.criar(E('real', [...tit, guia])).dre('2026-11').impVendas, 5560); // 1.000 + COFINS 4.560
});

test('projeção de caixa', () => {
  const tit = meses('2026-09', 3).flatMap(m => [t('Prestação de serviços', m, 10000), t('Aluguel e condomínio', m, 4000)]);
  tit.push(t('Prestação de serviços', '2027-01', 25000, { vencimento: '2027-01-10', pago_em: null }), t('Aluguel e condomínio', '2026-12', 4000, { vencimento: '2026-12-01', pago_em: null }));
  const { linhas } = C.projetar(E('simples', tit, {}, { caixa: 1000 }));
  assert.deepEqual([linhas[0].saldo, linhas[0].despesas], [-3000, 4000]); // conta vencida entra no mês atual
  assert.equal(linhas[1].receitas, 25000); // contratado maior que a média
  assert.equal(linhas[2].receitas, 10000);
  assert.equal(linhas[2].impostos, 1500); // DAS de janeiro (6% de 25 mil) vence em fevereiro
  assert.equal(C.projetar(E('simples', tit), { varR: -0.5 }).linhas[2].receitas, 5000);
});

test('API: permissões, trava do mês, notas, convites e isolamento', async () => {
  const db = new PGlite();
  globalThis.__devDb = {
    query: async (q, p = []) => (await db.query(q, p)).rows,
    transaction: fn => db.transaction(tx => fn({ query: async (q, p = []) => (await tx.query(q, p)).rows })),
  };
  const { sistema } = await import('../lib/db.js');
  const { executar, carregar, comprovante, cnpjValido, sairDaEmpresa } = await import('../lib/empresa.js');
  assert.equal(cnpjValido('11.222.333/0001-81'), '11222333000181');
  assert.equal(cnpjValido('12.ABC.345/01DE-35'), '12ABC34501DE35'); // exemplo oficial do CNPJ com letras
  assert.equal(cnpjValido('11.222.333/0001-82'), null);

  const usuarios = {};
  for (const n of ['ana', 'bia', 'leo', 'rui']) usuarios[n] = { id: (await sistema(`insert into usuarios (email, nome, senha_hash) values ($1, $2, 'x') returning id`, [n + '@x.com', n]))[0].id, nome: n, email: n + '@x.com' };
  const { ana, bia, leo, rui } = usuarios;
  const dados = { nome: 'Alfa', cnpj: '11222333000181', regime: 'simples', config: { salarios: 1000, saldo_inicial: 500, saldo_data: '2026-01-01' } };
  assert.equal((await carregar(ana)).empresa, null);
  await executar(ana, 'criarEmpresa', dados);
  await executar(rui, 'criarEmpresa', { ...dados, nome: 'Beta' });
  await assert.rejects(executar(ana, 'criarEmpresa', dados), /já participa/);

  // convites
  const conv = async (u, papel) => (await executar(ana, 'convidar', { email: u.email, papel })).resultado.token;
  const tk = await conv(bia, 'financeiro');
  await assert.rejects(executar(leo, 'aceitarConvite', { token: tk }), /outro e-mail/);
  await executar(bia, 'aceitarConvite', { token: tk });
  await assert.rejects(executar(bia, 'aceitarConvite', { token: tk }), /já participa/);
  await executar(leo, 'aceitarConvite', { token: await conv(leo, 'leitura') });

  // contas
  const conta = { tipo: 'receber', categoria: 'Prestação de serviços', descricao: 'Projeto', competencia: '2026-01', vencimento: '2026-01-31', valor: 1000, repetir: 3 };
  let { estado } = await executar(bia, 'salvarTitulo', conta);
  assert.deepEqual(estado.titulos.map(x => x.vencimento), ['2026-01-31', '2026-02-28', '2026-03-31']);
  await assert.rejects(executar(leo, 'salvarTitulo', conta), /só de leitura/);
  const g = (await executar(leo, 'guia', { tour: true, papel: 'dono' })).estado.eu; // só leitura também guarda o tutorial
  assert.deepEqual([g.guia, g.papel, (await carregar(bia)).eu.guia], [{ tour: true }, 'leitura', {}]);
  await assert.rejects(executar(bia, 'salvarEmpresa', dados), /Só o dono/);
  await assert.rejects(executar(bia, 'salvarTitulo', { ...conta, categoria: 'Frete e logística' }), /não combina/);
  const jan = estado.titulos[0];
  ({ estado } = await executar(bia, 'baixar', { id: jan.id, pago_em: '2026-02-03', valor_pago: 990 }));
  assert.equal(estado.caixa, 1490);

  // guias
  ({ estado } = await executar(bia, 'gerarGuias', { mes: '2026-01' }));
  assert.deepEqual(mapa(estado.titulos.filter(x => x.tributo)), { DAS: 60, FGTS: 80 });
  await assert.rejects(executar(bia, 'gerarGuias', { mes: '2026-01' }), /Não há guias novas/);

  // fechamento
  ({ estado } = await executar(bia, 'fecharMes', { mes: '2026-01' }));
  assert.equal(estado.fechamentos['2026-01'].lucro, 860);
  await assert.rejects(executar(bia, 'salvarTitulo', { ...conta, repetir: 1 }), /está fechado/);
  await assert.rejects(executar(bia, 'excluirTitulo', { id: estado.titulos.find(x => x.tributo === 'DAS').id }), /está fechado/);
  await executar(bia, 'baixar', { id: estado.titulos.find(x => x.tributo === 'DAS').id, pago_em: '2026-02-20' }); // pagar depois é permitido
  await assert.rejects(executar(bia, 'reabrirMes', { mes: '2026-01' }), /Só o dono/);
  await executar(ana, 'reabrirMes', { mes: '2026-01' });
  await assert.rejects(executar(ana, 'fecharMes', { mes: '2099-01' }), /já terminou/);

  // nota fiscal: parcelas somam o total e a repetida é ignorada
  const nota = { chave: '3'.repeat(44), numero: '77', tipo: 'entrada', contato: 'Fornecedor', emissao: '2026-03-10', valor: 100, categoria: 'Mercadorias e insumos', impostos: { icms: 18 }, parcelas: [1, 2, 3].map(i => ({ vencimento: `2026-0${3 + i}-10`, valor: 33.33 })) };
  let r = await executar(bia, 'importarNotas', { notas: [nota, nota] });
  assert.deepEqual(r.resultado, { novas: 1, repetidas: 1 });
  assert.deepEqual(r.estado.titulos.filter(x => x.nota_id).map(x => x.valor), [33.33, 33.33, 33.34]);
  await assert.rejects(executar(bia, 'excluirTitulo', { id: r.estado.titulos.find(x => x.nota_id).id }), /veio de uma nota/);
  assert.equal((await executar(bia, 'excluirNota', { id: r.estado.notas[0].id })).estado.titulos.filter(x => x.nota_id).length, 0);

  // comprovante e isolamento entre empresas
  const pdf = Buffer.from('%PDF-1.4 teste').toString('base64');
  await executar(bia, 'anexar', { id: jan.id, nome: 'a.pdf', tipo: 'application/pdf', dados: pdf });
  await assert.rejects(executar(bia, 'anexar', { id: jan.id, nome: 'a.png', tipo: 'image/png', dados: pdf }), /não confere/);
  assert.equal((await comprovante(leo, jan.id)).nome, 'a.pdf');
  await assert.rejects(comprovante(rui, jan.id), /não encontrado/);
  await assert.rejects(executar(rui, 'baixar', { id: jan.id, desfazer: true }), /não encontrada/);
  assert.equal((await carregar(rui)).titulos.length, 0);
  await assert.rejects(executar(rui, 'removerMembro', { user_id: bia.id }), /não encontrada/);

  // saída: único dono com equipe não some; empresa sem equipe é apagada
  await assert.rejects(sairDaEmpresa(ana), /único dono/);
  await sairDaEmpresa(rui);
  assert.equal((await carregar(rui)).empresa, null);
  await assert.rejects(executar(ana, 'excluirEmpresa', { nome: 'alfa' }), /exatamente/);
  await executar(ana, 'excluirEmpresa', { nome: 'Alfa' });
  assert.equal((await carregar(bia)).empresa, null);
  for (const x of ['empresas', 'emp_titulos', 'emp_comprovantes', 'emp_auditoria']) assert.equal((await sistema(`select count(*)::int as n from ${x}`))[0].n, 0, x);
  await db.close();
});
