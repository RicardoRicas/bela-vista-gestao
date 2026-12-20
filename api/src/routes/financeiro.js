// Fase 4: vendas, pagamentos, caixa e comissões
import { z } from 'zod';
import { one, query, pool } from '../lib/db.js';
import { exigir, erro } from '../lib/auth.js';
import { auditar } from '../lib/auditoria.js';
import { validar, opcional, uuid } from '../lib/validar.js';
import { pode } from '../lib/permissoes.js';
import { TZ } from '../lib/tz.js';

const HOJE = `(now() AT TIME ZONE '${TZ}')::date`;
const dataISO = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'data inválida');
export const FORMAS = ['PIX', 'DINHEIRO', 'CREDITO', 'DEBITO'];

export const VENDA_SQL = `
  SELECT v.*, c.nome AS cliente_nome, u.nome AS vendedora_nome, pa.nome AS parceiro_nome,
         coalesce(pg.recebido, 0)::numeric(10,2) AS recebido,
         (v.valor_total - coalesce(pg.recebido, 0))::numeric(10,2) AS saldo,
         round(v.valor_total * v.vendedora_pct / 100, 2) AS comissao_vendedora,
         round(v.valor_total * v.parceiro_pct / 100, 2) AS comissao_parceiro,
         coalesce(pg.lista, '[]'::json) AS pagamentos
  FROM vendas v
  JOIN clientes c ON c.id = v.cliente_id
  LEFT JOIN usuarios u ON u.id = v.vendedora_id
  LEFT JOIN parceiros pa ON pa.id = v.parceiro_id
  LEFT JOIN LATERAL (
    SELECT sum(valor) AS recebido,
           json_agg(json_build_object('id', id, 'forma', forma, 'valor', valor, 'parcelas', parcelas,
                    'recebido_em', recebido_em, 'observacoes', observacoes) ORDER BY recebido_em) AS lista
    FROM pagamentos WHERE venda_id = v.id) pg ON true`;

export const vendaDetalhada = (id) => one(`${VENDA_SQL} WHERE v.id = $1`, [id]);

export const schemaPagamento = z.object({
  forma: z.enum(FORMAS),
  valor: z.coerce.number().positive('valor precisa ser maior que zero'),
  parcelas: z.coerce.number().int().min(1).max(24).default(1),
  recebido_em: opcional(z.coerce.date()),
  observacoes: opcional(z.string().trim()),
});

// Cria a venda já com os padrões de comissão (vendedora: % do cadastro; salão: % do parceiro da cliente)
export async function criarVenda(req, clienteId, d, db = { query: (t, p) => pool.query(t, p) }) {
  const cli = (await db.query(
    `SELECT c.parceiro_id, p.comissao_pct FROM clientes c LEFT JOIN parceiros p ON p.id = c.parceiro_id AND p.ativo WHERE c.id = $1`,
    [clienteId])).rows[0];
  const vendedoraId = d.vendedora_id ?? (req.usuario.perfil === 'VENDEDORA' ? req.usuario.id : null);
  let vendPct = 0;
  if (vendedoraId) {
    const v = (await db.query('SELECT comissao_pct FROM usuarios WHERE id = $1', [vendedoraId])).rows[0];
    if (!v) throw erro(400, 'Vendedora não encontrada');
    vendPct = d.vendedora_pct ?? v.comissao_pct;
  }
  const parceiroId = cli?.comissao_pct !== null && cli?.comissao_pct !== undefined ? cli.parceiro_id : null;
  const parcPct = parceiroId ? d.parceiro_pct ?? cli.comissao_pct : 0;
  const desconto = d.desconto ?? 0;
  if (desconto > d.valor_bruto) throw erro(400, 'O desconto não pode ser maior que o valor');
  const venda = (await db.query(
    `INSERT INTO vendas (cliente_id, data, descricao, pacote_id, procedimento_id, agendamento_id, valor_bruto, desconto,
       vendedora_id, vendedora_pct, parceiro_id, parceiro_pct, observacoes, criado_por)
     VALUES ($1, coalesce($2::date, ${HOJE}), $3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING id, valor_total`,
    [clienteId, d.data, d.descricao, d.pacote_id ?? null, d.procedimento_id ?? null, d.agendamento_id ?? null,
     d.valor_bruto, desconto, vendedoraId, vendPct, parceiroId, parcPct, d.observacoes ?? null, req.usuario.id])).rows[0];
  if (d.pagamento) await registrarPagamento(req, venda.id, d.pagamento, db);
  return venda;
}

