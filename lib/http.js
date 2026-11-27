import crypto from 'node:crypto';
import { usuarioDaSessao } from './auth.js';
import { limitar, ipDe } from './ratelimit.js';
import { registrarErro, log } from './log.js';

/**
 * Envolve um handler da Vercel com: método permitido, proteção contra CSRF
 * (Origin), sessão, rate limit, request id, logs e tratamento de erros.
 *
 * opts.auth      exige usuário logado (padrão true)
 * opts.admin     exige papel admin
 * opts.limite    [chamadas, segundos] por usuário (ou IP, se anônimo)
 */
export function rota(metodos, fn, { auth = true, admin = false, limite = [240, 60] } = {}) {
  return async (req, res) => {
    const requestId = req.headers['x-vercel-id'] || crypto.randomUUID();
    const inicio = Date.now();
    const rotaNome = (req.url || '').split('?')[0];
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Request-Id', requestId);
    let usuario = null;
    try {
      if (!metodos.includes(req.method)) return res.status(405).json({ erro: 'Método não permitido.' });
      if (req.method !== 'GET' && !origemValida(req)) return res.status(403).json({ erro: 'Origem da requisição não permitida.' });
      if (auth || admin) {
        usuario = await usuarioDaSessao(req);
        if (!usuario) return res.status(401).json({ erro: 'Sua sessão expirou. Entre novamente.' });
        if (admin && usuario.papel !== 'admin') return res.status(403).json({ erro: 'Acesso restrito ao administrador.' });
      }
      if (limite) await limitar(`api:${usuario ? 'u:' + usuario.id : 'ip:' + ipDe(req)}`, limite[0], limite[1]);
      const out = await fn(req, res, { usuario, requestId });
      if (out !== undefined && !res.headersSent) res.status(200).json(out);
    } catch (e) {
      if (e.status === 429 && e.retryAfter) res.setHeader('Retry-After', String(e.retryAfter));
      if (!e.status || e.status >= 500) {
        await registrarErro({ origem: 'api', mensagem: e.message, detalhe: { stack: e.stack?.split('\n').slice(0, 6) }, userId: usuario?.id, rota: rotaNome, requestId });
      }
      if (!res.headersSent) res.status(e.status || 500).json({ erro: e.status ? e.message : 'Algo deu errado no servidor. Já registramos o erro; tente de novo em instantes.', requestId });
    } finally {
      log('info', 'req', { metodo: req.method, rota: rotaNome, status: res.statusCode, ms: Date.now() - inicio, requestId });
    }
  };
}

function origemValida(req) {
  const origem = req.headers.origin;
  if (!origem) return true; // navegadores antigos / chamadas same-origin sem Origin
  try { return new URL(origem).host === req.headers.host; } catch { return false; }
}

export function corpo(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  try { return JSON.parse(req.body || '{}'); } catch { return {}; }
}
