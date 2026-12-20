// Testes do financeiro (fase 4). Use um banco de TESTE.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import { criarApp } from '../src/app.js';
import { pool } from '../src/lib/db.js';
import { migrate } from '../db/migrate.js';

let app, admin, vend, bio, salaoId, vendId, indicada, direta, modelos;
const req = (s, method, url, payload) => app.inject({ method, url, payload, headers: { cookie: s.cookie } });
async function login(email) {
  const r = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { email, senha: 'senha12345' } });
  return { cookie: `bv_sessao=${r.cookies.find((c) => c.name === 'bv_sessao').value}` };
}
const hoje = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' }).format(new Date());

before(async () => {
  await migrate();
  await pool.query(`TRUNCATE comissoes_pagas, pagamentos, vendas, sessoes, pacotes_cliente, agendamentos, bloqueios,
    auditoria, termos_assinados, fotos, anamneses, clientes, usuarios, parceiros CASCADE`);
  const h = await bcrypt.hash('senha12345', 4);
  salaoId = (await pool.query("INSERT INTO parceiros (nome, comissao_pct) VALUES ('Studio Glamour', 10) RETURNING id")).rows[0].id;
  await pool.query(`INSERT INTO usuarios (nome,email,senha_hash,perfil,atende) VALUES
    ('Jacqueline','adm@t.com',$1,'ADMIN',true), ('Bio','bio@t.com',$1,'PROFISSIONAL',true)`, [h]);
  vendId = (await pool.query("INSERT INTO usuarios (nome,email,senha_hash,perfil) VALUES ('Camila','vend@t.com',$1,'VENDEDORA') RETURNING id", [h])).rows[0].id;
  app = await criarApp({ logger: false });
  admin = await login('adm@t.com'); vend = await login('vend@t.com'); bio = await login('bio@t.com');
  indicada = (await req(admin, 'POST', '/api/clientes', { nome: 'Indicada do Salão', origem: 'PARCEIRO', parceiro_id: salaoId })).json();
  direta = (await req(admin, 'POST', '/api/clientes', { nome: 'Cliente Direta', origem: 'INSTAGRAM' })).json();
  modelos = Object.fromEntries((await req(admin, 'GET', '/api/pacotes/modelos')).json().map((m) => [m.nome, m.id]));
});
after(async () => { await app.close(); await pool.end(); });

let vendaPacote;
test('vendedora vende pacote com entrada no Pix: venda, comissão 15% e saldo', async () => {
  const r = await req(vend, 'POST', `/api/clientes/${indicada.id}/pacotes`, {
    modelo_id: modelos['Microagulhamento'], preco_total: 1000, pagamento: { forma: 'PIX', valor: 400 } });
  assert.equal(r.statusCode, 201, r.body);
  const vendas = (await req(vend, 'GET', `/api/clientes/${indicada.id}/vendas`)).json();
  assert.equal(vendas.length, 1);
  vendaPacote = vendas[0];
  assert.equal(vendaPacote.valor_total, 1000);
  assert.equal(vendaPacote.recebido, 400);
  assert.equal(vendaPacote.saldo, 600);
  assert.equal(vendaPacote.vendedora_pct, 15);
  assert.equal(vendaPacote.comissao_vendedora, 150);
  assert.equal(vendaPacote.parceiro_nome, 'Studio Glamour', 'cliente indicada: salão ganha');
  assert.equal(vendaPacote.comissao_parceiro, 100);
});

test('vendedora não consegue mudar a própria comissão; administradora ajusta à mão', async () => {
  const r = await req(vend, 'POST', `/api/clientes/${direta.id}/vendas`, { descricao: 'Limpeza de pele', valor_bruto: 200, vendedora_pct: 50 });
  assert.equal(r.json().vendedora_pct, 15, 'ignorou o 50%');
  assert.equal(r.json().parceiro_id, null, 'cliente direta: sem salão');
  assert.equal((await req(vend, 'PATCH', `/api/vendas/${r.json().id}`, { vendedora_id: vendId, vendedora_pct: 50, parceiro_pct: 0, desconto: 0 })).statusCode, 403);
  const a = await req(admin, 'PATCH', `/api/vendas/${r.json().id}`, { vendedora_id: vendId, vendedora_pct: 20, parceiro_pct: 0, desconto: 20 });
  assert.equal(a.statusCode, 200, a.body);
  assert.equal(a.json().valor_total, 180);
  assert.equal(a.json().comissao_vendedora, 36, '20% de 180');
});

test('cartão parcelado; não aceita receber mais que o saldo; débito/pix sempre 1x', async () => {
  let r = await req(vend, 'POST', `/api/vendas/${vendaPacote.id}/pagamentos`, { forma: 'CREDITO', valor: 700, parcelas: 6 });
  assert.equal(r.statusCode, 400);
  assert.match(r.json().erro, /saldo em aberto/);
  r = await req(vend, 'POST', `/api/vendas/${vendaPacote.id}/pagamentos`, { forma: 'CREDITO', valor: 600, parcelas: 6 });
  assert.equal(r.statusCode, 201, r.body);
  assert.equal(r.json().saldo, 0);
  assert.equal(r.json().pagamentos.find((p) => p.forma === 'CREDITO').parcelas, 6);
  const v2 = (await req(admin, 'POST', `/api/clientes/${direta.id}/vendas`, { descricao: 'Peeling', valor_bruto: 150, pagamento: { forma: 'DEBITO', valor: 150, parcelas: 5 } })).json();
  assert.equal(v2.pagamentos[0].parcelas, 1);
});

