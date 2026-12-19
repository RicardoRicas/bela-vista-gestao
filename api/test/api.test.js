// Testes de ponta a ponta da API contra um PostgreSQL real.
// Rode num banco de TESTE: as tabelas são limpas no início.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import bcrypt from 'bcryptjs';
import { criarApp } from '../src/app.js';
import { pool } from '../src/lib/db.js';
import { migrate } from '../db/migrate.js';
import { config } from '../src/lib/config.js';

let app;
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==', 'base64');

async function login(email, senha = 'senha12345') {
  const r = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { email, senha } });
  assert.equal(r.statusCode, 200, r.body);
  const c = r.cookies.find((c) => c.name === 'bv_sessao');
  return { cookie: `bv_sessao=${c.value}` };
}
const req = (s, method, url, payload) => app.inject({ method, url, payload, headers: { cookie: s.cookie } });

let admin, parceiroId, clienteId;

before(async () => {
  await migrate();
  await pool.query('TRUNCATE auditoria, termos_assinados, termos_modelo, fotos, anamneses, clientes, usuarios, parceiros CASCADE');
  const h = await bcrypt.hash('senha12345', 4);
  await pool.query("INSERT INTO usuarios (nome,email,senha_hash,perfil) VALUES ('Admin','admin@t.com',$1,'ADMIN')", [h]);
  app = await criarApp({ logger: false });
  admin = await login('admin@t.com');
});
after(async () => { await app.close(); await pool.end(); });

test('login errado é recusado e sem sessão não acessa', async () => {
  const r = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { email: 'admin@t.com', senha: 'x' } });
  assert.equal(r.statusCode, 401);
  assert.equal((await app.inject({ url: '/api/clientes' })).statusCode, 401);
});

test('admin cria parceiro, usuários e cliente', async () => {
  let r = await req(admin, 'POST', '/api/parceiros', { nome: 'Salão Bella', comissao_pct: 10 });
  assert.equal(r.statusCode, 201); parceiroId = r.json().id;

  for (const [email, perfil, extra] of [
    ['vend@t.com', 'VENDEDORA', {}],
    ['bio@t.com', 'PROFISSIONAL', { acesso_ate: new Date(Date.now() + 3600e3).toISOString() }],
    ['salao@t.com', 'PARCEIRO', { parceiro_id: parceiroId }],
  ]) {
    r = await req(admin, 'POST', '/api/usuarios', { nome: perfil, email, perfil, senha: 'senha12345', ...extra });
    assert.equal(r.statusCode, 201, r.body);
  }

  r = await req(admin, 'POST', '/api/clientes', { nome: 'Maria Souza', cpf: '529.982.247-25', telefone: '(11) 98888-7777', consentimento_lgpd: true });
  assert.equal(r.statusCode, 201, r.body); clienteId = r.json().id;
  r = await req(admin, 'POST', '/api/clientes', { nome: 'Outra', cpf: '529.982.247-25' });
  assert.equal(r.statusCode, 409, 'CPF duplicado');
  r = await req(admin, 'POST', '/api/clientes', { nome: 'Outra', cpf: '111.111.111-11' });
  assert.equal(r.statusCode, 400, 'CPF inválido');
});

test('busca por nome, CPF e telefone', async () => {
  for (const b of ['maria', '52998', '988887777']) {
    const r = await req(admin, 'GET', `/api/clientes?busca=${b}`);
    assert.equal(r.json().total, 1, `busca ${b}`);
  }
});

test('vendedora vê cadastro mas não dados de saúde', async () => {
  const v = await login('vend@t.com');
  const r = await req(v, 'POST', '/api/clientes', { nome: 'Cliente da Vendedora', origem: 'INSTAGRAM' });
  assert.equal(r.statusCode, 201);
  const c = (await req(v, 'GET', `/api/clientes/${r.json().id}`)).json();
  assert.ok(c.vendedora_nome, 'vendedora atribuída');
  assert.equal(c.total_fotos, undefined);
  assert.equal((await req(v, 'GET', `/api/clientes/${clienteId}/anamneses`)).statusCode, 403);
  assert.equal((await req(v, 'GET', '/api/usuarios')).statusCode, 403);
});

