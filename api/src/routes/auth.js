import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { one, query } from '../lib/db.js';
import { autenticar, COOKIE, erro } from '../lib/auth.js';
import { auditar } from '../lib/auditoria.js';
import { validar } from '../lib/validar.js';
import { config } from '../lib/config.js';
import { PERMISSOES } from '../lib/permissoes.js';

export default async function (app) {
  app.post('/login', {
    config: { rateLimit: { max: 10, timeWindow: '15 minutes' } },
  }, async (req, reply) => {
    const { email, senha } = validar(z.object({ email: z.string().min(3), senha: z.string().min(1) }), req.body);
    const u = await one('SELECT * FROM usuarios WHERE lower(email) = lower($1)', [email.trim()]);
    const ok = u && (await bcrypt.compare(senha, u.senha_hash));
    if (!ok) {
      await auditar(req, 'login.falhou', 'usuario', null, { email });
      throw erro(401, 'E-mail ou senha incorretos');
    }
    if (!u.ativo) throw erro(401, 'Usuário desativado');
    if (u.acesso_ate && new Date(u.acesso_ate) < new Date()) throw erro(401, 'Seu acesso temporário terminou');

    const token = app.jwt.sign({ sub: u.id }, { expiresIn: `${config.sessionHours}h` });
    reply.setCookie(COOKIE, token, {
      httpOnly: true, sameSite: 'strict', secure: config.secureCookie, path: '/',
      maxAge: config.sessionHours * 3600,
    });
    await query('UPDATE usuarios SET ultimo_login = now() WHERE id = $1', [u.id]);
    req.usuario = u;
    await auditar(req, 'login', 'usuario', u.id);
    return { id: u.id, nome: u.nome, perfil: u.perfil };
  });

  app.post('/logout', async (req, reply) => {
    reply.clearCookie(COOKIE, { path: '/' });
    return { ok: true };
  });

  app.get('/eu', { preHandler: autenticar }, async (req) => ({
    ...req.usuario,
    permissoes: PERMISSOES[req.usuario.perfil],
  }));

  app.post('/senha', { preHandler: autenticar }, async (req) => {
    const { atual, nova } = validar(z.object({
      atual: z.string(),
      nova: z.string().min(8, 'a nova senha precisa ter pelo menos 8 caracteres'),
    }), req.body);
    const u = await one('SELECT senha_hash FROM usuarios WHERE id = $1', [req.usuario.id]);
    if (!(await bcrypt.compare(atual, u.senha_hash))) throw erro(400, 'Senha atual incorreta');
    await query('UPDATE usuarios SET senha_hash = $1 WHERE id = $2', [await bcrypt.hash(nova, 11), req.usuario.id]);
    await auditar(req, 'senha.alterada', 'usuario', req.usuario.id);
    return { ok: true };
  });
}
