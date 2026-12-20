// Fase 2: agenda. Horários são sempre interpretados no fuso de São Paulo.
import { z } from 'zod';
import { one, query, pool } from '../lib/db.js';
import { exigir, erro } from '../lib/auth.js';
import { auditar } from '../lib/auditoria.js';
import { validar, opcional, uuid } from '../lib/validar.js';
import { pode } from '../lib/permissoes.js';
import { TZ } from '../lib/tz.js';
import { conferirPacoteParaAgendar } from './pacotes.js';

export { TZ };
const ATIVOS = "status NOT IN ('CANCELADO', 'FALTOU')";
const dataISO = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'data inválida (use AAAA-MM-DD)');
const horaHM = z.string().regex(/^\d{2}:\d{2}$/, 'hora inválida (use HH:MM)');

const SELECT_AG = `
  SELECT a.*, c.nome AS cliente_nome, c.whatsapp AS cliente_whatsapp, c.telefone AS cliente_telefone,
         u.nome AS profissional_nome, u.cor AS profissional_cor, s.nome AS sala_nome, p.nome AS procedimento_nome,
         pk.nome AS pacote_nome, se.id AS sessao_id, vd.id AS venda_id, pp.preco AS procedimento_preco
  FROM agendamentos a
  JOIN clientes c ON c.id = a.cliente_id
  JOIN usuarios u ON u.id = a.profissional_id
  LEFT JOIN salas s ON s.id = a.sala_id
  LEFT JOIN procedimentos p ON p.id = a.procedimento_id
  LEFT JOIN pacotes_cliente pk ON pk.id = a.pacote_id
  LEFT JOIN sessoes se ON se.agendamento_id = a.id
  LEFT JOIN procedimentos pp ON pp.id = a.procedimento_id
  LEFT JOIN vendas vd ON vd.agendamento_id = a.id AND vd.status = 'ATIVA'`;

// Confere horário de funcionamento, bloqueios e profissional; escolhe sala livre se não vier.
async function checarHorario(req, d, ignorarId = null) {
  const prof = await one('SELECT id, atende, ativo FROM usuarios WHERE id = $1', [d.profissional_id]);
  if (!prof || !prof.ativo || !prof.atende) throw erro(400, 'Essa pessoa não atende na agenda');

  const dentro = await one(
    `SELECT 1 FROM horarios_funcionamento h
     WHERE h.dia_semana = extract(dow FROM $1::timestamptz AT TIME ZONE '${TZ}')
       AND ($1::timestamptz AT TIME ZONE '${TZ}')::date = ($2::timestamptz AT TIME ZONE '${TZ}')::date
       AND ($1::timestamptz AT TIME ZONE '${TZ}')::time >= h.abre
       AND ($2::timestamptz AT TIME ZONE '${TZ}')::time <= h.fecha`, [d.inicio, d.fim]);
  if (!dentro && !(d.encaixe && pode(req.usuario.perfil, 'agenda.configurar'))) {
    throw erro(400, 'Fora do horário de funcionamento da clínica');
  }

  const bloq = await one(
    `SELECT motivo FROM bloqueios b
     WHERE tstzrange(b.inicio, b.fim) && tstzrange($1, $2)
       AND ((b.profissional_id IS NULL AND b.sala_id IS NULL) OR b.profissional_id = $3 OR b.sala_id = $4)
     LIMIT 1`, [d.inicio, d.fim, d.profissional_id, d.sala_id ?? null]);
  if (bloq) throw erro(409, `Horário bloqueado: ${bloq.motivo}`);

  const choque = await one(
    `SELECT 1 FROM agendamentos a WHERE a.profissional_id = $1 AND a.status NOT IN ('CANCELADO', 'FALTOU')
       AND tstzrange(a.inicio, a.fim) && tstzrange($2, $3) AND a.id IS DISTINCT FROM $4`,
    [d.profissional_id, d.inicio, d.fim, ignorarId]);
  if (choque) throw erro(409, 'Essa profissional já tem atendimento nesse horário');

  if (!d.sala_id) {
    const salas = await query('SELECT id FROM salas WHERE ativo ORDER BY nome');
    if (salas.length) {
      const livre = await one(
        `SELECT s.id FROM salas s WHERE s.ativo AND NOT EXISTS (
           SELECT 1 FROM agendamentos a WHERE a.sala_id = s.id AND a.status NOT IN ('CANCELADO', 'FALTOU')
             AND tstzrange(a.inicio, a.fim) && tstzrange($1, $2) AND a.id IS DISTINCT FROM $3)
         AND NOT EXISTS (SELECT 1 FROM bloqueios b WHERE b.sala_id = s.id AND tstzrange(b.inicio, b.fim) && tstzrange($1, $2))
         ORDER BY s.nome LIMIT 1`, [d.inicio, d.fim, ignorarId]);
      if (!livre) throw erro(409, 'Nenhuma sala livre nesse horário');
      d.sala_id = livre.id;
    }
  }
}

