import { z } from 'zod';
import { one, query } from '../lib/db.js';
import { exigir, erro } from '../lib/auth.js';
import { auditar } from '../lib/auditoria.js';
import { validar, opcional, uuid, cpfValido } from '../lib/validar.js';
import { pode } from '../lib/permissoes.js';

const ORIGENS = ['INSTAGRAM', 'GOOGLE', 'SITE', 'INDICACAO', 'PARCEIRO', 'CAMPANHA', 'OUTRO'];
const soDigitos = (v) => (typeof v === 'string' ? v.replace(/\D/g, '') || null : v);

const schema = z.object({
  nome: z.string().trim().min(2, 'informe o nome completo'),
  cpf: z.preprocess(soDigitos, z.string().refine(cpfValido, 'CPF inválido').nullable().optional()),
  data_nascimento: opcional(z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'data inválida')),
  telefone: opcional(z.string().trim()),
  whatsapp: opcional(z.string().trim()),
  email: opcional(z.string().trim().email('e-mail inválido')),
  instagram: opcional(z.string().trim()),
  cep: opcional(z.string().trim()),
  endereco: opcional(z.string().trim()),
  cidade: opcional(z.string().trim()),
  profissao: opcional(z.string().trim()),
  origem: z.enum(ORIGENS).default('OUTRO'),
  parceiro_id: opcional(uuid),
  vendedora_id: opcional(uuid),
  observacoes: opcional(z.string()),
  aceita_marketing: z.boolean().default(false),
  consentimento_lgpd: z.boolean().default(false),
});

const COLUNAS = ['nome', 'cpf', 'data_nascimento', 'telefone', 'whatsapp', 'email', 'instagram', 'cep',
  'endereco', 'cidade', 'profissao', 'origem', 'parceiro_id', 'vendedora_id', 'observacoes', 'aceita_marketing'];

const ehParceiro = (req) => req.usuario.perfil === 'PARCEIRO';

