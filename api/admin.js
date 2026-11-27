import { rota } from '../lib/http.js';
import { sistema } from '../lib/db.js';

// GET → últimos erros registrados e números gerais. Só para administrador.
export default rota(['GET'], async () => {
  const [erros, resumo] = await Promise.all([
    sistema(`select id, to_char(criado_em at time zone 'America/Sao_Paulo', 'DD/MM HH24:MI') as quando, origem, nivel, mensagem, rota, request_id
             from erros order by criado_em desc limit 100`),
    sistema(`select (select count(*)::int from usuarios) as usuarios,
                    (select count(*)::int from sessoes where expira_em > now()) as sessoes_ativas,
                    (select count(*)::int from erros where criado_em > now() - interval '24 hours') as erros_24h`),
  ]);
  return { erros, resumo: resumo[0] };
}, { admin: true });
