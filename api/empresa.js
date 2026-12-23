import { rota, corpo } from '../lib/http.js';
import { limitar } from '../lib/ratelimit.js';
import { carregar, executar, comprovante } from '../lib/empresa.js';

// GET                    → dados da empresa do usuário (empresa: null se não tiver)
// GET ?comprovante=<id>  → arquivo do comprovante
// POST { acao, dados }   → { resultado, estado }
export default rota(['GET', 'POST'], async (req, res, { usuario }) => {
  if (req.method === 'GET') {
    const id = new URL(req.url, 'http://x').searchParams.get('comprovante');
    if (!id) return carregar(usuario);
    const c = await comprovante(usuario, id);
    res.setHeader('Content-Type', c.tipo);
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(c.nome)}`);
    res.end(Buffer.from(c.dados, 'base64'));
    return;
  }
  const { acao, dados } = corpo(req);
  if (acao === 'convidar' || acao === 'aceitarConvite') await limitar(`convite:u:${usuario.id}`, 20, 3600);
  return executar(usuario, acao, dados || {});
});
