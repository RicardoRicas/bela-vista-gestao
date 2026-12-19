// Testes de pacotes e sessões (fase 3). Use um banco de TESTE.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import { criarApp } from '../src/app.js';
import { pool } from '../src/lib/db.js';
import { migrate } from '../db/migrate.js';

let app, admin, vend, bio, cliente, modelos, procs, adminId;
const req = (s, method, url, payload) => app.inject({ method, url, payload, headers: { cookie: s.cookie } });
async function login(email) {
  const r = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { email, senha: 'senha12345' } });
  return { cookie: `bv_sessao=${r.cookies.find((c) => c.name === 'bv_sessao').value}` };
}
const hojeSP = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' }).format(new Date());
const somaDias = (iso, n) => { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
function ultimoDiaUtil() { let d = somaDias(hojeSP(), -1); while ([0, 6].includes(new Date(d + 'T12:00:00Z').getUTCDay())) d = somaDias(d, -1); return d; }
function proximoDiaUtil(min) { let d = somaDias(hojeSP(), min); while ([0, 6].includes(new Date(d + 'T12:00:00Z').getUTCDay())) d = somaDias(d, 1); return d; }

before(async () => {
  await migrate();
  await pool.query('TRUNCATE sessoes, pacotes_cliente, agendamentos, bloqueios, auditoria, termos_assinados, fotos, anamneses, clientes, usuarios, parceiros CASCADE');
  const h = await bcrypt.hash('senha12345', 4);
  await pool.query(`INSERT INTO usuarios (nome,email,senha_hash,perfil,atende) VALUES
    ('Jacqueline','adm@t.com',$1,'ADMIN',true), ('Camila','vend@t.com',$1,'VENDEDORA',false), ('Bio','bio@t.com',$1,'PROFISSIONAL',true)`, [h]);
  app = await criarApp({ logger: false });
  admin = await login('adm@t.com'); vend = await login('vend@t.com'); bio = await login('bio@t.com');
  cliente = (await req(admin, 'POST', '/api/clientes', { nome: 'Ana' })).json();
  modelos = (await req(vend, 'GET', '/api/pacotes/modelos')).json();
  const cfg = (await req(admin, 'GET', '/api/agenda/config')).json();
  procs = Object.fromEntries(cfg.procedimentos.map((p) => [p.nome, p.id]));
  adminId = cfg.profissionais.find((p) => p.nome === 'Jacqueline').id;
});
after(async () => { await app.close(); await pool.end(); });
const modelo = (n) => modelos.find((m) => m.nome === n);

test('os quatro pacotes da clínica já vêm cadastrados', () => {
  for (const n of ['Tratamento Capilar', 'Vasinhos', 'Botox a cada 6 meses', 'Microagulhamento']) assert.ok(modelo(n), n);
  assert.equal(modelo('Botox a cada 6 meses').intervalo_dias, 180);
  assert.equal(modelo('Botox a cada 6 meses').procedimento_nome, 'Toxina botulínica');
});

let micro;
test('vendedora vende pacote; validade calculada; fica atribuída a ela', async () => {
  const r = await req(vend, 'POST', `/api/clientes/${cliente.id}/pacotes`, { modelo_id: modelo('Microagulhamento').id, preco_total: 1200 });
  assert.equal(r.statusCode, 201, r.body);
  micro = r.json();
  assert.equal(micro.sessoes_total, 4);
  assert.equal(micro.validade, somaDias(hojeSP(), 180));
  assert.equal(micro.vendedora_nome, 'Camila');
  assert.equal(micro.situacao, 'ATIVO');
  assert.equal(micro.proxima_prevista, hojeSP(), 'primeira sessão já pode ser marcada');
});

test('agendar pelo pacote preenche o procedimento; "Atendido" dá baixa; desfazer devolve', async () => {
  const futuro = await req(vend, 'POST', '/api/agenda', { cliente_id: cliente.id, profissional_id: adminId, pacote_id: micro.id, inicio: `${proximoDiaUtil(3)}T10:00:00-03:00` });
  const tentativa = await req(admin, 'PATCH', `/api/agenda/${futuro.json().id}/status`, { status: 'ATENDIDO' });
  assert.equal(tentativa.statusCode, 400, 'não marca atendido antes do dia');
  await req(admin, 'PATCH', `/api/agenda/${futuro.json().id}/status`, { status: 'CANCELADO' });

  const dia = ultimoDiaUtil(); // atendimento de ontem, lançado depois
  let r = await req(vend, 'POST', '/api/agenda', { cliente_id: cliente.id, profissional_id: adminId, pacote_id: micro.id, inicio: `${dia}T10:00:00-03:00` });
  assert.equal(r.statusCode, 201, r.body);
  const ag = r.json();
  assert.equal(ag.procedimento_nome, 'Microagulhamento');
  assert.equal(ag.pacote_nome, 'Microagulhamento');

  r = await req(admin, 'PATCH', `/api/agenda/${ag.id}/status`, { status: 'ATENDIDO' });
  assert.ok(r.json().sessao_id, 'sessão criada');
  let p = (await req(admin, 'GET', `/api/clientes/${cliente.id}/pacotes`)).json().pacotes[0];
  assert.equal(p.sessoes_usadas, 1);
  assert.equal(p.proxima_prevista, somaDias(dia, 30), 'próxima = última + intervalo');

  await req(admin, 'PATCH', `/api/agenda/${ag.id}/status`, { status: 'CHEGOU' });
  p = (await req(admin, 'GET', `/api/clientes/${cliente.id}/pacotes`)).json().pacotes[0];
  assert.equal(p.sessoes_usadas, 0, 'desfazer "Atendido" devolve a sessão');
  await req(admin, 'PATCH', `/api/agenda/${ag.id}/status`, { status: 'ATENDIDO' });
});

test('não deixa agendar mais sessões do que o pacote tem', async () => {
  for (let i = 0; i < 3; i++) {
    const r = await req(vend, 'POST', '/api/agenda', { cliente_id: cliente.id, profissional_id: adminId, pacote_id: micro.id, inicio: `${proximoDiaUtil(10 + i)}T14:00:00-03:00` });
    assert.equal(r.statusCode, 201, r.body);
  }
  const r = await req(vend, 'POST', '/api/agenda', { cliente_id: cliente.id, profissional_id: adminId, pacote_id: micro.id, inicio: `${proximoDiaUtil(20)}T14:00:00-03:00` });
  assert.equal(r.statusCode, 409);
  assert.match(r.json().erro, /usadas ou agendadas/);
});

test('sessão manual com produto e lote (botox); vendedora não vê dados clínicos', async () => {
  const bx = (await req(admin, 'POST', `/api/clientes/${cliente.id}/pacotes`, { modelo_id: modelo('Botox a cada 6 meses').id, data_compra: somaDias(hojeSP(), -200) })).json();
  let r = await req(bio, 'POST', `/api/clientes/${cliente.id}/sessoes`, {
    pacote_id: bx.id, realizada_em: `${somaDias(hojeSP(), -190)}T10:00:00-03:00`, produto: 'Botox Allergan', lote: 'C1234', quantidade: '50 U', regiao: 'Terço superior' });
  assert.equal(r.statusCode, 201, r.body);
  assert.equal(r.json().procedimento_nome, 'Toxina botulínica');
  const daBio = (await req(bio, 'GET', `/api/clientes/${cliente.id}/pacotes`)).json().sessoes.find((s) => s.lote);
  assert.equal(daBio.lote, 'C1234');
  const daVend = (await req(vend, 'GET', `/api/clientes/${cliente.id}/pacotes`)).json().sessoes;
  assert.ok(daVend.every((s) => s.lote === undefined && s.produto === undefined));
  assert.equal((await req(vend, 'POST', `/api/clientes/${cliente.id}/sessoes`, { procedimento_id: procs.Peeling, realizada_em: new Date().toISOString() })).statusCode, 403);
});

test('retornos: botox de 6 meses atrás aparece como pendente', async () => {
  const r = (await req(vend, 'GET', '/api/pacotes/retornos?dias=30')).json();
  const bx = r.pendentes.find((p) => p.nome === 'Botox a cada 6 meses');
  assert.ok(bx, 'botox vencido para retorno');
  assert.equal(bx.proxima_prevista, somaDias(hojeSP(), -10));
  assert.equal(bx.cliente_nome, 'Ana');
  assert.ok(!r.pendentes.find((p) => p.id === micro.id), 'microagulhamento já tem agendamento futuro');
});

test('sessão avulsa e pacote completo / cancelado', async () => {
  let r = await req(bio, 'POST', `/api/clientes/${cliente.id}/sessoes`, { procedimento_id: procs.Peeling, realizada_em: new Date().toISOString() });
  assert.equal(r.statusCode, 201);
  assert.equal(r.json().pacote_id, null);

  const cap = (await req(admin, 'POST', `/api/clientes/${cliente.id}/pacotes`, { modelo_id: modelo('Vasinhos').id, sessoes_total: 1 })).json();
  await req(bio, 'POST', `/api/clientes/${cliente.id}/sessoes`, { pacote_id: cap.id, realizada_em: new Date().toISOString() });
  r = await req(bio, 'POST', `/api/clientes/${cliente.id}/sessoes`, { pacote_id: cap.id, realizada_em: new Date().toISOString() });
  assert.equal(r.statusCode, 409);
  const ps = (await req(admin, 'GET', `/api/clientes/${cliente.id}/pacotes`)).json().pacotes;
  assert.equal(ps.find((p) => p.id === cap.id).situacao, 'CONCLUIDO');

  assert.equal((await req(vend, 'PATCH', `/api/pacotes/${micro.id}/cancelar`, { motivo: 'x' })).statusCode, 403);
  r = await req(admin, 'PATCH', `/api/pacotes/${micro.id}/cancelar`, { motivo: 'Desistiu' });
  assert.equal(r.json().situacao, 'CANCELADO');
  assert.equal(r.json().sessoes_agendadas, 0, 'agendamentos futuros soltos do pacote');
});
