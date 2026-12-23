import crypto from 'node:crypto';
import { promisify } from 'node:util';
import { sistema, comUsuario, HttpError } from './db.js';
import { CATEGORIAS_PADRAO } from './schema.js';
import { sairDaEmpresa } from './empresa.js';

const scrypt = promisify(crypto.scrypt);
const DIAS_SESSAO = 30;
const producao = () => !!process.env.VERCEL;
// Prefixo __Host- impede que subdomínios sobrescrevam o cookie (exige HTTPS).
const COOKIE = () => (producao() ? '__Host-cp_sessao' : 'cp_sessao');

// ----- senha (scrypt, sal aleatório) -----
export async function hashSenha(senha) {
  const sal = crypto.randomBytes(16);
  const h = await scrypt(senha, sal, 64, { N: 16384, r: 8, p: 1 });
  return `scrypt$${sal.toString('base64url')}$${h.toString('base64url')}`;
}
async function conferirSenha(senha, armazenado) {
  const [alg, sal, h] = String(armazenado).split('$');
  if (alg !== 'scrypt') return false;
  const calc = await scrypt(senha, Buffer.from(sal, 'base64url'), 64, { N: 16384, r: 8, p: 1 });
  const esperado = Buffer.from(h, 'base64url');
  return esperado.length === calc.length && crypto.timingSafeEqual(esperado, calc);
}
// Hash falso para igualar o tempo de resposta quando o e-mail não existe.
let hashFalso = null;

export function validarSenha(senha) {
  if (typeof senha !== 'string' || senha.length < 8) throw new HttpError(400, 'A senha precisa ter pelo menos 8 caracteres.');
  if (senha.length > 200) throw new HttpError(400, 'Senha muito longa.');
  if (!/[a-zA-Z]/.test(senha) || !/\d/.test(senha)) throw new HttpError(400, 'Use letras e números na senha.');
}
export function validarEmail(email) {
  const e = String(email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e) || e.length > 200) throw new HttpError(400, 'Informe um e-mail válido.');
  return e;
}

// ----- cookies -----
function lerCookie(req, nome) {
  for (const part of (req.headers.cookie || '').split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === nome) return decodeURIComponent(v.join('='));
  }
  return null;
}
const sha = t => crypto.createHash('sha256').update(t).digest('hex');

function cookieSessao(token) {
  return `${COOKIE()}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${DIAS_SESSAO * 86400}${producao() ? '; Secure' : ''}`;
}
export const cookieSair = () => `${COOKIE()}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${producao() ? '; Secure' : ''}`;

// ----- sessões (guardadas no Neon, podem ser revogadas) -----
async function criarSessao(req, userId) {
  const token = crypto.randomBytes(32).toString('base64url');
  await sistema(`insert into sessoes (token_hash, user_id, expira_em, ip, user_agent) values ($1, $2, now() + ($3 || ' days')::interval, $4, $5)`,
    [sha(token), userId, String(DIAS_SESSAO), String(req.headers['x-real-ip'] || req.headers['x-forwarded-for'] || '').split(',')[0].slice(0, 64), String(req.headers['user-agent'] || '').slice(0, 300)]);
  if (Math.random() < 0.05) sistema(`delete from sessoes where expira_em < now()`).catch(() => {});
  return cookieSessao(token);
}

/** Usuário da sessão atual ou null. */
export async function usuarioDaSessao(req) {
  const token = lerCookie(req, COOKIE());
  if (!token || token.length > 100) return null;
  const r = await sistema(
    `select u.id, u.email, u.nome, u.papel from sessoes s join usuarios u on u.id = s.user_id
     where s.token_hash = $1 and s.expira_em > now()`, [sha(token)]);
  return r[0] || null;
}

export async function entrar(req, email, senha) {
  email = validarEmail(email);
  const r = await sistema(`select id, senha_hash from usuarios where email = $1`, [email]);
  hashFalso ||= await hashSenha('senha-falsa-123');
  const ok = await conferirSenha(String(senha || ''), r[0]?.senha_hash || hashFalso);
  if (!r[0] || !ok) throw new HttpError(401, 'E-mail ou senha incorretos.');
  await sistema(`update usuarios set ultimo_login_em = now() where id = $1`, [r[0].id]);
  return criarSessao(req, r[0].id);
}

export async function criarConta(req, { nome, email, senha, aceite }) {
  if (process.env.ALLOW_SIGNUP === 'false') {
    const n = await sistema(`select count(*)::int as n from usuarios`);
    if (n[0].n > 0) throw new HttpError(403, 'Novos cadastros estão fechados no momento.');
  }
  nome = String(nome || '').trim().slice(0, 80);
  if (nome.length < 2) throw new HttpError(400, 'Informe seu nome.');
  email = validarEmail(email);
  validarSenha(senha);
  if (aceite !== true) throw new HttpError(400, 'É preciso aceitar os Termos de Uso e a Política de Privacidade.');
  const existe = await sistema(`select 1 from usuarios where email = $1`, [email]);
  if (existe.length) throw new HttpError(409, 'Já existe uma conta com esse e-mail. Tente entrar.');
  // O primeiro usuário vira administrador (vê os logs de erro).
  const total = await sistema(`select count(*)::int as n from usuarios`);
  const r = await sistema(`insert into usuarios (email, nome, senha_hash, papel) values ($1, $2, $3, $4) returning id`,
    [email, nome, await hashSenha(senha), total[0].n === 0 ? 'admin' : 'usuario']);
  const id = r[0].id;
  await comUsuario(id, async tx => {
    for (const [i, c] of CATEGORIAS_PADRAO.entries()) await tx.query(`insert into categorias (nome, ordem) values ($1, $2)`, [c, i]);
    await tx.query(`insert into config (chave, valor) values ('metaPct', '10'::jsonb), ('metaFixo', 'null'::jsonb), ('orcamentos', '{}'::jsonb)`);
  });
  return criarSessao(req, id);
}

export async function sair(req) {
  const token = lerCookie(req, COOKIE());
  if (token) await sistema(`delete from sessoes where token_hash = $1`, [sha(token)]);
}

export async function trocarSenha(usuario, atual, nova) {
  validarSenha(nova);
  const r = await sistema(`select senha_hash from usuarios where id = $1`, [usuario.id]);
  if (!(await conferirSenha(String(atual || ''), r[0].senha_hash))) throw new HttpError(400, 'A senha atual está incorreta.');
  await sistema(`update usuarios set senha_hash = $2 where id = $1`, [usuario.id, await hashSenha(nova)]);
  await sistema(`delete from sessoes where user_id = $1`, [usuario.id]); // encerra outras sessões
}

export async function excluirConta(usuario, senha) {
  const r = await sistema(`select senha_hash from usuarios where id = $1`, [usuario.id]);
  if (!(await conferirSenha(String(senha || ''), r[0].senha_hash))) throw new HttpError(400, 'Senha incorreta.');
  await sairDaEmpresa(usuario);
  // Apaga os dados dentro do contexto do usuário (respeitando a RLS) e depois a conta.
  await comUsuario(usuario.id, async tx => {
    for (const t of ['aportes', 'objetivos', 'metas_gasto', 'pagos', 'faturas_pagas', 'compras_cartao', 'cartoes', 'lancamentos', 'recorrentes', 'regras_categoria', 'categorias', 'config']) await tx.query(`delete from ${t}`);
  });
  await sistema(`delete from usuarios where id = $1`, [usuario.id]);
}
