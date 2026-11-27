import { sistema, HttpError } from './db.js';

/**
 * Rate limit por janela fixa, guardado no Postgres (vale para todas as
 * instâncias da Vercel ao mesmo tempo).
 * @param {string} chave  ex.: "login:ip:1.2.3.4"
 * @param {number} limite máximo de chamadas na janela
 * @param {number} segundos tamanho da janela
 */
export async function limitar(chave, limite, segundos) {
  const janela = new Date(Math.floor(Date.now() / (segundos * 1000)) * segundos * 1000).toISOString();
  const r = await sistema(
    `insert into rate_limits (chave, janela, n) values ($1, $2, 1)
     on conflict (chave, janela) do update set n = rate_limits.n + 1
     returning n`, [chave, janela]);
  if (Math.random() < 0.01) sistema(`delete from rate_limits where janela < now() - interval '1 day'`).catch(() => {});
  const n = r[0].n;
  if (n > limite) {
    const fim = new Date(janela).getTime() + segundos * 1000;
    throw new HttpError(429, 'Muitas tentativas. Aguarde um pouco e tente de novo.', { retryAfter: Math.ceil((fim - Date.now()) / 1000) });
  }
  return { restantes: limite - n };
}

export function ipDe(req) {
  return String(req.headers['x-real-ip'] || req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'desconhecido').split(',')[0].trim();
}
