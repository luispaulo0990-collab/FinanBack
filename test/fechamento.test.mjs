// npm test — leitura da linha rápida e fechamento do mês num Postgres em memória.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';

globalThis.window = {};
await import('../site/importar.js');
const { lerLinha } = window.Importador;
delete globalThis.window; // o PGlite acharia que está no navegador

test('lançamento em uma linha', () => {
  const le = t => { const r = lerLinha(t, '2026-12-23'); return r && [r.tipo, r.descricao, r.valor, r.data]; };
  assert.deepEqual(le('mercado 85,90'), ['despesa', 'Mercado', 85.9, '2026-12-23']);
  assert.deepEqual(le('85.90 mercado extra'), ['despesa', 'Mercado extra', 85.9, '2026-12-23']);
  assert.deepEqual(le('uber R$23 ontem'), ['despesa', 'Uber', 23, '2026-12-22']);
  assert.deepEqual(le('99 pop 23,50'), ['despesa', '99 pop', 23.5, '2026-12-23']);
  assert.deepEqual(le('tv 1.200 reais 10/12'), ['despesa', 'Tv', 1200, '2026-12-10']);
  assert.deepEqual(le('+500 freela'), ['receita', 'Freela', 500, '2026-12-23']);
  assert.deepEqual(le('recebi 300 pix'), ['receita', 'Pix', 300, '2026-12-23']);
  assert.equal(lerLinha('luz 90 28/12', '2027-01-05').data, '2026-12-28');
  for (const t of ['', 'mercado', '85,90', 'mercado 0', 'mercado 10 31/02']) assert.equal(le(t), null, t);
});

test('fechar e reabrir o mês', async () => {
  const db = new PGlite();
  globalThis.__devDb = {
    query: async (t, p = []) => (await db.query(t, p)).rows,
    transaction: fn => db.transaction(tx => fn({ query: async (t, p = []) => (await tx.query(t, p)).rows })),
  };
  const { sistema, comUsuario } = await import('../lib/db.js');
  const { acoes } = await import('../lib/acoes.js');
  const { lerEstado } = await import('../lib/estado.js');
  const [{ id: uid }] = await sistema(`insert into usuarios (email, nome, senha_hash) values ('a@a.com', 'A', 'x') returning id`);
  const roda = (acao, d) => comUsuario(uid, async tx => { const r = await acoes[acao]((t, p) => tx.query(t, p), d); return { r, e: await lerEstado(tx) }; });
  const mes = '2026-11';

  let { e } = await roda('salvarObjetivo', { tipo: 'reserva', nome: 'Viagem', valor_alvo: 5000, aporte_mensal: 100, inicio: mes });
  const objetivo_id = e.objetivos[0].id;
  await roda('toggleAporte', { objetivo_id, mes, valor: 100 });

  ({ e } = await roda('fecharMes', { mes, sobra: 250.5, destino: 'objetivo', objetivo_id }));
  assert.equal(e.fechamentos[mes].sobra, 250.5);
  assert.equal(e.aportes[0].valor, 350.5);
  await assert.rejects(roda('fecharMes', { mes, sobra: 1, destino: 'nada' }), /já está fechado/);
  await assert.rejects(roda('toggleAporte', { objetivo_id, mes, valor: 100 }), /Reabra o mês/);

  ({ e } = await roda('reabrirMes', { mes }));
  assert.equal(e.fechamentos[mes], undefined);
  assert.equal(e.aportes[0].valor, 100);

  ({ e } = await roda('fecharMes', { mes, sobra: -80, destino: 'proximo' }));
  assert.equal(e.fechamentos[mes].sobra, -80);
  await assert.rejects(roda('fecharMes', { mes: '2026-10', sobra: -80, destino: 'objetivo', objetivo_id }), /maior que zero/);
  ({ e } = await roda('restaurar', { estado: e }));
  assert.equal(e.fechamentos[mes].sobra, -80);

  const { r } = await roda('addLancamento', { tipo: 'despesa', descricao: 'Mercado', valor: 10, data: '2026-11-02' });
  ({ e } = await roda('addLancamento', { id: r.id, tipo: 'despesa', descricao: 'Feira', valor: 12, data: '2026-11-03' }));
  assert.deepEqual(e.lancamentos.map(l => [l.descricao, l.valor, l.data]), [['Feira', 12, '2026-11-03']]);
  await db.close();
});
