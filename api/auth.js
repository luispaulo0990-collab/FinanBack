import { rota, corpo } from '../lib/http.js';
import { usuarioDaSessao, entrar, criarConta, sair, cookieSair, trocarSenha, excluirConta } from '../lib/auth.js';
import { limitar, ipDe } from '../lib/ratelimit.js';
import { HttpError } from '../lib/db.js';

// GET  → { usuario }                      (usuário logado ou null)
// POST { acao: 'entrar', email, senha }
//      { acao: 'criar', nome, email, senha, aceite }
//      { acao: 'sair' }
//      { acao: 'trocarSenha', atual, nova }
//      { acao: 'excluirConta', senha }
export default rota(['GET', 'POST'], async (req, res) => {
  if (req.method === 'GET') return { usuario: await usuarioDaSessao(req) };
  const d = corpo(req), ip = ipDe(req);

  if (d.acao === 'entrar') {
    await limitar(`login:ip:${ip}`, 20, 900);
    await limitar(`login:email:${String(d.email || '').toLowerCase()}`, 8, 900);
    res.setHeader('Set-Cookie', await entrar(req, d.email, d.senha));
    return { ok: true };
  }
  if (d.acao === 'criar') {
    await limitar(`signup:ip:${ip}`, 5, 3600);
    res.setHeader('Set-Cookie', await criarConta(req, d));
    return { ok: true };
  }
  if (d.acao === 'sair') {
    await sair(req);
    res.setHeader('Set-Cookie', cookieSair());
    return { ok: true };
  }

  const usuario = await usuarioDaSessao(req);
  if (!usuario) throw new HttpError(401, 'Sua sessão expirou. Entre novamente.');
  if (d.acao === 'trocarSenha') {
    await limitar(`senha:u:${usuario.id}`, 5, 900);
    await trocarSenha(usuario, d.atual, d.nova);
    res.setHeader('Set-Cookie', cookieSair());
    return { ok: true };
  }
  if (d.acao === 'excluirConta') {
    await limitar(`senha:u:${usuario.id}`, 5, 900);
    await excluirConta(usuario, d.senha);
    res.setHeader('Set-Cookie', cookieSair());
    return { ok: true };
  }
  throw new HttpError(400, 'Ação desconhecida.');
}, { auth: false, limite: [60, 60] });
