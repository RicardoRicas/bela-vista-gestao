import { one } from './db.js';
import { pode } from './permissoes.js';

export const COOKIE = 'bv_sessao';

class ErroHttp extends Error {
  constructor(status, msg) { super(msg); this.statusCode = status; }
}
export const erro = (status, msg) => new ErroHttp(status, msg);

// Carrega o usuário da sessão a cada requisição, para que desativar
// alguém ou vencer o acesso temporário tenha efeito na hora.
export async function autenticar(req) {
  const token = req.cookies[COOKIE];
  if (!token) throw erro(401, 'Faça login para continuar');
  let payload;
  try {
    payload = req.server.jwt.verify(token);
  } catch {
    throw erro(401, 'Sessão expirada, faça login novamente');
  }
  const u = await one(
    'SELECT id, nome, email, perfil, parceiro_id, acesso_ate, ativo FROM usuarios WHERE id = $1',
    [payload.sub]
  );
  if (!u || !u.ativo) throw erro(401, 'Usuário desativado');
  if (u.acesso_ate && new Date(u.acesso_ate) < new Date()) throw erro(401, 'Seu acesso temporário terminou');
  req.usuario = u;
}

export function exigir(...permissoes) {
  return async (req) => {
    await autenticar(req);
    if (!permissoes.some((p) => pode(req.usuario.perfil, p))) {
      throw erro(403, 'Você não tem permissão para isso');
    }
  };
}