export async function registrarPagamento(req, vendaId, p, db = { query: (t, x) => pool.query(t, x) }) {
  if (p.forma !== 'CREDITO') p.parcelas = 1;
  const v = (await db.query(
    `SELECT v.status, v.valor_total - coalesce((SELECT sum(valor) FROM pagamentos WHERE venda_id = v.id), 0) AS saldo
     FROM vendas v WHERE v.id = $1 FOR UPDATE`, [vendaId])).rows[0];
  if (!v) throw erro(404, 'Venda não encontrada');
  if (v.status !== 'ATIVA') throw erro(409, 'Venda cancelada');
  if (Math.round(p.valor * 100) > Math.round(Number(v.saldo) * 100)) {
    throw erro(400, `Valor maior que o saldo em aberto (R$ ${Number(v.saldo).toFixed(2).replace('.', ',')})`);
  }
  return (await db.query(
    `INSERT INTO pagamentos (venda_id, forma, valor, parcelas, recebido_em, observacoes, criado_por)
     VALUES ($1,$2,$3,$4, coalesce($5, now()), $6, $7) RETURNING id`,
    [vendaId, p.forma, p.valor, p.parcelas, p.recebido_em ?? null, p.observacoes ?? null, req.usuario.id])).rows[0];
}

// Executa várias gravações numa transação só (venda + pagamento juntos)
export async function transacao(fn) {
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    const r = await fn(c);
    await c.query('COMMIT');
    return r;
  } catch (e) {
    await c.query('ROLLBACK');
    throw e;
  } finally {
    c.release();
  }
}

const periodo = (q) => {
  const de = validar(dataISO, q.de);
  const ate = validar(dataISO, q.ate || q.de);
  if (ate < de) throw erro(400, 'Período inválido');
  return [de, ate];
};

