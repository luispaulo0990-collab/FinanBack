// Logs estruturados (JSON por linha): aparecem em Vercel → Logs e podem ser
// enviados para qualquer serviço de observabilidade via Log Drains.
export function log(nivel, evento, dados = {}) {
  const linha = JSON.stringify({ t: new Date().toISOString(), nivel, evento, ...dados });
  if (nivel === 'erro') console.error(linha); else if (nivel === 'aviso') console.warn(linha); else console.log(linha);
}

/** Registra um erro também no banco (tabela erros), sem nunca derrubar a requisição. */
export async function registrarErro({ origem, mensagem, detalhe, userId, rota, requestId, nivel = 'erro' }) {
  log(nivel, origem, { mensagem, rota, requestId, userId, detalhe });
  try {
    const { sistema } = await import('./db.js');
    await sistema(
      `insert into erros (origem, nivel, mensagem, detalhe, user_id, rota, request_id) values ($1,$2,$3,$4::jsonb,$5,$6,$7)`,
      [origem, nivel, String(mensagem).slice(0, 2000), JSON.stringify(detalhe ?? null).slice(0, 8000), userId || null, rota || null, requestId || null]);
    // Mantém só os últimos 90 dias.
    if (Math.random() < 0.02) await sistema(`delete from erros where criado_em < now() - interval '90 days'`);
  } catch (e) {
    console.error(JSON.stringify({ nivel: 'erro', evento: 'registrar_erro_falhou', mensagem: e.message }));
  }
}
