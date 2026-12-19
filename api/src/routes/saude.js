// Anamnese, fotos e termos: dados de saúde (sensíveis pela LGPD)
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { one, query } from '../lib/db.js';
import { exigir, erro } from '../lib/auth.js';
import { auditar } from '../lib/auditoria.js';
import { validar, opcional, uuid } from '../lib/validar.js';
import { ANAMNESE } from '../lib/anamnese.js';
import { cifrar, decifrar } from '../lib/cripto.js';
import { config } from '../lib/config.js';

const MIMES = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'];
const dirFotos = () => path.join(config.dataDir, 'fotos');

async function clienteExiste(id) {
  if (!(await one('SELECT 1 FROM clientes WHERE id = $1', [id]))) throw erro(404, 'Cliente não encontrada');
}

export default async function (app) {
  const ver = { preHandler: exigir('saude.ver') };
  const editar = { preHandler: exigir('saude.editar') };

  // ---------- Anamnese ----------
  app.get('/anamnese/modelo', ver, async () => ANAMNESE);

  app.get('/clientes/:id/anamneses', ver, async (req) => {
    const id = validar(uuid, req.params.id);
    await clienteExiste(id);
    await auditar(req, 'anamnese.visualizada', 'cliente', id);
    return query(
      `SELECT a.id, a.respostas, a.criado_em, u.nome AS criado_por_nome
       FROM anamneses a LEFT JOIN usuarios u ON u.id = a.criado_por
       WHERE a.cliente_id = $1 ORDER BY a.criado_em DESC`, [id]);
  });

  app.post('/clientes/:id/anamneses', editar, async (req, reply) => {
    const id = validar(uuid, req.params.id);
    await clienteExiste(id);
    const { respostas } = validar(z.object({ respostas: z.record(z.string(), z.any()) }), req.body);
    const faltando = ANAMNESE.flatMap((s) => s.campos)
      .filter((c) => c.obrigatorio && !String(respostas[c.id] ?? '').trim());
    if (faltando.length) throw erro(400, `Preencha: ${faltando.map((c) => c.rotulo).join(', ')}`);
    const a = await one(
      'INSERT INTO anamneses (cliente_id, respostas, criado_por) VALUES ($1,$2,$3) RETURNING id, criado_em',
      [id, respostas, req.usuario.id]);
    await auditar(req, 'anamnese.criada', 'cliente', id, { anamnese_id: a.id });
    reply.code(201);
    return a;
  });

  // ---------- Fotos ----------
  app.get('/clientes/:id/fotos', ver, async (req) => {
    const id = validar(uuid, req.params.id);
    await clienteExiste(id);
    return query(
      `SELECT f.id, f.tipo, f.procedimento, f.regiao, f.descricao, f.data_foto, f.mime, f.tamanho, f.criado_em,
              u.nome AS criado_por_nome
       FROM fotos f LEFT JOIN usuarios u ON u.id = f.criado_por
       WHERE f.cliente_id = $1 ORDER BY f.data_foto DESC, f.criado_em DESC`, [id]);
  });

  app.post('/clientes/:id/fotos', editar, async (req, reply) => {
    const id = validar(uuid, req.params.id);
    await clienteExiste(id);
    const campos = {};
    let arquivo = null;
    for await (const parte of req.parts()) {
      if (parte.type === 'file') {
        if (!MIMES.includes(parte.mimetype)) throw erro(400, 'Envie uma imagem JPG, PNG, WEBP ou HEIC');
        arquivo = { mime: parte.mimetype, buffer: await parte.toBuffer() };
      } else {
        campos[parte.fieldname] = parte.value;
      }
    }
    if (!arquivo) throw erro(400, 'Nenhuma foto enviada');
    const d = validar(z.object({
      tipo: z.enum(['ANTES', 'DEPOIS', 'OUTRA']).default('OUTRA'),
      procedimento: opcional(z.string().trim()),
      regiao: opcional(z.string().trim()),
      descricao: opcional(z.string().trim()),
      data_foto: opcional(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)),
    }), campos);

    const nome = `${id}/${crypto.randomUUID()}.enc`;
    const destino = path.join(dirFotos(), nome);
    await fs.mkdir(path.dirname(destino), { recursive: true });
    await fs.writeFile(destino, cifrar(arquivo.buffer), { mode: 0o600 });

    const f = await one(
      `INSERT INTO fotos (cliente_id, tipo, procedimento, regiao, descricao, data_foto, arquivo, mime, tamanho, criado_por)
       VALUES ($1,$2,$3,$4,$5,coalesce($6::date, current_date),$7,$8,$9,$10) RETURNING id`,
      [id, d.tipo, d.procedimento, d.regiao, d.descricao, d.data_foto, nome, arquivo.mime, arquivo.buffer.length, req.usuario.id]);
    await auditar(req, 'foto.enviada', 'cliente', id, { foto_id: f.id, tipo: d.tipo });
    reply.code(201);
    return f;
  });

  app.get('/fotos/:id/arquivo', ver, async (req, reply) => {
    const id = validar(uuid, req.params.id);
    const f = await one('SELECT * FROM fotos WHERE id = $1', [id]);
    if (!f) throw erro(404, 'Foto não encontrada');
    const caminho = path.join(dirFotos(), f.arquivo);
    if (!caminho.startsWith(dirFotos() + path.sep)) throw erro(400, 'Caminho inválido');
    const dados = decifrar(await fs.readFile(caminho));
    await auditar(req, 'foto.visualizada', 'cliente', f.cliente_id, { foto_id: id });
    reply.header('Cache-Control', 'private, no-store').type(f.mime);
    return dados;
  });

  app.delete('/fotos/:id', { preHandler: exigir('saude.excluir') }, async (req) => {
    const id = validar(uuid, req.params.id);
    const f = await one('DELETE FROM fotos WHERE id = $1 RETURNING *', [id]);
    if (!f) throw erro(404, 'Foto não encontrada');
    await fs.rm(path.join(dirFotos(), f.arquivo), { force: true });
    await auditar(req, 'foto.excluida', 'cliente', f.cliente_id, { foto_id: id });
    return { ok: true };
  });

  // ---------- Termos de consentimento ----------
  app.get('/termos/modelos', ver, async (req) =>
    query(`SELECT * FROM termos_modelo ${req.query.todos ? '' : 'WHERE ativo'} ORDER BY criado_em`));

  const schemaModelo = z.object({
    titulo: z.string().trim().min(3),
    conteudo: z.string().trim().min(20, 'o texto do termo está muito curto'),
    ativo: z.boolean().optional(),
  });

  app.post('/termos/modelos', { preHandler: exigir('termos.gerenciar') }, async (req, reply) => {
    const d = validar(schemaModelo, req.body);
    const t = await one('INSERT INTO termos_modelo (titulo, conteudo) VALUES ($1,$2) RETURNING *', [d.titulo, d.conteudo]);
    await auditar(req, 'termo_modelo.criado', 'termo_modelo', t.id);
    reply.code(201);
    return t;
  });

  app.put('/termos/modelos/:id', { preHandler: exigir('termos.gerenciar') }, async (req) => {
    const id = validar(uuid, req.params.id);
    const d = validar(schemaModelo, req.body);
    const t = await one(
      'UPDATE termos_modelo SET titulo=$2, conteudo=$3, ativo=coalesce($4, ativo) WHERE id=$1 RETURNING *',
      [id, d.titulo, d.conteudo, d.ativo ?? null]);
    if (!t) throw erro(404, 'Modelo não encontrado');
    await auditar(req, 'termo_modelo.alterado', 'termo_modelo', id);
    return t;
  });

  app.get('/clientes/:id/termos', ver, async (req) => {
    const id = validar(uuid, req.params.id);
    await clienteExiste(id);
    return query(
      `SELECT t.id, t.titulo, t.procedimento, t.assinado_em, u.nome AS registrado_por_nome
       FROM termos_assinados t LEFT JOIN usuarios u ON u.id = t.registrado_por
       WHERE t.cliente_id = $1 ORDER BY t.assinado_em DESC`, [id]);
  });

  app.get('/termos/assinados/:id', ver, async (req) => {
    const id = validar(uuid, req.params.id);
    const t = await one(
      `SELECT t.*, c.nome AS cliente_nome, c.cpf AS cliente_cpf, u.nome AS registrado_por_nome
       FROM termos_assinados t JOIN clientes c ON c.id = t.cliente_id
       LEFT JOIN usuarios u ON u.id = t.registrado_por WHERE t.id = $1`, [id]);
    if (!t) throw erro(404, 'Termo não encontrado');
    await auditar(req, 'termo.visualizado', 'cliente', t.cliente_id, { termo_id: id });
    return t;
  });

  app.post('/clientes/:id/termos', editar, async (req, reply) => {
    const id = validar(uuid, req.params.id);
    await clienteExiste(id);
    const d = validar(z.object({
      modelo_id: uuid,
      procedimento: opcional(z.string().trim()),
      assinatura_png: z.string()
        .startsWith('data:image/png;base64,', 'assinatura inválida')
        .max(700_000, 'assinatura muito grande'),
    }), req.body);
    const m = await one('SELECT * FROM termos_modelo WHERE id = $1 AND ativo', [d.modelo_id]);
    if (!m) throw erro(404, 'Modelo de termo não encontrado');
    const t = await one(
      `INSERT INTO termos_assinados (cliente_id, modelo_id, titulo, conteudo, procedimento, assinatura_png, ip, registrado_por)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id, assinado_em`,
      [id, m.id, m.titulo, m.conteudo, d.procedimento, d.assinatura_png, req.ip, req.usuario.id]);
    await auditar(req, 'termo.assinado', 'cliente', id, { termo_id: t.id, titulo: m.titulo });
    reply.code(201);
    return t;
  });
}
