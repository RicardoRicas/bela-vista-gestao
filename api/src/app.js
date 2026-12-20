import Fastify from 'fastify';
import cookie from '@fastify/cookie';
import jwt from '@fastify/jwt';
import multipart from '@fastify/multipart';
import rateLimit from '@fastify/rate-limit';
import helmet from '@fastify/helmet';
import { config } from './lib/config.js';
import { pool } from './lib/db.js';
import auth from './routes/auth.js';
import usuarios from './routes/usuarios.js';
import parceiros from './routes/parceiros.js';
import clientes from './routes/clientes.js';
import saude from './routes/saude.js';
import auditoria from './routes/auditoria.js';
import agenda from './routes/agenda.js';
import pacotes from './routes/pacotes.js';
import financeiro from './routes/financeiro.js';

export async function criarApp(opts = {}) {
  const app = Fastify({
    logger: opts.logger ?? { level: 'info' },
    trustProxy: true,
    bodyLimit: 2 * 1024 * 1024,
  });

  await app.register(helmet, { contentSecurityPolicy: false });
  await app.register(cookie);
  await app.register(jwt, { secret: config.jwtSecret });
  await app.register(rateLimit, { global: false });
  await app.register(multipart, { limits: { fileSize: 15 * 1024 * 1024, files: 1 } });

  app.setErrorHandler((err, req, reply) => {
    const status = err.statusCode || 500;
    if (status >= 500) req.log.error(err);
    if (err.code === 'FST_REQ_FILE_TOO_LARGE') return reply.code(413).send({ erro: 'Foto muito grande (máximo 15 MB)' });
    if (status === 429) return reply.code(429).send({ erro: 'Muitas tentativas. Aguarde alguns minutos.' });
    reply.code(status).send({ erro: status >= 500 ? 'Erro interno no servidor' : err.message });
  });

  app.get('/api/saude', async () => {
    await pool.query('SELECT 1');
    return { ok: true };
  });

  await app.register(auth, { prefix: '/api/auth' });
  await app.register(usuarios, { prefix: '/api/usuarios' });
  await app.register(parceiros, { prefix: '/api/parceiros' });
  await app.register(clientes, { prefix: '/api/clientes' });
  await app.register(saude, { prefix: '/api' });
  await app.register(auditoria, { prefix: '/api/auditoria' });
  await app.register(agenda, { prefix: '/api' });
  await app.register(pacotes, { prefix: '/api' });
  await app.register(financeiro, { prefix: '/api' });

  return app;
}
