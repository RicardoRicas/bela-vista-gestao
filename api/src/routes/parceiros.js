import { z } from 'zod';
import { one, query } from '../lib/db.js';
import { exigir, erro } from '../lib/auth.js';
import { auditar } from '../lib/auditoria.js';
import { validar, opcional, uuid } from '../lib/validar.js';

const schema = z.object({
  nome: z.string().trim().min(2),
  responsavel: opcional(z.string().trim()),
  telefone: opcional(z.string().trim()),
  email: opcional(z.string().trim().email('e-mail inválido')),
  comissao_pct: z.coerce.number().min(0).max(100).default(0),
  observacoes: opcional(z.string()),
  ativo: z.boolean().optional(),
});

export default async function (app) {
  app.get('/', { preHandler: exigir('parceiros.ver') }, async () =>
    query(`SELECT p.*, (SELECT count(*)::int FROM clientes c WHERE c.parceiro_id = p.id) AS total_indicacoes
           FROM parceiros p ORDER BY p.ativo DESC, p.nome`));

  app.post('/', { preHandler: exigir('parceiros.gerenciar') }, async (req, reply) => {
    const d = validar(schema, req.body);
    const p = await one(
      `INSERT INTO parceiros (nome, responsavel, telefone, email, comissao_pct, observacoes)
       VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
      [d.nome, d.responsavel, d.telefone, d.email, d.comissao_pct, d.observacoes]
    );
    await auditar(req, 'parceiro.criado', 'parceiro', p.id);
    reply.code(201);
    return p;
  });

  app.put('/:id', { preHandler: exigir('parceiros.gerenciar') }, async (req) => {
    const id = validar(uuid, req.params.id);
    const d = validar(schema, req.body);
    const p = await one(
      `UPDATE parceiros SET nome=$2, responsavel=$3, telefone=$4, email=$5, comissao_pct=$6, observacoes=$7,
       ativo=COALESCE($8, ativo) WHERE id=$1 RETURNING *`,
      [id, d.nome, d.responsavel, d.telefone, d.email, d.comissao_pct, d.observacoes, d.ativo ?? null]
    );
    if (!p) throw erro(404, 'Parceiro não encontrado');
    await auditar(req, 'parceiro.alterado', 'parceiro', id);
    return p;
  });
}
