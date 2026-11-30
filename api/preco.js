import { rota } from '../lib/http.js';
import { buscarPreco } from '../lib/precos.js';
import { limitar } from '../lib/ratelimit.js';

// GET /api/preco?q=iphone 16 128gb → preço médio, faixa e exemplos encontrados na web.
export default rota(['GET'], async (req, res, { usuario }) => {
  await limitar(`preco:u:${usuario.id}`, 15, 600);
  const q = req.query?.q ?? new URL(req.url, 'http://x').searchParams.get('q');
  const r = await buscarPreco(q);
  res.setHeader('Cache-Control', 'private, max-age=600');
  return r;
});