test('salão ganha sobre tudo que a indicada comprar, inclusive avulso', async () => {
  const r = await req(admin, 'POST', `/api/clientes/${indicada.id}/vendas`, { descricao: 'Botox avulso', valor_bruto: 1200, pagamento: { forma: 'DINHEIRO', valor: 1200 } });
  assert.equal(r.json().comissao_parceiro, 120);
  assert.equal(r.json().vendedora_id, null, 'venda feita pela administradora: sem vendedora');
});

test('resumo do dia: vendido, recebido por forma e a receber', async () => {
  await req(vend, 'POST', `/api/clientes/${direta.id}/vendas`, { descricao: 'Avaliação', valor_bruto: 100 }); // fica em aberto
  const r = (await req(admin, 'GET', `/api/financeiro/resumo?de=${hoje}&ate=${hoje}`)).json();
  assert.equal(r.vendido, 1000 + 180 + 150 + 1200 + 100);
  assert.equal(r.recebido, 400 + 600 + 150 + 1200);
  const f = Object.fromEntries(r.por_forma.map((x) => [x.forma, Number(x.total)]));
  assert.deepEqual(f, { PIX: 400, CREDITO: 600, DEBITO: 150, DINHEIRO: 1200 });
  assert.equal(r.a_receber, 180 + 100);
  assert.equal((await req(vend, 'GET', `/api/financeiro/resumo?de=${hoje}`)).statusCode, 403, 'vendedora não vê o caixa');
});

test('comissões do período; vendedora vê só as dela; pagar comissão abate o saldo', async () => {
  let c = (await req(admin, 'GET', `/api/financeiro/comissoes?de=${hoje}&ate=${hoje}`)).json();
  const cam = c.vendedoras.find((v) => v.nome === 'Camila');
  assert.equal(cam.base, 1000 + 180 + 100);
  assert.equal(cam.comissao, 150 + 36 + 15);
  const sal = c.parceiros.find((p) => p.nome === 'Studio Glamour');
  assert.equal(sal.comissao, 100 + 120);

  const p = await req(admin, 'POST', '/api/financeiro/comissoes/pagar', { usuario_id: vendId, referencia_de: hoje, referencia_ate: hoje, valor: 100 });
  assert.equal(p.statusCode, 201, p.body);
  const minha = (await req(vend, 'GET', `/api/financeiro/comissoes?de=${hoje}&ate=${hoje}`)).json();
  assert.equal(minha.vendedoras.length, 1);
  assert.equal(minha.vendedoras[0].saldo, 201 - 100);
  assert.equal(minha.parceiros.length, 0, 'vendedora não vê comissão do salão');
  assert.ok(minha.vendas.every((v) => v.comissao_parceiro === undefined));
  assert.equal((await req(bio, 'GET', `/api/financeiro/comissoes?de=${hoje}`)).statusCode, 403);
});

test('cancelar venda exige estornar antes; estorno fica registrado', async () => {
  const v = (await req(admin, 'POST', `/api/clientes/${direta.id}/vendas`, { descricao: 'Teste', valor_bruto: 50, pagamento: { forma: 'PIX', valor: 50 } })).json();
  let r = await req(admin, 'PATCH', `/api/vendas/${v.id}/cancelar`, { motivo: 'erro' });
  assert.equal(r.statusCode, 409);
  assert.equal((await req(vend, 'DELETE', `/api/pagamentos/${v.pagamentos[0].id}?motivo=x`)).statusCode, 403);
  r = await req(admin, 'DELETE', `/api/pagamentos/${v.pagamentos[0].id}?motivo=${encodeURIComponent('lançado em dobro')}`);
  assert.equal(r.json().saldo, 50);
  r = await req(admin, 'PATCH', `/api/vendas/${v.id}/cancelar`, { motivo: 'erro de lançamento' });
  assert.equal(r.json().status, 'CANCELADA');
  const log = (await req(admin, 'GET', `/api/auditoria?cliente_id=${direta.id}`)).json();
  assert.ok(log.find((l) => l.acao === 'pagamento.estornado' && l.detalhes.motivo === 'lançado em dobro'));
});

test('cancelar pacote sem pagamento cancela a venda junto', async () => {
  const pac = (await req(admin, 'POST', `/api/clientes/${direta.id}/pacotes`, { modelo_id: modelos['Vasinhos'], preco_total: 800 })).json();
  await req(admin, 'PATCH', `/api/pacotes/${pac.id}/cancelar`, { motivo: 'Desistiu' });
  const v = (await req(admin, 'GET', `/api/clientes/${direta.id}/vendas`)).json().find((x) => x.pacote_id === pac.id);
  assert.equal(v.status, 'CANCELADA');
});

test('cobrar atendimento da agenda uma vez só', async () => {
  const cfg = (await req(admin, 'GET', '/api/agenda/config')).json();
  let d = new Date(Date.now() + 8 * 864e5); while ([0, 6].includes(d.getUTCDay())) d = new Date(d.getTime() + 864e5);
  const ag = (await req(admin, 'POST', '/api/agenda', { cliente_id: direta.id, profissional_id: cfg.profissionais[0].id, inicio: `${d.toISOString().slice(0, 10)}T10:00:00-03:00`, duracao_min: 30 })).json();
  const corpo = { descricao: 'Avaliação', agendamento_id: ag.id, valor_bruto: 100 };
  assert.equal((await req(vend, 'POST', `/api/clientes/${direta.id}/vendas`, corpo)).statusCode, 201);
  assert.equal((await req(vend, 'POST', `/api/clientes/${direta.id}/vendas`, corpo)).statusCode, 409);
  assert.ok((await req(admin, 'GET', `/api/agenda/${ag.id}`)).json().venda_id);
});
