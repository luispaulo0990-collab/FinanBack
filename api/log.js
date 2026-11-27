import { rota, corpo } from '../lib/http.js';
import { registrarErro } from '../lib/log.js';
import { usuarioDaSessao } from '../lib/auth.js';

// POST { mensagem, pagina, stack } — erros de JavaScript no navegador.
export default rota(['POST'], async (req, res, { requestId }) => {
  const d = corpo(req);
  const usuario = await usuarioDaSessao(req).catch(() => null);
  await registrarErro({
    origem: 'navegador',
    mensagem: String(d.mensagem || 'erro sem mensagem').slice(0, 500),
    detalhe: { pagina: String(d.pagina || '').slice(0, 200), stack: String(d.stack || '').slice(0, 2000), ua: String(req.headers['user-agent'] || '').slice(0, 200) },
    userId: usuario?.id, rota: String(d.pagina || '').slice(0, 200), requestId,
  });
  res.status(204).end();
}, { auth: false, limite: [20, 300] });
