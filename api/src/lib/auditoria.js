import { query } from './db.js';

export async function auditar(req, acao, entidade = null, entidadeId = null, detalhes = null) {
  try {
    await query(
      'INSERT INTO auditoria (usuario_id, acao, entidade, entidade_id, detalhes, ip) VALUES ($1,$2,$3,$4,$5,$6)',
      [req.usuario?.id ?? null, acao, entidade, entidadeId ? String(entidadeId) : null, detalhes, req.ip]
    );
  } catch (e) {
    req.log.error({ err: e }, 'falha ao gravar auditoria');
  }
}