// Transforma a recusa do banco (encaixe duplo) numa mensagem clara
async function gravar(fn) {
  try {
    return await fn();
  } catch (e) {
    if (e.code === '23P01') {
      throw erro(409, e.constraint === 'sem_conflito_sala'
        ? 'Essa sala já está ocupada nesse horário'
        : 'Essa profissional já tem atendimento nesse horário');
    }
    throw e;
  }
}

const schemaAg = z.object({
  cliente_id: uuid,
  profissional_id: uuid,
  sala_id: opcional(uuid),
  procedimento_id: opcional(uuid),
  pacote_id: opcional(uuid),
  titulo: opcional(z.string().trim()),
  inicio: z.coerce.date(),
  fim: opcional(z.coerce.date()),
  duracao_min: z.coerce.number().int().min(5).max(600).optional(),
  observacoes: opcional(z.string()),
  encaixe: z.boolean().optional(),
});

async function completarFim(d) {
  if (d.fim) return;
  let dur = d.duracao_min;
  if (!dur && d.procedimento_id) dur = (await one('SELECT duracao_min FROM procedimentos WHERE id = $1', [d.procedimento_id]))?.duracao_min;
  d.fim = new Date(d.inicio.getTime() + (dur || 60) * 60000);
}

export default async function (app) {
  const ver = { preHandler: exigir('agenda.ver') };
  const editar = { preHandler: exigir('agenda.editar') };
  const configurar = { preHandler: exigir('agenda.configurar') };

  // ---------- Configuração (o que as telas precisam para montar a agenda) ----------
  app.get('/agenda/config', ver, async () => ({
    horarios: await query("SELECT dia_semana, to_char(abre, 'HH24:MI') AS abre, to_char(fecha, 'HH24:MI') AS fecha FROM horarios_funcionamento ORDER BY dia_semana"),
    salas: await query('SELECT * FROM salas ORDER BY ativo DESC, nome'),
    procedimentos: await query('SELECT * FROM procedimentos ORDER BY ativo DESC, nome'),
    profissionais: await query("SELECT id, nome, cor, perfil FROM usuarios WHERE atende AND ativo AND (acesso_ate IS NULL OR acesso_ate > now()) ORDER BY perfil, nome"),
  }));

  app.put('/agenda/horarios', configurar, async (req) => {
    const lista = validar(z.array(z.object({
      dia_semana: z.number().int().min(0).max(6), abre: horaHM, fecha: horaHM,
    })), req.body);
    if (lista.some((h) => h.fecha <= h.abre)) throw erro(400, 'O horário de fechamento precisa ser depois da abertura');
    const c = await pool.connect();
    try {
      await c.query('BEGIN');
      await c.query('DELETE FROM horarios_funcionamento');
      for (const h of lista) await c.query('INSERT INTO horarios_funcionamento VALUES ($1,$2,$3)', [h.dia_semana, h.abre, h.fecha]);
      await c.query('COMMIT');
    } catch (e) { await c.query('ROLLBACK'); throw e; } finally { c.release(); }
    await auditar(req, 'agenda.horarios_alterados', null, null, { horarios: lista });
    return { ok: true };
  });

  const schemaSala = z.object({ nome: z.string().trim().min(1), ativo: z.boolean().optional() });
  app.post('/agenda/salas', configurar, async (req, reply) => {
    const d = validar(schemaSala, req.body);
    reply.code(201);
    return one('INSERT INTO salas (nome) VALUES ($1) RETURNING *', [d.nome]);
  });
  app.put('/agenda/salas/:id', configurar, async (req) => {
    const d = validar(schemaSala, req.body);
    const s = await one('UPDATE salas SET nome=$2, ativo=coalesce($3, ativo) WHERE id=$1 RETURNING *', [validar(uuid, req.params.id), d.nome, d.ativo ?? null]);
    if (!s) throw erro(404, 'Sala não encontrada');
    return s;
  });

  const schemaProc = z.object({
    nome: z.string().trim().min(2),
    duracao_min: z.coerce.number().int().min(5).max(600),
    preco: opcional(z.coerce.number().min(0)),
    ativo: z.boolean().optional(),
  });
  app.post('/agenda/procedimentos', configurar, async (req, reply) => {
    const d = validar(schemaProc, req.body);
    reply.code(201);
    return one('INSERT INTO procedimentos (nome, duracao_min, preco) VALUES ($1,$2,$3) RETURNING *', [d.nome, d.duracao_min, d.preco]);
  });
  app.put('/agenda/procedimentos/:id', configurar, async (req) => {
    const d = validar(schemaProc, req.body);
    const p = await one('UPDATE procedimentos SET nome=$2, duracao_min=$3, preco=$4, ativo=coalesce($5, ativo) WHERE id=$1 RETURNING *',
      [validar(uuid, req.params.id), d.nome, d.duracao_min, d.preco, d.ativo ?? null]);
    if (!p) throw erro(404, 'Procedimento não encontrado');
    return p;
  });

  // ---------- Bloqueios (feriados, folgas) ----------
  app.get('/agenda/bloqueios', ver, async () =>
    query(`SELECT b.*, u.nome AS profissional_nome, s.nome AS sala_nome FROM bloqueios b
           LEFT JOIN usuarios u ON u.id = b.profissional_id LEFT JOIN salas s ON s.id = b.sala_id
           WHERE b.fim > now() - interval '7 days' ORDER BY b.inicio`));

  app.post('/agenda/bloqueios', configurar, async (req, reply) => {
    const d = validar(z.object({
      inicio: z.coerce.date(), fim: z.coerce.date(), motivo: z.string().trim().min(2),
      profissional_id: opcional(uuid), sala_id: opcional(uuid),
    }), req.body);
    if (d.fim <= d.inicio) throw erro(400, 'O fim precisa ser depois do início');
    const b = await one(
      'INSERT INTO bloqueios (inicio, fim, motivo, profissional_id, sala_id, criado_por) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *',
      [d.inicio, d.fim, d.motivo, d.profissional_id, d.sala_id, req.usuario.id]);
    const afetados = await query(
      `${SELECT_AG} WHERE ${ATIVOS.replaceAll('status', 'a.status')} AND tstzrange(a.inicio, a.fim) && tstzrange($1, $2)
       AND ($3::uuid IS NULL AND $4::uuid IS NULL OR a.profissional_id = $3 OR a.sala_id = $4) ORDER BY a.inicio`,
      [d.inicio, d.fim, d.profissional_id, d.sala_id]);
    await auditar(req, 'agenda.bloqueio_criado', null, null, { motivo: d.motivo });
    reply.code(201);
    return { ...b, agendamentos_afetados: afetados };
  });

  app.delete('/agenda/bloqueios/:id', configurar, async (req) => {
    const b = await one('DELETE FROM bloqueios WHERE id = $1 RETURNING id', [validar(uuid, req.params.id)]);
    if (!b) throw erro(404, 'Bloqueio não encontrado');
    return { ok: true };
  });

  // ---------- Agendamentos ----------
  app.get('/agenda', ver, async (req) => {
    const de = validar(dataISO, req.query.de);
    const ate = validar(dataISO, req.query.ate || req.query.de);
    const params = [de, ate];
    let filtro = '';
    if (req.query.profissional_id) { params.push(validar(uuid, req.query.profissional_id)); filtro = `AND a.profissional_id = $3`; }
    const agendamentos = await query(
      `${SELECT_AG}
       WHERE a.inicio >= ($1::date::timestamp AT TIME ZONE '${TZ}')
         AND a.inicio < (($2::date + 1)::timestamp AT TIME ZONE '${TZ}') ${filtro}
       ORDER BY a.inicio`, params);
    const bloqueios = await query(
      `SELECT b.*, u.nome AS profissional_nome, s.nome AS sala_nome FROM bloqueios b
       LEFT JOIN usuarios u ON u.id = b.profissional_id LEFT JOIN salas s ON s.id = b.sala_id
       WHERE tstzrange(b.inicio, b.fim) && tstzrange($1::date::timestamp AT TIME ZONE '${TZ}', ($2::date + 1)::timestamp AT TIME ZONE '${TZ}')
       ORDER BY b.inicio`, [de, ate]);
    return { agendamentos, bloqueios };
  });

  // Horários livres de um dia (também será usado pelo agendamento no site, fase 5)
  app.get('/agenda/disponibilidade', ver, async (req) => {
    const data = validar(dataISO, req.query.data);
    let dur = Number(req.query.duracao_min) || 0;
    if (!dur && req.query.procedimento_id) {
      dur = (await one('SELECT duracao_min FROM procedimentos WHERE id = $1', [validar(uuid, req.query.procedimento_id)]))?.duracao_min;
    }
    dur = dur || 60;
    const prof = req.query.profissional_id ? validar(uuid, req.query.profissional_id) : null;
    const rows = await query(
      `WITH slots AS (
         SELECT u.id AS profissional_id, u.nome, s AS inicio, s + make_interval(mins => $2) AS fim
         FROM usuarios u
         JOIN horarios_funcionamento h ON h.dia_semana = extract(dow FROM $1::date)
         CROSS JOIN LATERAL generate_series(
           ($1::date + h.abre) AT TIME ZONE '${TZ}',
           ($1::date + h.fecha) AT TIME ZONE '${TZ}' - make_interval(mins => $2),
           interval '30 minutes') s
         WHERE u.atende AND u.ativo AND (u.acesso_ate IS NULL OR u.acesso_ate > s) AND ($3::uuid IS NULL OR u.id = $3)
       )
       SELECT sl.profissional_id, sl.nome, to_char(sl.inicio AT TIME ZONE '${TZ}', 'HH24:MI') AS hora
       FROM slots sl
       WHERE sl.inicio > now()
         AND NOT EXISTS (SELECT 1 FROM agendamentos a WHERE a.profissional_id = sl.profissional_id
               AND a.status NOT IN ('CANCELADO', 'FALTOU') AND tstzrange(a.inicio, a.fim) && tstzrange(sl.inicio, sl.fim))
         AND NOT EXISTS (SELECT 1 FROM bloqueios b WHERE tstzrange(b.inicio, b.fim) && tstzrange(sl.inicio, sl.fim)
               AND ((b.profissional_id IS NULL AND b.sala_id IS NULL) OR b.profissional_id = sl.profissional_id))
         AND (NOT EXISTS (SELECT 1 FROM salas WHERE ativo) OR EXISTS (
               SELECT 1 FROM salas x WHERE x.ativo
                 AND NOT EXISTS (SELECT 1 FROM agendamentos a WHERE a.sala_id = x.id AND a.status NOT IN ('CANCELADO', 'FALTOU')
                       AND tstzrange(a.inicio, a.fim) && tstzrange(sl.inicio, sl.fim))
                 AND NOT EXISTS (SELECT 1 FROM bloqueios b WHERE b.sala_id = x.id AND tstzrange(b.inicio, b.fim) && tstzrange(sl.inicio, sl.fim))))
       ORDER BY sl.nome, sl.inicio`, [data, dur, prof]);
    const porProf = new Map();
    for (const r of rows) {
      if (!porProf.has(r.profissional_id)) porProf.set(r.profissional_id, { profissional_id: r.profissional_id, nome: r.nome, horarios: [] });
      porProf.get(r.profissional_id).horarios.push(r.hora);
    }
    return { data, duracao_min: dur, profissionais: [...porProf.values()] };
  });

  app.get('/agenda/:id', ver, async (req) => {
    const a = await one(`${SELECT_AG} WHERE a.id = $1`, [validar(uuid, req.params.id)]);
    if (!a) throw erro(404, 'Agendamento não encontrado');
    return a;
  });

  app.post('/agenda', editar, async (req, reply) => {
    const d = validar(schemaAg, req.body);
    if (!(await one('SELECT 1 FROM clientes WHERE id = $1 AND ativo', [d.cliente_id]))) throw erro(404, 'Cliente não encontrada');
    if (d.pacote_id) {
      const p = await conferirPacoteParaAgendar(d.pacote_id, d.cliente_id);
      d.procedimento_id ??= p.procedimento_id;
    }
    await completarFim(d);
    await checarHorario(req, d);
    const a = await gravar(() => one(
      `INSERT INTO agendamentos (cliente_id, profissional_id, sala_id, procedimento_id, pacote_id, titulo, inicio, fim, observacoes, criado_por)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`,
      [d.cliente_id, d.profissional_id, d.sala_id, d.procedimento_id, d.pacote_id, d.titulo, d.inicio, d.fim, d.observacoes, req.usuario.id]));
    await auditar(req, 'agendamento.criado', 'cliente', d.cliente_id, { agendamento_id: a.id, inicio: d.inicio });
    reply.code(201);
    return one(`${SELECT_AG} WHERE a.id = $1`, [a.id]);
  });

  app.put('/agenda/:id', editar, async (req) => {
    const id = validar(uuid, req.params.id);
    const atual = await one('SELECT * FROM agendamentos WHERE id = $1', [id]);
    if (!atual) throw erro(404, 'Agendamento não encontrado');
    if (['ATENDIDO', 'CANCELADO'].includes(atual.status)) throw erro(400, 'Atendimento já encerrado não pode ser remarcado');
    const d = validar(schemaAg, req.body);
    if (d.pacote_id) {
      const p = await conferirPacoteParaAgendar(d.pacote_id, d.cliente_id, id);
      d.procedimento_id ??= p.procedimento_id;
    }
    await completarFim(d);
    await checarHorario(req, d, id);
    const remarcado = new Date(atual.inicio).getTime() !== d.inicio.getTime();
    await gravar(() => query(
      `UPDATE agendamentos SET cliente_id=$2, profissional_id=$3, sala_id=$4, procedimento_id=$5, titulo=$6, inicio=$7, fim=$8,
         observacoes=$9, status = CASE WHEN $10 THEN 'AGENDADO'::status_agendamento ELSE status END, pacote_id=$11, atualizado_em=now()
       WHERE id=$1`,
      [id, d.cliente_id, d.profissional_id, d.sala_id, d.procedimento_id, d.titulo, d.inicio, d.fim, d.observacoes, remarcado, d.pacote_id]));
    await auditar(req, remarcado ? 'agendamento.remarcado' : 'agendamento.alterado', 'cliente', d.cliente_id,
      { agendamento_id: id, de: atual.inicio, para: d.inicio });
    return one(`${SELECT_AG} WHERE a.id = $1`, [id]);
  });

  app.patch('/agenda/:id/status', editar, async (req) => {
    const id = validar(uuid, req.params.id);
    const d = validar(z.object({
      status: z.enum(['AGENDADO', 'CONFIRMADO', 'CHEGOU', 'ATENDIDO', 'FALTOU', 'CANCELADO']),
      motivo_cancelamento: opcional(z.string().trim()),
    }), req.body);
    const atual = await one(
      `SELECT *, (inicio AT TIME ZONE '${TZ}')::date > (now() AT TIME ZONE '${TZ}')::date AS futuro FROM agendamentos WHERE id = $1`, [id]);
    if (!atual) throw erro(404, 'Agendamento não encontrado');
    if (atual.futuro && ['CHEGOU', 'ATENDIDO', 'FALTOU'].includes(d.status)) {
      throw erro(400, 'Esse status só pode ser marcado no dia do atendimento');
    }
    // Reativar um cancelado/falta pode bater com outro horário: o banco confere
    await gravar(() => query(
      'UPDATE agendamentos SET status=$2, motivo_cancelamento=$3, atualizado_em=now() WHERE id=$1',
      [id, d.status, d.status === 'CANCELADO' ? d.motivo_cancelamento ?? null : null]));
    // "Atendido" gera a sessão (e dá baixa no pacote); sair de "Atendido" desfaz
    if (d.status === 'ATENDIDO' && atual.status !== 'ATENDIDO') {
      let pacoteId = atual.pacote_id;
      if (pacoteId) {
        const { usadas } = await one('SELECT count(*)::int AS usadas FROM sessoes WHERE pacote_id = $1', [pacoteId]);
        const { sessoes_total: total } = await one('SELECT sessoes_total FROM pacotes_cliente WHERE id = $1', [pacoteId]);
        if (usadas >= total) pacoteId = null; // pacote já completo: registra como avulsa
      }
      await query(
        `INSERT INTO sessoes (cliente_id, pacote_id, procedimento_id, agendamento_id, profissional_id, realizada_em, criado_por)
         VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (agendamento_id) DO NOTHING`,
        [atual.cliente_id, pacoteId, atual.procedimento_id, id, atual.profissional_id, atual.inicio, req.usuario.id]);
    } else if (atual.status === 'ATENDIDO' && d.status !== 'ATENDIDO') {
      await query('DELETE FROM sessoes WHERE agendamento_id = $1', [id]);
    }
    await auditar(req, 'agendamento.status', 'cliente', atual.cliente_id, { agendamento_id: id, de: atual.status, para: d.status });
    return one(`${SELECT_AG} WHERE a.id = $1`, [id]);
  });

  app.get('/clientes/:id/agendamentos', ver, async (req) =>
    query(`${SELECT_AG} WHERE a.cliente_id = $1 ORDER BY a.inicio DESC LIMIT 100`, [validar(uuid, req.params.id)]));
}
