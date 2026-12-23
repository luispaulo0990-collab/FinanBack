import { Pool, neonConfig } from '@neondatabase/serverless';
import { SCHEMA, SCHEMA_PAPEL, SCHEMA_VERSION } from './schema.js';
import { log } from './log.js';

export class HttpError extends Error {
  constructor(status, message, extra) { super(message); this.status = status; Object.assign(this, extra); }
}

// Node 22 já tem WebSocket nativo; o driver da Neon usa para transações.
if (globalThis.WebSocket) neonConfig.webSocketConstructor = globalThis.WebSocket;

let pool = null;
let ready = null;
let papelOk = false;

/**
 * Adaptador do banco: { query(text, params) → rows, transaction(fn) }.
 * Em produção usa o Pool da Neon (conexão via pooler, reaproveitada entre
 * requisições na mesma instância). Localmente, o dev-server injeta o PGlite.
 */
function banco() {
  if (globalThis.__devDb) return globalThis.__devDb;
  if (!pool) {
    const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
    if (!url) throw new HttpError(500, 'Banco não configurado: defina a variável DATABASE_URL.');
    pool = new Pool({ connectionString: url, max: 5, idleTimeoutMillis: 20_000, connectionTimeoutMillis: 8_000 });
    pool.on('error', e => log('erro', 'pool', { mensagem: e.message }));
  }
  return {
    query: async (text, params = []) => (await pool.query(text, params)).rows,
    transaction: async fn => {
      const client = await pool.connect();
      try {
        await client.query('begin');
        const r = await fn({ query: async (t, p = []) => (await client.query(t, p)).rows });
        await client.query('commit');
        return r;
      } catch (e) {
        await client.query('rollback').catch(() => {});
        throw e;
      } finally { client.release(); }
    },
  };
}

async function migrar() {
  const db = banco();
  try {
    const r = await db.query(`select chave, valor from _meta where chave in ('schema_version', 'papel')`);
    const m = Object.fromEntries(r.map(x => [x.chave, x.valor]));
    if (Number(m.schema_version) >= SCHEMA_VERSION) { papelOk = m.papel === 'ok'; return; }
  } catch { /* primeira execução */ }
  const inicio = Date.now();
  for (const stmt of SCHEMA) await db.query(stmt);
  papelOk = true;
  for (const stmt of SCHEMA_PAPEL) {
    try { await db.query(stmt); }
    catch (e) { papelOk = false; log('aviso', 'migracao', { mensagem: 'Papel cp_app indisponível; usando RLS forçada no dono. ' + e.message }); break; }
  }
  // Confere se a troca de papel funciona de verdade.
  if (papelOk) {
    try { await db.transaction(async tx => { await tx.query('set local role cp_app'); }); }
    catch (e) { papelOk = false; log('aviso', 'migracao', { mensagem: 'set role cp_app falhou: ' + e.message }); }
  }
  await db.query(`insert into _meta (chave, valor) values ('schema_version', $1), ('papel', $2)
                  on conflict (chave) do update set valor = excluded.valor`, [String(SCHEMA_VERSION), papelOk ? 'ok' : 'nao']);
  log('info', 'migracao', { versao: SCHEMA_VERSION, papel: papelOk, ms: Date.now() - inicio });
}

function pronto() {
  if (!ready) ready = migrar().catch(e => { ready = null; throw e; });
  return ready;
}

/** Consulta de sistema (autenticação, limites, logs). Não use para dados do usuário. */
export async function sistema(text, params = []) {
  await pronto();
  return banco().query(text, params);
}

/**
 * Executa fn dentro de uma transação com o usuário definido para a RLS.
 * fn recebe tx.query(text, params) → rows.
 */
export async function comUsuario(userId, fn) {
  if (!userId) throw new HttpError(401, 'Faça login.');
  return comEscopo('app.user_id', userId, fn);
}
/** Igual, para os dados da empresa. Confira antes se o usuário é membro. */
export const comEmpresa = (empresaId, fn) => comEscopo('app.empresa_id', empresaId, fn);

async function comEscopo(chave, valor, fn) {
  await pronto();
  return banco().transaction(async tx => {
    await tx.query(`select set_config($1, $2, true)`, [chave, valor]);
    if (papelOk) await tx.query('set local role cp_app');
    return fn(tx);
  });
}

export async function saude() {
  const t = Date.now();
  await sistema('select 1');
  return { banco: 'ok', ms: Date.now() - t, rls_papel: papelOk };
}
