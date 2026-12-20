// Fase 3: pacotes vendidos, sessões realizadas e retornos previstos
import { z } from 'zod';
import { one, query } from '../lib/db.js';
import { exigir, erro } from '../lib/auth.js';
import { auditar } from '../lib/auditoria.js';
import { validar, opcional, uuid } from '../lib/validar.js';
import { pode } from '../lib/permissoes.js';
import { TZ } from '../lib/tz.js';
import { criarVenda, schemaPagamento, transacao } from './financeiro.js';

const HOJE = `(now() AT TIME ZONE '${TZ}')::date`;
const dataISO = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'data inválida');

// Situação calculada na hora: ninguém precisa "fechar" pacote à mão
export const PACOTE_SQL = `
  SELECT pc.*, p.nome AS procedimento_nome, c.nome AS cliente_nome,
         c.whatsapp AS cliente_whatsapp, c.telefone AS cliente_telefone, v.nome AS vendedora_nome,
         coalesce(s.usadas, 0)::int AS sessoes_usadas, s.ultima AS ultima_sessao,
         coalesce(ag.agendadas, 0)::int AS sessoes_agendadas, ag.proximo AS proximo_agendamento,
         CASE WHEN pc.status = 'CANCELADO' THEN 'CANCELADO'
              WHEN coalesce(s.usadas, 0) >= pc.sessoes_total THEN 'CONCLUIDO'
              WHEN pc.validade IS NOT NULL AND pc.validade < ${HOJE} THEN 'VENCIDO'
              ELSE 'ATIVO' END AS situacao,
         CASE WHEN coalesce(s.usadas, 0) < pc.sessoes_total THEN
              CASE WHEN s.ultima IS NULL THEN pc.data_compra
                   ELSE (s.ultima AT TIME ZONE '${TZ}')::date + pc.intervalo_dias END
         END AS proxima_prevista
  FROM pacotes_cliente pc
  JOIN procedimentos p ON p.id = pc.procedimento_id
  JOIN clientes c ON c.id = pc.cliente_id
  LEFT JOIN usuarios v ON v.id = pc.vendedora_id
  LEFT JOIN LATERAL (SELECT count(*) AS usadas, max(realizada_em) AS ultima FROM sessoes WHERE pacote_id = pc.id) s ON true
  LEFT JOIN LATERAL (SELECT count(*) AS agendadas, min(inicio) AS proximo FROM agendamentos a
                     WHERE a.pacote_id = pc.id AND a.inicio > now() AND a.status NOT IN ('CANCELADO', 'FALTOU', 'ATENDIDO')) ag ON true`;

export const pacoteDetalhado = (id) => one(`${PACOTE_SQL} WHERE pc.id = $1`, [id]);

// Usado pela agenda: o pacote é da cliente, está ativo e ainda tem sessão livre?
export async function conferirPacoteParaAgendar(pacoteId, clienteId, ignorarAgendamentoId = null) {
  const p = await pacoteDetalhado(pacoteId);
  if (!p || p.cliente_id !== clienteId) throw erro(400, 'Esse pacote não é dessa cliente');
  if (p.situacao !== 'ATIVO') throw erro(409, `Pacote ${p.situacao.toLowerCase()}`);
  const { n } = await one(
    `SELECT count(*)::int AS n FROM agendamentos WHERE pacote_id = $1 AND inicio > now()
       AND status NOT IN ('CANCELADO', 'FALTOU', 'ATENDIDO') AND id IS DISTINCT FROM $2`, [pacoteId, ignorarAgendamentoId]);
  if (p.sessoes_usadas + n >= p.sessoes_total) throw erro(409, 'Todas as sessões desse pacote já foram usadas ou agendadas');
  return p;
}

const SESSAO_SQL = `
  SELECT se.*, p.nome AS procedimento_nome, u.nome AS profissional_nome, pc.nome AS pacote_nome
  FROM sessoes se
  LEFT JOIN procedimentos p ON p.id = se.procedimento_id
  LEFT JOIN usuarios u ON u.id = se.profissional_id
  LEFT JOIN pacotes_cliente pc ON pc.id = se.pacote_id`;