test('salão parceiro só vê as próprias indicações', async () => {
  const p = await login('salao@t.com');
  let r = await req(p, 'POST', '/api/clientes', { nome: 'Indicada do Salão', telefone: '11 97777-0000', origem: 'GOOGLE' });
  assert.equal(r.statusCode, 201);
  const lista = (await req(p, 'GET', '/api/clientes')).json();
  assert.equal(lista.total, 1);
  assert.deepEqual(Object.keys(lista.itens[0]).sort(), ['criado_em', 'id', 'nome', 'telefone']);
  assert.equal((await req(p, 'GET', `/api/clientes/${clienteId}`)).statusCode, 404);
  const c = (await req(admin, 'GET', `/api/clientes/${r.json().id}`)).json();
  assert.equal(c.origem, 'PARCEIRO'); assert.equal(c.parceiro_id, parceiroId);
});

test('biomédica preenche anamnese (versões)', async () => {
  const b = await login('bio@t.com');
  let r = await req(b, 'POST', `/api/clientes/${clienteId}/anamneses`, { respostas: {} });
  assert.equal(r.statusCode, 400, 'obrigatório');
  r = await req(b, 'POST', `/api/clientes/${clienteId}/anamneses`, { respostas: { queixa_principal: 'Manchas', doencas: ['Nenhuma'] } });
  assert.equal(r.statusCode, 201);
  await req(b, 'POST', `/api/clientes/${clienteId}/anamneses`, { respostas: { queixa_principal: 'Manchas e rugas' } });
  const lista = (await req(b, 'GET', `/api/clientes/${clienteId}/anamneses`)).json();
  assert.equal(lista.length, 2);
  assert.equal(lista[0].respostas.queixa_principal, 'Manchas e rugas');
});

test('foto é gravada criptografada e devolvida intacta', async () => {
  const fronteira = '----bv';
  const corpo = Buffer.concat([
    Buffer.from(`--${fronteira}\r\nContent-Disposition: form-data; name="tipo"\r\n\r\nANTES\r\n`),
    Buffer.from(`--${fronteira}\r\nContent-Disposition: form-data; name="procedimento"\r\n\r\nPeeling\r\n`),
    Buffer.from(`--${fronteira}\r\nContent-Disposition: form-data; name="foto"; filename="a.png"\r\nContent-Type: image/png\r\n\r\n`),
    PNG, Buffer.from(`\r\n--${fronteira}--\r\n`),
  ]);
  const r = await app.inject({ method: 'POST', url: `/api/clientes/${clienteId}/fotos`, payload: corpo,
    headers: { cookie: admin.cookie, 'content-type': `multipart/form-data; boundary=${fronteira}` } });
  assert.equal(r.statusCode, 201, r.body);
  const { rows: [f] } = await pool.query('SELECT arquivo FROM fotos WHERE id = $1', [r.json().id]);
  const noDisco = await fs.readFile(path.join(config.dataDir, 'fotos', f.arquivo));
  assert.ok(!noDisco.includes(PNG.subarray(0, 8)), 'arquivo em disco não pode ser PNG legível');
  const g = await req(admin, 'GET', `/api/fotos/${r.json().id}/arquivo`);
  assert.equal(g.statusCode, 200);
  assert.deepEqual(g.rawPayload, PNG);
});

test('termo assinado guarda cópia do texto', async () => {
  const m = (await req(admin, 'POST', '/api/termos/modelos', { titulo: 'Termo de teste', conteudo: 'Declaro que fui informada sobre o procedimento.' })).json();
  const r = await req(admin, 'POST', `/api/clientes/${clienteId}/termos`, {
    modelo_id: m.id, procedimento: 'Peeling', assinatura_png: 'data:image/png;base64,' + PNG.toString('base64') });
  assert.equal(r.statusCode, 201, r.body);
  await req(admin, 'PUT', `/api/termos/modelos/${m.id}`, { titulo: m.titulo, conteudo: m.conteudo + ' (texto alterado depois)' });
  const t = (await req(admin, 'GET', `/api/termos/assinados/${r.json().id}`)).json();
  assert.equal(t.conteudo, m.conteudo);
});

test('acesso temporário vencido bloqueia na hora', async () => {
  const b = await login('bio@t.com');
  await pool.query("UPDATE usuarios SET acesso_ate = now() - interval '1 minute' WHERE email = 'bio@t.com'");
  const r = await req(b, 'GET', '/api/clientes');
  assert.equal(r.statusCode, 401);
  assert.match(r.json().erro, /temporário/);
});

test('auditoria registra acessos a dados de saúde', async () => {
  const log = (await req(admin, 'GET', `/api/auditoria?cliente_id=${clienteId}`)).json();
  const acoes = new Set(log.map((l) => l.acao));
  for (const a of ['cliente.criado', 'anamnese.criada', 'anamnese.visualizada', 'foto.enviada', 'foto.visualizada', 'termo.assinado']) {
    assert.ok(acoes.has(a), `faltou ${a}`);
  }
});
