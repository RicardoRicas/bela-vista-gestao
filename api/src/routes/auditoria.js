import { query } from '../lib/db.js';
import { exigir } from '../lib/auth.js';
import { validar, uuid } from '../lib/validar.js';

export default async function (app) {
  app.get('/', { preHandler: exigir('auditoria.ver') }, async (req) => {
    const params = [];
    const where = [];
    if (req.query.cliente_id) {
      params.push(validar(uuid, req.query.cliente_id));
      where.push(`a.entidade = 'cliente' AND a.entidade_id = $${params.length}`);
    }
    if (req.query.usuario_id) {
      params.push(validar(uuid, req.query.usuario_id));
      where.push(`a.usuario_id = $${params.length}`);
    }
    return query(
      `SELECT a.*, u.nome AS usuario_nome, c.nome AS cliente_nome
       FROM auditoria a
       LEFT JOIN usuarios u ON u.id = a.usuario_id
       LEFT JOIN clientes c ON a.entidade = 'cliente' AND c.id::text = a.entidade_id
       ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
       ORDER BY a.criado_em DESC LIMIT 300`, params);
  });
}
