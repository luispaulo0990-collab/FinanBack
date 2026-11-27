import { rota } from '../lib/http.js';
import { saude } from '../lib/db.js';

// GET /api/saude → verificação de funcionamento (para monitoramento externo).
export default rota(['GET'], async (req, res) => {
  try {
    return { ok: true, ...(await saude()), regiao: process.env.VERCEL_REGION || 'local', versao: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) || 'dev' };
  } catch (e) {
    res.status(503); return { ok: false, banco: 'indisponível' };
  }
}, { auth: false, limite: [30, 60] });