export default async function (app) {
  const registrar = { preHandler: exigir('vendas.registrar') };
  const ver = { preHandler: exigir('financeiro.ver') };
  const gerenciar = { preHandler: exigir('financeiro.gerenciar') };

  // ---------- Vendas da cliente ----------
  app.get('/clientes/:id/vendas', registrar, async (req) =>
    query(`${VENDA_SQL} WHERE v.cliente_id = $1 ORDER BY v.status, v.data DESC, v.criado_em DESC`, [validar(uuid, req.params.id)]));

  app.post('/clientes/:id/vendas', registrar, async (req, reply) => {
    const clienteId = validar(uuid, req.params.id);
    if (!(await one('SELECT 1 FROM clientes WHERE id = $1 AND ativo', [clienteId]))) throw erro(404, 'Cliente não encontrada');
    const d = validar(z.object({
      descricao: z.string().trim().min(2, 'descreva o que foi vendido'),
      procedimento_id: opcional(uuid),
      agendamento_id: opcional(uuid),
      data: opcional(dataISO),
      valor_bruto: z.coerce.number().min(0),
      desconto: z.coerce.number().min(0).default(0),
      vendedora_id: opcional(uuid),
      vendedora_pct: opcional(z.coerce.number().min(0).max(100)),
      parceiro_pct: opcional(z.coerce.number().min(0).max(100)),
      observacoes: opcional(z.string()),
      pagamento: schemaPagamento.nullable().optional(),
    }), req.body);
    // Ajuste manual de comissão na hora da venda: só a administradora
    if (!pode(req.usuario.perfil, 'financeiro.gerenciar')) { delete d.vendedora_pct; delete d.parceiro_pct; }
    if (d.agendamento_id) {
      const a = await one('SELECT cliente_id FROM agendamentos WHERE id = $1', [d.agendamento_id]);
      if (!a || a.cliente_id !== clienteId) throw erro(400, 'Agendamento não é dessa cliente');
      if (await one("SELECT 1 FROM vendas WHERE agendamento_id = $1 AND status = 'ATIVA'", [d.agendamento_id])) {
        throw erro(409, 'Esse atendimento já foi cobrado');
      }
    }
    const v = await transacao((c) => criarVenda(req, clienteId, d, c));
    await auditar(req, 'venda.criada', 'cliente', clienteId, { venda_id: v.id, valor: v.valor_total });
    reply.code(201);
    return vendaDetalhada(v.id);
  });

  // Ajuste manual: comissões, vendedora, desconto
  app.patch('/vendas/:id', gerenciar, async (req) => {
    const id = validar(uuid, req.params.id);
    const d = validar(z.object({
      vendedora_id: opcional(uuid),
      vendedora_pct: z.coerce.number().min(0).max(100),
      parceiro_pct: z.coerce.number().min(0).max(100),
      desconto: z.coerce.number().min(0),
      observacoes: opcional(z.string()),
    }), req.body);
    const atual = await vendaDetalhada(id);
    if (!atual) throw erro(404, 'Venda não encontrada');
    if (d.desconto > atual.valor_bruto) throw erro(400, 'O desconto não pode ser maior que o valor');
    if (Math.round((atual.valor_bruto - d.desconto) * 100) < Math.round(atual.recebido * 100)) {
      throw erro(400, 'Com esse desconto o total fica menor que o já recebido');
    }
    await query(
      `UPDATE vendas SET vendedora_id=$2, vendedora_pct=CASE WHEN $2::uuid IS NULL THEN 0 ELSE $3 END,
         parceiro_pct=CASE WHEN parceiro_id IS NULL THEN 0 ELSE $4 END, desconto=$5, observacoes=$6 WHERE id=$1`,
      [id, d.vendedora_id, d.vendedora_pct, d.parceiro_pct, d.desconto, d.observacoes]);
    await auditar(req, 'venda.ajustada', 'cliente', atual.cliente_id, {
      venda_id: id,
      antes: { vendedora_pct: atual.vendedora_pct, parceiro_pct: atual.parceiro_pct, desconto: atual.desconto },
      depois: { vendedora_pct: d.vendedora_pct, parceiro_pct: d.parceiro_pct, desconto: d.desconto },
    });
    return vendaDetalhada(id);
  });

  app.patch('/vendas/:id/cancelar', gerenciar, async (req) => {
    const id = validar(uuid, req.params.id);
    const { motivo } = validar(z.object({ motivo: z.string().trim().min(2, 'informe o motivo') }), req.body);
    const v = await vendaDetalhada(id);
    if (!v) throw erro(404, 'Venda não encontrada');
    if (v.recebido > 0) throw erro(409, 'Estorne os pagamentos antes de cancelar a venda');
    await query("UPDATE vendas SET status='CANCELADA', motivo_cancelamento=$2 WHERE id=$1", [id, motivo]);
    await auditar(req, 'venda.cancelada', 'cliente', v.cliente_id, { venda_id: id, motivo });
    return vendaDetalhada(id);
  });

  // ---------- Pagamentos ----------
  app.post('/vendas/:id/pagamentos', registrar, async (req, reply) => {
    const id = validar(uuid, req.params.id);
    const p = validar(schemaPagamento, req.body);
    const v = await one('SELECT cliente_id FROM vendas WHERE id = $1', [id]);
    if (!v) throw erro(404, 'Venda não encontrada');
    await transacao((c) => registrarPagamento(req, id, p, c));
    await auditar(req, 'pagamento.recebido', 'cliente', v.cliente_id, { venda_id: id, forma: p.forma, valor: p.valor });
    reply.code(201);
    return vendaDetalhada(id);
  });

  // Estorno (apaga o recebimento, fica no registro de acessos)
  app.delete('/pagamentos/:id', gerenciar, async (req) => {
    const id = validar(uuid, req.params.id);
    const { motivo } = validar(z.object({ motivo: z.string().trim().min(2, 'informe o motivo do estorno') }), req.query);
    const p = await one('DELETE FROM pagamentos WHERE id = $1 RETURNING *', [id]);
    if (!p) throw erro(404, 'Pagamento não encontrado');
    const v = await one('SELECT cliente_id FROM vendas WHERE id = $1', [p.venda_id]);
    await auditar(req, 'pagamento.estornado', 'cliente', v.cliente_id, { venda_id: p.venda_id, forma: p.forma, valor: p.valor, motivo });
    return vendaDetalhada(p.venda_id);
  });

  // ---------- Painel / caixa ----------
  app.get('/financeiro/resumo', ver, async (req) => {
    const [de, ate] = periodo(req.query);
    const vendido = await one(
      `SELECT coalesce(sum(valor_total), 0) AS total, count(*)::int AS quantidade, coalesce(sum(desconto), 0) AS descontos
       FROM vendas WHERE status = 'ATIVA' AND data BETWEEN $1 AND $2`, [de, ate]);
    const porForma = await query(
      `SELECT forma, sum(valor) AS total, count(*)::int AS quantidade
       FROM pagamentos WHERE (recebido_em AT TIME ZONE '${TZ}')::date BETWEEN $1 AND $2
       GROUP BY forma ORDER BY total DESC`, [de, ate]);
    const recebido = porForma.reduce((s, f) => s + Number(f.total), 0);
    const aReceber = await one(
      `SELECT coalesce(sum(saldo), 0) AS total, count(*)::int AS quantidade
       FROM (${VENDA_SQL} WHERE v.status = 'ATIVA') x WHERE saldo > 0`);
    const recebimentos = await query(
      `SELECT p.*, v.descricao, v.cliente_id, c.nome AS cliente_nome, u.nome AS recebido_por
       FROM pagamentos p JOIN vendas v ON v.id = p.venda_id JOIN clientes c ON c.id = v.cliente_id
       LEFT JOIN usuarios u ON u.id = p.criado_por
       WHERE (p.recebido_em AT TIME ZONE '${TZ}')::date BETWEEN $1 AND $2 ORDER BY p.recebido_em DESC`, [de, ate]);
    const vendas = await query(`${VENDA_SQL} WHERE v.data BETWEEN $1 AND $2 ORDER BY v.data DESC, v.criado_em DESC`, [de, ate]);
    const emAberto = await query(`SELECT * FROM (${VENDA_SQL} WHERE v.status = 'ATIVA') x WHERE saldo > 0 ORDER BY data`);
    return {
      de, ate,
      vendido: Number(vendido.total), vendas_qtd: vendido.quantidade, descontos: Number(vendido.descontos),
      recebido: Math.round(recebido * 100) / 100,
      por_forma: porForma,
      a_receber: Number(aReceber.total), a_receber_qtd: aReceber.quantidade,
      recebimentos, vendas, em_aberto: emAberto,
    };
  });

  // ---------- Comissões ----------
  // Base: valor das vendas ativas no período (data da venda). Vendedora vê só as próprias.
  app.get('/financeiro/comissoes', { preHandler: exigir('financeiro.ver', 'comissoes.proprias') }, async (req) => {
    const [de, ate] = periodo(req.query);
    const soEu = !pode(req.usuario.perfil, 'financeiro.ver') ? req.usuario.id : null;
    const vendedoras = await query(
      `SELECT u.id, u.nome, count(v.id)::int AS vendas, coalesce(sum(v.valor_total), 0) AS base,
              coalesce(sum(round(v.valor_total * v.vendedora_pct / 100, 2)), 0) AS comissao,
              coalesce((SELECT sum(valor) FROM comissoes_pagas cp WHERE cp.usuario_id = u.id
                        AND cp.referencia_de <= $2 AND cp.referencia_ate >= $1), 0) AS pago
       FROM usuarios u
       JOIN vendas v ON v.vendedora_id = u.id AND v.status = 'ATIVA' AND v.data BETWEEN $1 AND $2
       WHERE ($3::uuid IS NULL OR u.id = $3)
       GROUP BY u.id ORDER BY u.nome`, [de, ate, soEu]);
    const parceiros = soEu ? [] : await query(
      `SELECT p.id, p.nome, count(v.id)::int AS vendas, coalesce(sum(v.valor_total), 0) AS base,
              coalesce(sum(round(v.valor_total * v.parceiro_pct / 100, 2)), 0) AS comissao,
              coalesce((SELECT sum(valor) FROM comissoes_pagas cp WHERE cp.parceiro_id = p.id
                        AND cp.referencia_de <= $2 AND cp.referencia_ate >= $1), 0) AS pago
       FROM parceiros p
       JOIN vendas v ON v.parceiro_id = p.id AND v.status = 'ATIVA' AND v.data BETWEEN $1 AND $2
       GROUP BY p.id ORDER BY p.nome`, [de, ate]);
    const detalhe = await query(
      `${VENDA_SQL} WHERE v.status = 'ATIVA' AND v.data BETWEEN $1 AND $2
         AND (v.vendedora_id IS NOT NULL OR v.parceiro_id IS NOT NULL) AND ($3::uuid IS NULL OR v.vendedora_id = $3)
       ORDER BY v.data`, [de, ate, soEu]);
    const pagas = await query(
      `SELECT cp.*, u.nome AS usuario_nome, p.nome AS parceiro_nome FROM comissoes_pagas cp
       LEFT JOIN usuarios u ON u.id = cp.usuario_id LEFT JOIN parceiros p ON p.id = cp.parceiro_id
       WHERE cp.referencia_de <= $2 AND cp.referencia_ate >= $1 AND ($3::uuid IS NULL OR cp.usuario_id = $3)
       ORDER BY cp.pago_em DESC`, [de, ate, soEu]);
    const num = (r) => ({ ...r, base: Number(r.base), comissao: Number(r.comissao), pago: Number(r.pago), saldo: Math.round((r.comissao - r.pago) * 100) / 100 });
    // Vendedora não vê dados do salão nas vendas dela
    const det = soEu ? detalhe.map(({ comissao_parceiro, parceiro_pct, parceiro_nome, pagamentos, ...r }) => r) : detalhe;
    return { de, ate, vendedoras: vendedoras.map(num), parceiros: parceiros.map(num), vendas: det, pagas };
  });

  app.post('/financeiro/comissoes/pagar', gerenciar, async (req, reply) => {
    const d = validar(z.object({
      usuario_id: opcional(uuid), parceiro_id: opcional(uuid),
      referencia_de: dataISO, referencia_ate: dataISO,
      valor: z.coerce.number().positive(), pago_em: opcional(dataISO), observacoes: opcional(z.string()),
    }), req.body);
    if (!d.usuario_id === !d.parceiro_id) throw erro(400, 'Informe a vendedora ou o salão');
    const c = await one(
      `INSERT INTO comissoes_pagas (usuario_id, parceiro_id, referencia_de, referencia_ate, valor, pago_em, observacoes, criado_por)
       VALUES ($1,$2,$3,$4,$5, coalesce($6::date, ${HOJE}), $7, $8) RETURNING *`,
      [d.usuario_id, d.parceiro_id, d.referencia_de, d.referencia_ate, d.valor, d.pago_em, d.observacoes, req.usuario.id]);
    await auditar(req, 'comissao.paga', null, null, { ...d });
    reply.code(201);
    return c;
  });

  app.delete('/financeiro/comissoes/pagas/:id', gerenciar, async (req) => {
    const c = await one('DELETE FROM comissoes_pagas WHERE id = $1 RETURNING *', [validar(uuid, req.params.id)]);
    if (!c) throw erro(404, 'Registro não encontrado');
    await auditar(req, 'comissao.pagamento_removido', null, null, { valor: c.valor });
    return { ok: true };
  });
}
