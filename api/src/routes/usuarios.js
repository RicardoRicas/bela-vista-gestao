import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { one, query } from '../lib/db.js';
import { exigir, erro } from '../lib/auth.js';
import { auditar } from '../lib/auditoria.js';
import { validar, opcional, uuid } from '../lib/validar.js';

const CAMPOS = 'id, nome, email, perfil, parceiro_id, acesso_ate, ativo, atende, cor, comissao_pct, ultimo_login, criado_em';

const base = {
  nome: z.string().trim().min(2),
  email: z.string().trim().toLowerCase().email('e-mail inválido'),
  perfil: z.enum(['ADMIN', 'PROFISSIONAL', 'VENDEDORA', 'PARCEIRO']),
  parceiro_id: opcional(uuid),
  acesso_ate: opcional(z.coerce.date()),
  ativo: z.boolean().optional(),
  atende: z.boolean().optional(),
  cor: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'cor inválida').optional(),
  comissao_pct: z.coerce.number().min(0).max(100).optional(),
};

export default async function (app) {
  const admin = { preHandler: exigir('usuarios.gerenciar') };

  app.get('/', admin, async () => query(`SELECT ${CAMPOS} FROM usuarios ORDER BY ativo DESC, nome`));

  app.post('/', admin, async (req, reply) => {
    const d = validar(z.object({ ...base, senha: z.string().min(8, 'senha precisa ter pelo menos 8 caracteres') }), req.body);
    if (d.perfil === 'PARCEIRO' && !d.parceiro_id) throw erro(400, 'Escolha o salão parceiro desse usuário');
    if (await one('SELECT 1 FROM usuarios WHERE email = $1', [d.email])) throw erro(409, 'Já existe usuário com esse e-mail');
    const u = await one(
      `INSERT INTO usuarios (nome, email, senha_hash, perfil, parceiro_id, acesso_ate, atende, cor, comissao_pct)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,coalesce($9, 15)) RETURNING ${CAMPOS}`,
      [d.nome, d.email, await bcrypt.hash(d.senha, 11), d.perfil, d.perfil === 'PARCEIRO' ? d.parceiro_id : null,
       d.acesso_ate ?? null, ['PARCEIRO', 'VENDEDORA'].includes(d.perfil) ? false : d.atende ?? d.perfil === 'PROFISSIONAL',
       d.cor ?? '#c99a6b', d.comissao_pct ?? null]
    );
    await auditar(req, 'usuario.criado', 'usuario', u.id, { perfil: u.perfil, acesso_ate: u.acesso_ate });
    reply.code(201);
    return u;
  });

  app.put('/:id', admin, async (req) => {
    const id = validar(uuid, req.params.id);
    const d = validar(z.object({ ...base, senha: opcional(z.string().min(8, 'senha precisa ter pelo menos 8 caracteres')) }), req.body);
    if (d.perfil === 'PARCEIRO' && !d.parceiro_id) throw erro(400, 'Escolha o salão parceiro desse usuário');
    if (id === req.usuario.id && (d.ativo === false || d.perfil !== 'ADMIN')) {
      throw erro(400, 'Você não pode desativar nem rebaixar o seu próprio usuário');
    }
    const u = await one(
      `UPDATE usuarios SET nome=$2, email=$3, perfil=$4, parceiro_id=$5, acesso_ate=$6, ativo=COALESCE($7, ativo),
       atende=COALESCE($8, atende), cor=COALESCE($9, cor), comissao_pct=COALESCE($10, comissao_pct)
       WHERE id=$1 RETURNING ${CAMPOS}`,
      [id, d.nome, d.email, d.perfil, d.perfil === 'PARCEIRO' ? d.parceiro_id : null, d.acesso_ate ?? null, d.ativo ?? null,
       d.perfil === 'PARCEIRO' || d.perfil === 'VENDEDORA' ? false : d.atende ?? null, d.cor ?? null, d.comissao_pct ?? null]
    );
    if (!u) throw erro(404, 'Usuário não encontrado');
    if (d.senha) await query('UPDATE usuarios SET senha_hash=$2 WHERE id=$1', [id, await bcrypt.hash(d.senha, 11)]);
    await auditar(req, 'usuario.alterado', 'usuario', id, { perfil: u.perfil, ativo: u.ativo, senha_trocada: !!d.senha });
    return u;
  });
}
