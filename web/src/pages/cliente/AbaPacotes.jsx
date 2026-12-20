import { useEffect, useState } from 'react';
import { api } from '../../lib/api.js';
import { useSessao } from '../../App.jsx';
import { Aviso, Campo, Modal, Vazio } from '../../components/ui.jsx';
import FormAgendamento from '../../components/agenda/FormAgendamento.jsx';
import { data, dataHora } from '../../lib/formato.js';
import { SITUACAO, intervaloTexto, reais } from '../../lib/pacotes.js';
import { diaISO, hojeISO, hora, paraInstante } from '../../lib/tempo.js';
import CamposPagamento, { pagamentoVazio, paraApi } from '../../components/financeiro/CamposPagamento.jsx';
import { cent } from '../../lib/financeiro.js';

export default function AbaPacotes({ cliente }) {
  const { pode } = useSessao();
  const [dados, setDados] = useState(null);
  const [config, setConfig] = useState(null);
  const [vendendo, setVendendo] = useState(false);
  const [registrando, setRegistrando] = useState(null);
  const [editando, setEditando] = useState(null);
  const [agendando, setAgendando] = useState(null);
  const [cancelando, setCancelando] = useState(null);
  const [erro, setErro] = useState('');

  const carregar = () => api(`/clientes/${cliente.id}/pacotes`).then(setDados).catch((e) => setErro(e.message));
  useEffect(() => { carregar(); api('/agenda/config').then(setConfig); }, [cliente.id]);
  if (!dados || !config) return <p className="carregando">{erro || 'Carregando…'}</p>;

  const fechar = () => { setVendendo(false); setRegistrando(null); setEditando(null); setAgendando(null); setCancelando(null); carregar(); };

  return (
    <>
      <section className="painel">
        <div className="painel-topo">
          <h3>Pacotes</h3>
          {pode('pacotes.vender') && <button className="btn btn-principal" onClick={() => setVendendo(true)}>+ Vender pacote</button>}
        </div>
        <Aviso>{erro}</Aviso>
        {!dados.pacotes.length && <Vazio>Nenhum pacote vendido para esta cliente.</Vazio>}
        <div className="pacotes">
          {dados.pacotes.map((p) => {
            const st = SITUACAO[p.situacao];
            const pct = Math.round((p.sessoes_usadas / p.sessoes_total) * 100);
            const atrasado = p.situacao === 'ATIVO' && !p.proximo_agendamento && p.proxima_prevista && p.proxima_prevista < hojeISO();
            return (
              <article key={p.id} className={`pacote${p.situacao === 'ATIVO' ? '' : ' inativo'}`}>
                <header>
                  <div><strong>{p.nome}</strong><small>{p.procedimento_nome} · {intervaloTexto(p.intervalo_dias)}</small></div>
                  <span className={`selo ${st.classe}`}>{st.rotulo}</span>
                </header>
                <div className="progresso" aria-label={`${p.sessoes_usadas} de ${p.sessoes_total} sessões`}>
                  <div style={{ width: `${pct}%` }} />
                </div>
                <p className="pacote-conta"><strong>{p.sessoes_usadas}</strong> de {p.sessoes_total} sessões
                  {p.sessoes_agendadas > 0 && ` · ${p.sessoes_agendadas} agendada(s)`}</p>
                <dl className="pacote-info">
                  <div><dt>Compra</dt><dd>{data(p.data_compra)}{p.preco_total ? ` · ${reais(p.preco_total)}` : ''}</dd></div>
                  {p.validade && <div><dt>Validade</dt><dd>{data(p.validade)}</dd></div>}
                  {p.proximo_agendamento && <div><dt>Próximo horário</dt><dd>{data(diaISO(p.proximo_agendamento))} às {hora(p.proximo_agendamento)}</dd></div>}
                  {!p.proximo_agendamento && p.proxima_prevista && p.situacao === 'ATIVO' && (
                    <div><dt>Próxima sessão prevista</dt><dd className={atrasado ? 'texto-alerta' : ''}>{data(p.proxima_prevista)}{atrasado ? ' (atrasada)' : ''}</dd></div>
                  )}
                  {p.vendedora_nome && <div><dt>Vendido por</dt><dd>{p.vendedora_nome}</dd></div>}
                  {p.motivo_cancelamento && <div><dt>Motivo do cancelamento</dt><dd>{p.motivo_cancelamento}</dd></div>}
                </dl>
                {p.situacao === 'ATIVO' && (
                  <div className="pacote-acoes">
                    {pode('agenda.editar') && p.sessoes_usadas + p.sessoes_agendadas < p.sessoes_total && (
                      <button className="btn" onClick={() => setAgendando(p)}>Agendar sessão</button>
                    )}
                    {pode('sessoes.registrar') && <button className="btn" onClick={() => setRegistrando({ pacote_id: p.id, procedimento_id: p.procedimento_id })}>Registrar sessão feita</button>}
                    {pode('pacotes.cancelar') && <button className="btn-link texto-erro" onClick={() => setCancelando(p)}>Cancelar pacote</button>}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      </section>

      <section className="painel">
        <div className="painel-topo">
          <h3>Sessões realizadas</h3>
          {pode('sessoes.registrar') && <button className="btn" onClick={() => setRegistrando({})}>+ Sessão avulsa</button>}
        </div>
        {!dados.sessoes.length && <Vazio>Nenhuma sessão registrada. Ao marcar um agendamento como "Atendido", a sessão aparece aqui.</Vazio>}
        <ul className="lista">
          {dados.sessoes.map((s) => (
            <li key={s.id} className="lista-item" onClick={() => pode('sessoes.registrar') && setEditando(s)} style={{ cursor: pode('sessoes.registrar') ? 'pointer' : 'default' }}>
              <div className="lista-info">
                <strong>{data(diaISO(s.realizada_em))} · {s.procedimento_nome || 'Procedimento'}</strong>
                <span>{s.pacote_nome ? `Pacote ${s.pacote_nome}` : 'Avulsa'} · {s.profissional_nome || '—'}
                  {s.produto && ` · ${s.produto}`}{s.lote && ` · lote ${s.lote}`}{s.quantidade && ` · ${s.quantidade}`}</span>
              </div>
              {pode('saude.ver') && !s.produto && !s.observacoes && <span className="selo">completar</span>}
            </li>
          ))}
        </ul>
      </section>

      {vendendo && <VenderPacote cliente={cliente} aoFechar={() => setVendendo(false)} aoSalvar={fechar} />}
      {registrando && <FormSessao clienteId={cliente.id} config={config} inicial={registrando} aoFechar={() => setRegistrando(null)} aoSalvar={fechar} />}
      {editando && <FormSessao clienteId={cliente.id} config={config} inicial={editando} aoFechar={() => setEditando(null)} aoSalvar={fechar} />}
      {agendando && (
        <FormAgendamento config={config}
          inicial={{ cliente_id: cliente.id, cliente_nome: cliente.nome, pacote_id: agendando.id, procedimento_id: agendando.procedimento_id,
            dia: agendando.proxima_prevista && agendando.proxima_prevista > hojeISO() ? agendando.proxima_prevista : hojeISO() }}
          aoFechar={() => setAgendando(null)} aoSalvar={fechar} />
      )}
      {cancelando && <CancelarPacote pacote={cancelando} aoFechar={() => setCancelando(null)} aoSalvar={fechar} />}
    </>
  );
}

function VenderPacote({ cliente, aoFechar, aoSalvar }) {
  const { pode } = useSessao();
  const [modelos, setModelos] = useState([]);
  const [vendedoras, setVendedoras] = useState([]);
  const [f, setF] = useState({ modelo_id: '', data_compra: hojeISO(), sessoes_total: '', preco_total: '', desconto: '', vendedora_id: '', vendedora_pct: '', observacoes: '' });
  const [erro, setErro] = useState('');
  const [pagarAgora, setPagarAgora] = useState(true);
  const [pag, setPag] = useState(pagamentoVazio());
  const total = cent(Number(f.preco_total || 0) - Number(f.desconto || 0));
  useEffect(() => { setPag((p) => ({ ...p, valor: total > 0 ? total : '' })); }, [total]);
  useEffect(() => {
    api('/pacotes/modelos').then((l) => setModelos(l.filter((m) => m.ativo)));
    if (pode('usuarios.gerenciar')) api('/usuarios').then((l) => setVendedoras(l.filter((u) => u.perfil === 'VENDEDORA' && u.ativo)));
  }, []);
  const m = modelos.find((x) => x.id === f.modelo_id);
  const escolher = (id) => {
    const x = modelos.find((y) => y.id === id);
    setF((v) => ({ ...v, modelo_id: id, sessoes_total: x?.sessoes ?? '', preco_total: x?.preco ?? '' }));
  };
  const salvar = async (e) => {
    e.preventDefault();
    try {
      const corpo = { ...f, vendedora_id: f.vendedora_id || null, desconto: Number(f.desconto || 0), pagamento: pagarAgora && total > 0 ? paraApi(pag) : null };
      if (f.vendedora_pct === '') delete corpo.vendedora_pct; else corpo.vendedora_pct = Number(f.vendedora_pct);
      await api(`/clientes/${cliente.id}/pacotes`, { method: 'POST', body: corpo });
      aoSalvar();
    } catch (err) { setErro(err.message); }
  };
  return (
    <Modal titulo={`Vender pacote para ${cliente.nome.split(' ')[0]}`} aoFechar={aoFechar}>
      <form onSubmit={salvar} className="grade">
        <Campo rotulo="Pacote *" largo>
          <select value={f.modelo_id} onChange={(e) => escolher(e.target.value)} required>
            <option value="">Escolha…</option>
            {modelos.map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}
          </select>
        </Campo>
        {m && <p className="sub campo-largo">{m.procedimento_nome} · {m.sessoes} sessões · {intervaloTexto(m.intervalo_dias)}{m.validade_dias ? ` · validade de ${m.validade_dias} dias` : ''}{m.descricao ? ` · ${m.descricao}` : ''}</p>}
        <Campo rotulo="Data da compra"><input type="date" value={f.data_compra} onChange={(e) => setF({ ...f, data_compra: e.target.value })} required /></Campo>
        <Campo rotulo="Nº de sessões"><input type="number" min="1" max="100" value={f.sessoes_total} onChange={(e) => setF({ ...f, sessoes_total: e.target.value })} /></Campo>
        <Campo rotulo="Valor (R$)"><input type="number" min="0" step="0.01" value={f.preco_total} onChange={(e) => setF({ ...f, preco_total: e.target.value })} /></Campo>
        <Campo rotulo="Desconto (R$)"><input type="number" min="0" step="0.01" value={f.desconto} onChange={(e) => setF({ ...f, desconto: e.target.value })} /></Campo>
        {vendedoras.length > 0 && (
          <Campo rotulo="Vendedora">
            <select value={f.vendedora_id} onChange={(e) => { const v = vendedoras.find((x) => x.id === e.target.value); setF({ ...f, vendedora_id: e.target.value, vendedora_pct: v ? v.comissao_pct : '' }); }}>
              <option value="">Nenhuma</option>
              {vendedoras.map((v) => <option key={v.id} value={v.id}>{v.nome}</option>)}
            </select>
          </Campo>
        )}
        {f.vendedora_id && <Campo rotulo="Comissão da vendedora (%)" dica="Ajuste manual, se precisar"><input type="number" min="0" max="100" step="0.5" value={f.vendedora_pct} onChange={(e) => setF({ ...f, vendedora_pct: e.target.value })} /></Campo>}
        {total > 0 && (
          <>
            <label className="check campo-largo"><input type="checkbox" checked={pagarAgora} onChange={(e) => setPagarAgora(e.target.checked)} /><span>Receber agora (total {reais(total)})</span></label>
            {pagarAgora && <CamposPagamento valor={pag} setValor={setPag} max={total} />}
          </>
        )}
        <Campo rotulo="Observações" largo><input value={f.observacoes} onChange={(e) => setF({ ...f, observacoes: e.target.value })} /></Campo>
        <Aviso>{erro}</Aviso>
        <div className="acoes-rodape campo-largo"><button type="button" className="btn" onClick={aoFechar}>Cancelar</button><button className="btn btn-principal">Confirmar venda</button></div>
      </form>
    </Modal>
  );
}

function FormSessao({ clienteId, config, inicial, aoFechar, aoSalvar }) {
  const { pode } = useSessao();
  const editando = !!inicial.id;
  const [f, setF] = useState({
    procedimento_id: inicial.procedimento_id || '', profissional_id: inicial.profissional_id || '',
    dia: inicial.realizada_em ? diaISO(inicial.realizada_em) : hojeISO(), hora: inicial.realizada_em ? hora(inicial.realizada_em) : '10:00',
    produto: inicial.produto || '', lote: inicial.lote || '', quantidade: inicial.quantidade || '', regiao: inicial.regiao || '', observacoes: inicial.observacoes || '',
  });
  const [erro, setErro] = useState('');
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const salvar = async (e) => {
    e.preventDefault();
    try {
      const clinico = { produto: f.produto, lote: f.lote, quantidade: f.quantidade, regiao: f.regiao, observacoes: f.observacoes };
      if (editando) await api(`/sessoes/${inicial.id}`, { method: 'PUT', body: clinico });
      else await api(`/clientes/${clienteId}/sessoes`, { method: 'POST', body: {
        ...clinico, pacote_id: inicial.pacote_id || null, procedimento_id: f.procedimento_id || null,
        profissional_id: f.profissional_id || null, realizada_em: paraInstante(f.dia, f.hora) } });
      aoSalvar();
    } catch (err) { setErro(err.message); }
  };
  const excluir = async () => {
    if (!confirm('Excluir esta sessão? Ela volta a contar como disponível no pacote.')) return;
    try { await api(`/sessoes/${inicial.id}`, { method: 'DELETE' }); aoSalvar(); } catch (err) { setErro(err.message); }
  };
  return (
    <Modal titulo={editando ? `Sessão de ${data(diaISO(inicial.realizada_em))}` : inicial.pacote_id ? 'Registrar sessão do pacote' : 'Registrar sessão avulsa'} aoFechar={aoFechar}>
      <form onSubmit={salvar} className="grade">
        {editando ? (
          <p className="sub campo-largo">{inicial.procedimento_nome} · {inicial.pacote_nome ? `pacote ${inicial.pacote_nome}` : 'avulsa'} · {inicial.profissional_nome} · registrada em {dataHora(inicial.criado_em)}</p>
        ) : (
          <>
            {!inicial.pacote_id && (
              <Campo rotulo="Procedimento *" largo>
                <select value={f.procedimento_id} onChange={set('procedimento_id')} required>
                  <option value="">Escolha…</option>
                  {config.procedimentos.filter((p) => p.ativo).map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
                </select>
              </Campo>
            )}
            <Campo rotulo="Dia"><input type="date" value={f.dia} onChange={set('dia')} max={hojeISO()} required /></Campo>
            <Campo rotulo="Hora"><input type="time" value={f.hora} onChange={set('hora')} required /></Campo>
            <Campo rotulo="Profissional" largo>
              <select value={f.profissional_id} onChange={set('profissional_id')}>
                <option value="">Eu mesma</option>
                {config.profissionais.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
              </select>
            </Campo>
          </>
        )}
        <Campo rotulo="Produto / marca"><input value={f.produto} onChange={set('produto')} placeholder="Ex.: Botox, Dysport, Sculptra" /></Campo>
        <Campo rotulo="Lote"><input value={f.lote} onChange={set('lote')} /></Campo>
        <Campo rotulo="Quantidade"><input value={f.quantidade} onChange={set('quantidade')} placeholder="Ex.: 50 U, 1 ml" /></Campo>
        <Campo rotulo="Região"><input value={f.regiao} onChange={set('regiao')} placeholder="Ex.: Testa e glabela" /></Campo>
        <Campo rotulo="Observações / evolução" largo><textarea rows={3} value={f.observacoes} onChange={set('observacoes')} /></Campo>
        <Aviso>{erro}</Aviso>
        <div className="acoes-rodape campo-largo">
          {editando && pode('sessoes.excluir') && !inicial.agendamento_id && <button type="button" className="btn btn-perigo" onClick={excluir}>Excluir</button>}
          <button type="button" className="btn" onClick={aoFechar}>Cancelar</button>
          <button className="btn btn-principal">Salvar</button>
        </div>
      </form>
    </Modal>
  );
}

function CancelarPacote({ pacote, aoFechar, aoSalvar }) {
  const [motivo, setMotivo] = useState('');
  const [erro, setErro] = useState('');
  const salvar = async (e) => {
    e.preventDefault();
    try { await api(`/pacotes/${pacote.id}/cancelar`, { method: 'PATCH', body: { motivo } }); aoSalvar(); } catch (err) { setErro(err.message); }
  };
  return (
    <Modal titulo={`Cancelar ${pacote.nome}`} aoFechar={aoFechar}>
      <form onSubmit={salvar}>
        <p>As sessões já feitas continuam no histórico. Agendamentos futuros ficam na agenda, mas deixam de descontar do pacote.</p>
        <Campo rotulo="Motivo *"><input value={motivo} onChange={(e) => setMotivo(e.target.value)} required autoFocus /></Campo>
        <Aviso>{erro}</Aviso>
        <div className="acoes-rodape"><button type="button" className="btn" onClick={aoFechar}>Voltar</button><button className="btn btn-perigo">Cancelar pacote</button></div>
      </form>
    </Modal>
  );
}
