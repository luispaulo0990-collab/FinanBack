import { rota, corpo } from '../lib/http.js';
import { acoes } from '../lib/acoes.js';
import { lerEstado } from '../lib/estado.js';
import { comUsuario, HttpError } from '../lib/db.js';
import { limitar } from '../lib/ratelimit.js';

// POST { acao: 'addLancamento', dados: {...} } → { resultado, estado }
// A ação e a leitura do estado rodam na mesma transação, com RLS do usuário.
export default rota(['POST'], async (req, res, { usuario }) => {
  const { acao, dados } = corpo(req);
  const fn = Object.hasOwn(acoes, acao) ? acoes[acao] : null;
  if (!fn) throw new HttpError(400, 'Ação desconhecida.');
  if (acao === 'importar' || acao === 'restaurar') await limitar(`import:u:${usuario.id}`, 20, 3600);
  return comUsuario(usuario.id, async tx => {
    const q = (t, p) => tx.query(t, p);
    const resultado = await fn(q, dados || {});
    return { resultado: resultado ?? null, estado: await lerEstado(tx) };
  });
});
