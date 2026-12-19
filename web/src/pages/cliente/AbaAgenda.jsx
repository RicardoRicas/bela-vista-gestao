import { useEffect, useState } from 'react';
import { api } from '../../lib/api.js';
import { useSessao } from '../../App.jsx';
import { Vazio } from '../../components/ui.jsx';
import FormAgendamento from '../../components/agenda/FormAgendamento.jsx';
import DetalheAgendamento from '../../components/agenda/DetalheAgendamento.jsx';
import { STATUS, diaCurto, diaISO, hora } from '../../lib/tempo.js';

export default function AbaAgenda({ cliente }) {
  const { pode } = useSessao();
  const [lista, setLista] = useState(null);
  const [config, setConfig] = useState(null);
  const [novo, setNovo] = useState(false);
  const [aberto, setAberto] = useState(null);
  const carregar = () => api(`/clientes/${cliente.id}/agendamentos`).then(setLista);
  useEffect(() => { carregar(); api('/agenda/config').then(setConfig); }, [cliente.id]);
  if (!lista || !config) return <p className="carregando">Carregando…</p>;

  const agora = Date.now();
  const proximos = lista.filter((a) => new Date(a.inicio) >= agora && !['CANCELADO', 'FALTOU'].includes(a.status)).reverse();
  const passados = lista.filter((a) => !proximos.includes(a));
  const faltas = lista.filter((a) => a.status === 'FALTOU').length;
  const fechar = () => { setNovo(false); setAberto(null); carregar(); };

  const Item = ({ a }) => (
    <li className={`lista-item${['CANCELADO', 'FALTOU'].includes(a.status) ? ' inativo' : ''}`} onClick={() => setAberto(a)} style={{ cursor: 'pointer' }}>
      <div className="lista-info">
        <strong>{diaCurto(diaISO(a.inicio))} · {hora(a.inicio)}</strong>
        <span>{a.procedimento_nome || a.titulo || 'Atendimento'} · {a.profissional_nome}</span>
      </div>
      <span className="selo" style={{ color: STATUS[a.status].cor }}>{STATUS[a.status].rotulo}</span>
    </li>
  );

  return (
    <section className="painel">
      <div className="painel-topo">
        <h3>Agendamentos</h3>
        {pode('agenda.editar') && <button className="btn btn-principal" onClick={() => setNovo(true)}>Agendar</button>}
      </div>
      {faltas > 0 && <p className="sub">Faltas registradas: {faltas}</p>}
      {!lista.length && <Vazio>Nenhum agendamento ainda.</Vazio>}
      {proximos.length > 0 && <><h4>Próximos</h4><ul className="lista">{proximos.map((a) => <Item key={a.id} a={a} />)}</ul></>}
      {passados.length > 0 && <><h4>Histórico</h4><ul className="lista">{passados.map((a) => <Item key={a.id} a={a} />)}</ul></>}
      {novo && <FormAgendamento config={config} inicial={{ cliente_id: cliente.id, cliente_nome: cliente.nome }} aoFechar={() => setNovo(false)} aoSalvar={fechar} />}
      {aberto && !aberto.remarcar && <DetalheAgendamento ag={aberto} aoFechar={() => setAberto(null)} aoMudar={(a) => { setAberto(a); carregar(); }} aoRemarcar={() => setAberto({ ...aberto, remarcar: true })} />}
      {aberto?.remarcar && <FormAgendamento config={config} inicial={aberto} aoFechar={() => setAberto(null)} aoSalvar={fechar} />}
    </section>
  );
}