export default async function (app) {
  const ver = { preHandler: exigir('clientes.ver', 'clientes.indicar') };
  const editar = { preHandler: exigir('clientes.editar', 'clientes.indicar') };

  app.get('/', ver, async (req) => {
    const busca = String(req.query.busca || '').trim();
    const pagina = Math.max(1, Number(req.query.pagina) || 1);
    const params = [];
    const where = ['c.ativo'];
    if (busca) {
      params.push(`%${busca.toLowerCase()}%`);
      const dig = busca.replace(/\D/g, '');
      let cond = `lower(c.nome) LIKE $${params.length}`;
      if (dig.length >= 3) {
        params.push(`%${dig}%`);
        cond += ` OR c.cpf LIKE $${params.length}
          OR regexp_replace(coalesce(c.telefone,'') || ' ' || coalesce(c.whatsapp,''), '\\D', '', 'g') LIKE $${params.length}`;
      }
      where.push(`(${cond})`);
    }
    if (ehParceiro(req)) {
      params.push(req.usuario.parceiro_id);
      where.push(`c.parceiro_id = $${params.length}`);
    }
    if (req.query.parceiro_id && !ehParceiro(req)) {
      params.push(validar(uuid, req.query.parceiro_id));
      where.push(`c.parceiro_id = $${params.length}`);
    }
    const campos = ehParceiro(req)
      ? 'c.id, c.nome, coalesce(c.whatsapp, c.telefone) AS telefone, c.criado_em'
      : `c.id, c.nome, c.telefone, c.whatsapp, c.email, c.origem, c.data_nascimento, c.criado_em,
         p.nome AS parceiro_nome, c.consentimento_lgpd_em IS NOT NULL AS tem_consentimento`;
    const sql = `SELECT ${campos}, count(*) OVER()::int AS total
      FROM clientes c LEFT JOIN parceiros p ON p.id = c.parceiro_id
      WHERE ${where.join(' AND ')} ORDER BY c.nome LIMIT 30 OFFSET ${(pagina - 1) * 30}`;
    const rows = await query(sql, params);
    return { total: rows[0]?.total ?? 0, pagina, itens: rows.map(({ total, ...r }) => r) };
  });

  app.post('/', editar, async (req, reply) => {
    const d = validar(schema, req.body);
    if (ehParceiro(req)) {
      d.origem = 'PARCEIRO';
      d.parceiro_id = req.usuario.parceiro_id;
      d.vendedora_id = null;
    } else if (req.usuario.perfil === 'VENDEDORA' && !d.vendedora_id) {
      d.vendedora_id = req.usuario.id;
    }
    if (d.origem === 'PARCEIRO' && !d.parceiro_id) throw erro(400, 'Escolha qual salão parceiro indicou a cliente');
    if (d.cpf && (await one('SELECT 1 FROM clientes WHERE cpf = $1', [d.cpf]))) throw erro(409, 'Já existe cliente com esse CPF');

    const vals = COLUNAS.map((c) => d[c] ?? null);
    const c = await one(
      `INSERT INTO clientes (${COLUNAS.join(',')}, consentimento_lgpd_em, criado_por)
       VALUES (${COLUNAS.map((_, i) => `$${i + 1}`).join(',')}, $${COLUNAS.length + 1}, $${COLUNAS.length + 2})
       RETURNING id, nome`,
      [...vals, d.consentimento_lgpd ? new Date() : null, req.usuario.id]
    );
    await auditar(req, 'cliente.criado', 'cliente', c.id);
    reply.code(201);
    return c;
  });

  app.get('/:id', ver, async (req) => {
    const id = validar(uuid, req.params.id);
    const c = await one(
      `SELECT c.*, p.nome AS parceiro_nome, v.nome AS vendedora_nome,
        (SELECT count(*)::int FROM anamneses a WHERE a.cliente_id = c.id) AS total_anamneses,
        (SELECT count(*)::int FROM fotos f WHERE f.cliente_id = c.id) AS total_fotos,
        (SELECT count(*)::int FROM termos_assinados t WHERE t.cliente_id = c.id) AS total_termos
       FROM clientes c
       LEFT JOIN parceiros p ON p.id = c.parceiro_id
       LEFT JOIN usuarios v ON v.id = c.vendedora_id
       WHERE c.id = $1`, [id]);
    if (!c) throw erro(404, 'Cliente não encontrada');
    if (ehParceiro(req)) {
      if (c.parceiro_id !== req.usuario.parceiro_id) throw erro(404, 'Cliente não encontrada');
      return { id: c.id, nome: c.nome, telefone: c.whatsapp || c.telefone, criado_em: c.criado_em };
    }
    if (!pode(req.usuario.perfil, 'saude.ver')) {
      delete c.total_anamneses; delete c.total_fotos; delete c.total_termos;
    }
    await auditar(req, 'cliente.visualizado', 'cliente', id);
    return c;
  });

  app.put('/:id', { preHandler: exigir('clientes.editar') }, async (req) => {
    const id = validar(uuid, req.params.id);
    const d = validar(schema, req.body);
    if (d.origem === 'PARCEIRO' && !d.parceiro_id) throw erro(400, 'Escolha qual salão parceiro indicou a cliente');
    if (d.cpf && (await one('SELECT 1 FROM clientes WHERE cpf = $1 AND id <> $2', [d.cpf, id]))) {
      throw erro(409, 'Já existe outra cliente com esse CPF');
    }
    const sets = COLUNAS.map((c, i) => `${c} = $${i + 2}`).join(', ');
    const c = await one(
      `UPDATE clientes SET ${sets},
         consentimento_lgpd_em = CASE WHEN $${COLUNAS.length + 2} THEN coalesce(consentimento_lgpd_em, now()) ELSE NULL END,
         atualizado_em = now()
       WHERE id = $1 RETURNING id, nome`,
      [id, ...COLUNAS.map((k) => d[k] ?? null), d.consentimento_lgpd]
    );
    if (!c) throw erro(404, 'Cliente não encontrada');
    await auditar(req, 'cliente.alterado', 'cliente', id);
    return c;
  });

  // Inativa (não apaga): prontuário precisa ser guardado
  app.delete('/:id', { preHandler: exigir('clientes.excluir') }, async (req) => {
    const id = validar(uuid, req.params.id);
    const c = await one('UPDATE clientes SET ativo = false, atualizado_em = now() WHERE id = $1 RETURNING id', [id]);
    if (!c) throw erro(404, 'Cliente não encontrada');
    await auditar(req, 'cliente.inativado', 'cliente', id);
    return { ok: true };
  });
}