// Produto, lote e observações são registro clínico: só quem vê saúde
const CLINICOS = ['produto', 'lote', 'quantidade', 'regiao', 'observacoes'];
const filtrarSessao = (req, s) => {
  if (pode(req.usuario.perfil, 'saude.ver')) return s;
  const r = { ...s };
  for (const k of CLINICOS) delete r[k];
  return r;
};

const schemaSessao = z.object({
  pacote_id: opcional(uuid),
  procedimento_id: opcional(uuid),
  profissional_id: opcional(uuid),
  realizada_em: z.coerce.date(),
  produto: opcional(z.string().trim()),
  lote: opcional(z.string().trim()),
  quantidade: opcional(z.string().trim()),
  regiao: opcional(z.string().trim()),
  observacoes: opcional(z.string()),
});

export default async function (app) {
  const ver = { preHandler: exigir('pacotes.ver') };

  // ---------- Modelos (catálogo) ----------
  app.get('/pacotes/modelos', ver, async () =>
    query(`SELECT m.*, p.nome AS procedimento_nome FROM pacotes_modelo m
           JOIN procedimentos p ON p.id = m.procedimento_id ORDER BY m.ativo DESC, m.nome`));

  const schemaModelo = z.object({
    nome: z.string().trim().min(2),
    procedimento_id: uuid,
    sessoes: z.coerce.number().int().min(1).max(100),
    intervalo_dias: z.coerce.number().int().min(1).max(730),
    validade_dias: opcional(z.coerce.number().int().min(1).max(1825)),
    preco: opcional(z.coerce.number().min(0)),
    descricao: opcional(z.string().trim()),
    ativo: z.boolean().optional(),
  });

  app.post('/pacotes/modelos', { preHandler: exigir('pacotes.configurar') }, async (req, reply) => {
    const d = validar(schemaModelo, req.body);
    const m = await one(
      `INSERT INTO pacotes_modelo (nome, procedimento_id, sessoes, intervalo_dias, validade_dias, preco, descricao)
       VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
      [d.nome, d.procedimento_id, d.sessoes, d.intervalo_dias, d.validade_dias, d.preco, d.descricao]);
    reply.code(201);
    return m;
  });

  app.put('/pacotes/modelos/:id', { preHandler: exigir('pacotes.configurar') }, async (req) => {
    const d = validar(schemaModelo, req.body);
    const m = await one(
      `UPDATE pacotes_modelo SET nome=$2, procedimento_id=$3, sessoes=$4, intervalo_dias=$5, validade_dias=$6,
         preco=$7, descricao=$8, ativo=coalesce($9, ativo) WHERE id=$1 RETURNING *`,
      [validar(uuid, req.params.id), d.nome, d.procedimento_id, d.sessoes, d.intervalo_dias, d.validade_dias, d.preco, d.descricao, d.ativo ?? null]);
    if (!m) throw erro(404, 'Modelo não encontrado');
    return m;
  });

  // ---------- Pacotes da cliente ----------
  app.get('/clientes/:id/pacotes', ver, async (req) => {
    const id = validar(uuid, req.params.id);
    const pacotes = await query(`${PACOTE_SQL} WHERE pc.cliente_id = $1 ORDER BY pc.status, pc.data_compra DESC`, [id]);
    const sessoes = (await query(`${SESSAO_SQL} WHERE se.cliente_id = $1 ORDER BY se.realizada_em DESC`, [id]))
      .map((s) => filtrarSessao(req, s));
    return { pacotes, sessoes };
  });

  app.post('/clientes/:id/pacotes', { preHandler: exigir('pacotes.vender') }, async (req, reply) => {
    const clienteId = validar(uuid, req.params.id);
    if (!(await one('SELECT 1 FROM clientes WHERE id = $1 AND ativo', [clienteId]))) throw erro(404, 'Cliente não encontrada');
    const d = validar(z.object({
      modelo_id: uuid,
      data_compra: opcional(dataISO),
      sessoes_total: opcional(z.coerce.number().int().min(1).max(100)),
      preco_total: opcional(z.coerce.number().min(0)),
      vendedora_id: opcional(uuid),
      vendedora_pct: opcional(z.coerce.number().min(0).max(100)),
      parceiro_pct: opcional(z.coerce.number().min(0).max(100)),
      desconto: z.coerce.number().min(0).default(0),
      observacoes: opcional(z.string()),
      pagamento: schemaPagamento.nullable().optional(),
    }), req.body);
    if (!pode(req.usuario.perfil, 'financeiro.gerenciar')) { delete d.vendedora_pct; delete d.parceiro_pct; }
    const m = await one('SELECT * FROM pacotes_modelo WHERE id = $1 AND ativo', [d.modelo_id]);
    if (!m) throw erro(404, 'Modelo de pacote não encontrado');
    const vendedora = d.vendedora_id ?? (req.usuario.perfil === 'VENDEDORA' ? req.usuario.id : null);
    const preco = d.preco_total ?? m.preco;
    // Pacote + venda (+ pagamento, se informado) numa transação só
    const p = await transacao(async (c) => {
      const pac = (await c.query(
        `INSERT INTO pacotes_cliente (cliente_id, modelo_id, nome, procedimento_id, sessoes_total, intervalo_dias,
           data_compra, validade, preco_total, vendedora_id, observacoes, criado_por)
         VALUES ($1,$2,$3,$4,$5,$6, coalesce($7::date, ${HOJE}),
           CASE WHEN $8::int IS NULL THEN NULL ELSE coalesce($7::date, ${HOJE}) + $8::int END,
           $9,$10,$11,$12) RETURNING id, data_compra`,
        [clienteId, m.id, m.nome, m.procedimento_id, d.sessoes_total ?? m.sessoes, m.intervalo_dias,
         d.data_compra, m.validade_dias, preco, vendedora, d.observacoes, req.usuario.id])).rows[0];
      if (preco > 0) {
        await criarVenda(req, clienteId, {
          descricao: `Pacote ${m.nome}`, pacote_id: pac.id, procedimento_id: m.procedimento_id, data: pac.data_compra,
          valor_bruto: preco, desconto: d.desconto, vendedora_id: vendedora, vendedora_pct: d.vendedora_pct,
          parceiro_pct: d.parceiro_pct, pagamento: d.pagamento,
        }, c);
      } else if (d.pagamento) {
        throw erro(400, 'Informe o valor do pacote para registrar o pagamento');
      }
      return pac;
    });
    await auditar(req, 'pacote.vendido', 'cliente', clienteId, { pacote_id: p.id, nome: m.nome, valor: preco });
    reply.code(201);
    return pacoteDetalhado(p.id);
  });

  app.patch('/pacotes/:id/cancelar', { preHandler: exigir('pacotes.cancelar') }, async (req) => {
    const id = validar(uuid, req.params.id);
    const { motivo } = validar(z.object({ motivo: z.string().trim().min(2, 'informe o motivo') }), req.body);
    const p = await one("UPDATE pacotes_cliente SET status='CANCELADO', motivo_cancelamento=$2 WHERE id=$1 RETURNING cliente_id", [id, motivo]);
    if (!p) throw erro(404, 'Pacote não encontrado');
    // Venda sem nenhum pagamento é cancelada junto; com pagamento, fica para a administradora estornar
    await query(
      `UPDATE vendas SET status = 'CANCELADA', motivo_cancelamento = $2
       WHERE pacote_id = $1 AND status = 'ATIVA' AND NOT EXISTS (SELECT 1 FROM pagamentos WHERE venda_id = vendas.id)`,
      [id, `Pacote cancelado: ${motivo}`]);
    // Agendamentos futuros ficam, mas deixam de consumir o pacote
    await query('UPDATE agendamentos SET pacote_id = NULL WHERE pacote_id = $1 AND inicio > now()', [id]);
    await auditar(req, 'pacote.cancelado', 'cliente', p.cliente_id, { pacote_id: id, motivo });
    return pacoteDetalhado(id);
  });

  // ---------- Sessões ----------
  app.post('/clientes/:id/sessoes', { preHandler: exigir('sessoes.registrar') }, async (req, reply) => {
    const clienteId = validar(uuid, req.params.id);
    if (!(await one('SELECT 1 FROM clientes WHERE id = $1', [clienteId]))) throw erro(404, 'Cliente não encontrada');
    const d = validar(schemaSessao, req.body);
    if (d.pacote_id) {
      const p = await pacoteDetalhado(d.pacote_id);
      if (!p || p.cliente_id !== clienteId) throw erro(400, 'Esse pacote não é dessa cliente');
      if (p.situacao === 'CANCELADO') throw erro(409, 'Pacote cancelado');
      if (p.sessoes_usadas >= p.sessoes_total) throw erro(409, 'Todas as sessões desse pacote já foram usadas');
      d.procedimento_id = p.procedimento_id;
    }
    if (!d.procedimento_id) throw erro(400, 'Informe o procedimento');
    const s = await one(
      `INSERT INTO sessoes (cliente_id, pacote_id, procedimento_id, profissional_id, realizada_em, produto, lote, quantidade, regiao, observacoes, criado_por)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id`,
      [clienteId, d.pacote_id, d.procedimento_id, d.profissional_id ?? req.usuario.id, d.realizada_em,
       d.produto, d.lote, d.quantidade, d.regiao, d.observacoes, req.usuario.id]);
    await auditar(req, 'sessao.registrada', 'cliente', clienteId, { sessao_id: s.id, pacote_id: d.pacote_id });
    reply.code(201);
    return one(`${SESSAO_SQL} WHERE se.id = $1`, [s.id]);
  });

  // Completar dados clínicos (produto, lote...) de uma sessão
  app.put('/sessoes/:id', { preHandler: exigir('sessoes.registrar') }, async (req) => {
    const id = validar(uuid, req.params.id);
    const d = validar(schemaSessao.pick({ produto: true, lote: true, quantidade: true, regiao: true, observacoes: true }), req.body);
    const s = await one(
      'UPDATE sessoes SET produto=$2, lote=$3, quantidade=$4, regiao=$5, observacoes=$6 WHERE id=$1 RETURNING cliente_id',
      [id, d.produto, d.lote, d.quantidade, d.regiao, d.observacoes]);
    if (!s) throw erro(404, 'Sessão não encontrada');
    await auditar(req, 'sessao.alterada', 'cliente', s.cliente_id, { sessao_id: id });
    return one(`${SESSAO_SQL} WHERE se.id = $1`, [id]);
  });

  app.delete('/sessoes/:id', { preHandler: exigir('sessoes.excluir') }, async (req) => {
    const id = validar(uuid, req.params.id);
    const s = await one('SELECT * FROM sessoes WHERE id = $1', [id]);
    if (!s) throw erro(404, 'Sessão não encontrada');
    if (s.agendamento_id) throw erro(400, 'Essa sessão veio da agenda: para desfazer, mude o status do agendamento');
    await query('DELETE FROM sessoes WHERE id = $1', [id]);
    await auditar(req, 'sessao.excluida', 'cliente', s.cliente_id, { sessao_id: id });
    return { ok: true };
  });

  // ---------- Retornos: quem precisa voltar e ainda não marcou ----------
  app.get('/pacotes/retornos', ver, async (req) => {
    const dias = Math.min(365, Math.max(0, Number(req.query.dias ?? 30)));
    const pendentes = await query(
      `SELECT * FROM (${PACOTE_SQL}) x
       WHERE x.situacao = 'ATIVO' AND x.proximo_agendamento IS NULL
         AND x.proxima_prevista <= ${HOJE} + $1::int
       ORDER BY x.proxima_prevista`, [dias]);
    const vencendo = await query(
      `SELECT * FROM (${PACOTE_SQL}) x
       WHERE x.situacao = 'ATIVO' AND x.validade IS NOT NULL
         AND x.validade <= ${HOJE} + 30 AND x.sessoes_usadas + x.sessoes_agendadas < x.sessoes_total
       ORDER BY x.validade`);
    return { hoje: (await one(`SELECT ${HOJE}::text AS d`)).d, dias, pendentes, vencendo };
  });
}
