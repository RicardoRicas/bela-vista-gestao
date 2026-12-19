// Chamadas à API. A sessão fica num cookie httpOnly (o JavaScript não lê o token).
export class ErroApi extends Error {
  constructor(status, msg) { super(msg); this.status = status; }
}

let aoExpirar = () => {};
export const quandoSessaoExpirar = (fn) => { aoExpirar = fn; };

export async function api(caminho, { method = 'GET', body, form } = {}) {
  const r = await fetch(`/api${caminho}`, {
    method,
    credentials: 'same-origin',
    headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    body: form ?? (body !== undefined ? JSON.stringify(body) : undefined),
  });
  if (r.status === 401 && !caminho.startsWith('/auth/login')) aoExpirar();
  const tipo = r.headers.get('content-type') || '';
  const dados = tipo.includes('json') ? await r.json() : null;
  if (!r.ok) throw new ErroApi(r.status, dados?.erro || 'Não foi possível concluir. Tente de novo.');
  return dados;
}
