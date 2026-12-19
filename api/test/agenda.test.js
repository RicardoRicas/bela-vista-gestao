// Testes da agenda (fase 2) contra PostgreSQL real. Use um banco de TESTE.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import { criarApp } from '../src/app.js';
import { pool } from '../src/lib/db.js';
import { migrate } from '../db/migrate.js';

let app, admin, vend, salao, bio, cliente, cfg;
const req = (s, method, url, payload) => app.inject({ method, url, payload, headers: { cookie: s.cookie } });
async function login(email) {
  const r = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { email, senha: 'senha12345' } });
  assert.equal(r.statusCode, 200, r.body);
  return { cookie: `bv_sessao=${r.cookies.find((c) => c.name === 'bv_sessao').value}` };
}

// Próxima segunda-feira com pelo menos 7 dias de folga
function proximaSegunda() {
  const d = new Date(Date.now() + 7 * 864e5);
  while (d.getUTCDay() !== 1) d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}
const SEG = proximaSegunda();
const somaDias = (iso, n) => { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const TER = somaDias(SEG, 1), SAB = somaDias(SEG, 5), DOM = somaDias(SEG, 6);
const em = (dia, hora) => `${dia}T${hora}:00-03:00`;

before(async () => {
  await migrate();
  await pool.query('TRUNCATE agendamentos, bloqueios, auditoria, termos_assinados, fotos, anamneses, clientes, usuarios, parceiros CASCADE');
  await pool.query("DELETE FROM salas WHERE nome <> 'Sala 1'");
  const h = await bcrypt.hash('senha12345', 4);
  await pool.query("INSERT INTO parceiros (id, nome) VALUES ('00000000-0000-0000-0000-000000000001', 'Salão')");
  await pool.query(`INSERT INTO usuarios (nome,email,senha_hash,perfil,atende,parceiro_id) VALUES
    ('Jacqueline','adm@t.com',$1,'ADMIN',true,null), ('Camila','vend@t.com',$1,'VENDEDORA',false,null),
    ('Salão','salao@t.com',$1,'PARCEIRO',false,'00000000-0000-0000-0000-000000000001')`, [h]);
  app = await criarApp({ logger: false });
  admin = await login('adm@t.com'); vend = await login('vend@t.com'); salao = await login('salao@t.com');
  const r = await req(admin, 'POST', '/api/usuarios', { nome: 'Dra. Fernanda', email: 'bio@t.com', perfil: 'PROFISSIONAL', senha: 'senha12345' });
  bio = r.json();
  cliente = (await req(admin, 'POST', '/api/clientes', { nome: 'Maria' })).json();
  cfg = (await req(admin, 'GET', '/api/agenda/config')).json();
});
after(async () => { await app.close(); await pool.end(); });

const proc = (nome) => cfg.procedimentos.find((p) => p.nome === nome).id;
const adminId = () => cfg.profissionais.find((p) => p.nome === 'Jacqueline').id;

test('configuração inicial: horários seg–sex 9–19, sáb 9–13, domingo fechado', () => {
  assert.equal(cfg.horarios.length, 6);
  assert.deepEqual(cfg.horarios.find((h) => h.dia_semana === 6), { dia_semana: 6, abre: '09:00', fecha: '13:00' });
  assert.ok(!cfg.horarios.find((h) => h.dia_semana === 0));
  assert.equal(cfg.profissionais.length, 2, 'Jacqueline e a biomédica atendem; vendedora não');
});

let ag1;
test('agenda com duração do procedimento e sala automática', async () => {
  const r = await req(admin, 'POST', '/api/agenda', { cliente_id: cliente.id, profissional_id: adminId(), procedimento_id: proc('Toxina botulínica'), inicio: em(SEG, '10:00') });
  assert.equal(r.statusCode, 201, r.body);
  ag1 = r.json();
  assert.equal(new Date(ag1.fim) - new Date(ag1.inicio), 45 * 60000);
  assert.equal(ag1.sala_nome, 'Sala 1');
});

test('não deixa encaixe duplo da mesma profissional', async () => {
  const r = await req(admin, 'POST', '/api/agenda', { cliente_id: cliente.id, profissional_id: adminId(), inicio: em(SEG, '10:30'), duracao_min: 30 });
  assert.equal(r.statusCode, 409);
  assert.match(r.json().erro, /profissional já tem atendimento/);
});

test('respeita salas: sem sala livre recusa, com segunda sala aceita', async () => {
  let r = await req(admin, 'POST', '/api/agenda', { cliente_id: cliente.id, profissional_id: bio.id, inicio: em(SEG, '10:00'), duracao_min: 30 });
  assert.equal(r.statusCode, 409);
  assert.match(r.json().erro, /sala livre/);
  await req(admin, 'POST', '/api/agenda/salas', { nome: 'Sala 2' });
  r = await req(admin, 'POST', '/api/agenda', { cliente_id: cliente.id, profissional_id: bio.id, inicio: em(SEG, '10:00'), duracao_min: 30 });
  assert.equal(r.statusCode, 201, r.body);
  assert.equal(r.json().sala_nome, 'Sala 2');
});

test('fora do horário é recusado; administradora pode forçar encaixe', async () => {
  for (const inicio of [em(DOM, '10:00'), em(SAB, '12:30'), em(SEG, '08:30'), em(SEG, '18:30')]) {
    const r = await req(admin, 'POST', '/api/agenda', { cliente_id: cliente.id, profissional_id: adminId(), inicio, duracao_min: 60 });
    assert.equal(r.statusCode, 400, `deveria recusar ${inicio}`);
  }
  let r = await req(admin, 'POST', '/api/agenda', { cliente_id: cliente.id, profissional_id: adminId(), inicio: em(SAB, '12:00'), duracao_min: 60 });
  assert.equal(r.statusCode, 201, 'sábado 12h–13h cabe');
  r = await req(admin, 'POST', '/api/agenda', { cliente_id: cliente.id, profissional_id: adminId(), inicio: em(SEG, '19:00'), duracao_min: 30, encaixe: true });
  assert.equal(r.statusCode, 201, 'encaixe forçado');
  r = await req(vend, 'POST', '/api/agenda', { cliente_id: cliente.id, profissional_id: adminId(), inicio: em(SEG, '19:00'), duracao_min: 30, encaixe: true });
  assert.equal(r.statusCode, 400, 'vendedora não força encaixe');
});

test('disponibilidade tira horários ocupados', async () => {
  const r = (await req(vend, 'GET', `/api/agenda/disponibilidade?data=${SEG}&duracao_min=60&profissional_id=${adminId()}`)).json();
  const h = r.profissionais[0].horarios;
  assert.ok(h.includes('09:00'));
  assert.ok(!h.includes('09:30') && !h.includes('10:00') && !h.includes('10:30'), '10:00–10:45 ocupado');
  assert.ok(h.includes('11:00'));
  assert.equal(h.at(-1), '18:00', 'último início para 60 min');
  const sab = (await req(vend, 'GET', `/api/agenda/disponibilidade?data=${DOM}&duracao_min=30`)).json();
  assert.equal(sab.profissionais.length, 0, 'domingo fechado');
});

test('feriado bloqueia agenda e avisa quem já estava marcado', async () => {
  await req(admin, 'POST', '/api/agenda', { cliente_id: cliente.id, profissional_id: bio.id, inicio: em(TER, '14:00'), duracao_min: 30 });
  const b = await req(admin, 'POST', '/api/agenda/bloqueios', { inicio: em(TER, '00:00'), fim: em(TER, '23:59'), motivo: 'Feriado' });
  assert.equal(b.statusCode, 201);
  assert.equal(b.json().agendamentos_afetados.length, 1);
  const r = await req(admin, 'POST', '/api/agenda', { cliente_id: cliente.id, profissional_id: adminId(), inicio: em(TER, '09:00'), duracao_min: 30 });
  assert.equal(r.statusCode, 409);
  assert.match(r.json().erro, /Feriado/);
  assert.equal((await req(admin, 'GET', `/api/agenda/disponibilidade?data=${TER}`)).json().profissionais.length, 0);
});

test('cancelar libera o horário; reativar com conflito é recusado', async () => {
  let r = await req(vend, 'PATCH', `/api/agenda/${ag1.id}/status`, { status: 'CANCELADO', motivo_cancelamento: 'Cliente pediu' });
  assert.equal(r.json().status, 'CANCELADO');
  r = await req(vend, 'POST', '/api/agenda', { cliente_id: cliente.id, profissional_id: adminId(), inicio: em(SEG, '10:00'), duracao_min: 30 });
  assert.equal(r.statusCode, 201, r.body);
  r = await req(admin, 'PATCH', `/api/agenda/${ag1.id}/status`, { status: 'AGENDADO' });
  assert.equal(r.statusCode, 409);
});

test('remarcar volta o status para agendado', async () => {
  const lista = (await req(admin, 'GET', `/api/agenda?de=${SEG}`)).json().agendamentos.filter((a) => a.status !== 'CANCELADO');
  const a = lista.find((x) => x.profissional_id === adminId() && x.inicio.includes('T13:00'));
  await req(admin, 'PATCH', `/api/agenda/${a.id}/status`, { status: 'CONFIRMADO' });
  const r = await req(admin, 'PUT', `/api/agenda/${a.id}`, { cliente_id: cliente.id, profissional_id: adminId(), inicio: em(SEG, '15:00'), duracao_min: 30 });
  assert.equal(r.statusCode, 200, r.body);
  assert.equal(r.json().status, 'AGENDADO');
});

test('agenda do dia e histórico da cliente; salão parceiro não acessa', async () => {
  const dia = (await req(admin, 'GET', `/api/agenda?de=${SEG}`)).json();
  assert.ok(dia.agendamentos.length >= 4);
  assert.ok(dia.agendamentos.every((a) => a.inicio.startsWith(SEG) || a.inicio.startsWith(somaDias(SEG, 0))));
  const hist = (await req(admin, 'GET', `/api/clientes/${cliente.id}/agendamentos`)).json();
  assert.ok(hist.length >= 5);
  assert.equal((await req(salao, 'GET', `/api/agenda?de=${SEG}`)).statusCode, 403);
});
