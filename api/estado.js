import crypto from 'node:crypto';
import { rota } from '../lib/http.js';
import { lerEstado } from '../lib/estado.js';
import { comUsuario } from '../lib/db.js';

// GET → todos os dados do usuário. Usa ETag: se nada mudou, responde 304 sem corpo.
export default rota(['GET'], async (req, res, { usuario }) => {
  const estado = await comUsuario(usuario.id, tx => lerEstado(tx));
  const corpo = JSON.stringify({ ...estado, usuario: { nome: usuario.nome, email: usuario.email, papel: usuario.papel } });
  const etag = '"' + crypto.createHash('sha1').update(corpo).digest('base64url') + '"';
  res.setHeader('ETag', etag);
  res.setHeader('Cache-Control', 'private, no-cache');
  if (req.headers['if-none-match'] === etag) { res.statusCode = 304; return res.end(); }
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(corpo);
});
