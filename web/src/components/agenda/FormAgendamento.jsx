import { useEffect, useState } from 'react';
import { api } from '../../lib/api.js';
import { useSessao } from '../../App.jsx';
import { Aviso, Campo, Modal } from '../ui.jsx';
import { telefone } from '../../lib/formato.js';
import { diaISO, hojeISO, hora, paraInstante } from '../../lib/tempo.js';

// Novo agendamento ou remarcação. `inicial` pode trazer cliente, profissional, dia e hora.
export default function FormAgendamento({ config, inicial = {}, aoFechar, aoSalvar }) {
  const { pode } = useSessao();
  const editando = !!inicial.id;
  const [cliente, setCliente] = useState(inicial.cliente_id ? { id: inicial.cliente_id, nome: inicial.cliente_nome } : null);
  const [f, setF] = useState(() => {
    const proc = config.procedimentos.find((p) => p.id === inicial.procedimento_id);
    const dur = inicial.inicio && inicial.fim ? Math.round((new Date(inicial.fim) - new Date(inicial.inicio)) / 60000) : proc?.duracao_min || 60;
    return {
      procedimento_id: inicial.procedimento_id || '',
      pacote_id: inicial.pacote_id || '',
      profissional_id: inicial.profissional_id || config.profissionais[0]?.id || '',
      sala_id: inicial.sala_id || '',
      dia: inicial.inicio ? diaISO(inicial.inicio) : inicial.dia || hojeISO(),
      hora: inicial.inicio ? hora(inicial.inicio) : inicial.hora || '',
      duracao_min: dur,
      observacoes: inicial.observacoes || '',
      encaixe: false,
    };
  });
  const [livres, setLivres] = useState(null);
  const [pacotes, setPacotes] = useState([]);
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));

  // Pacotes ativos da cliente escolhida
  useEffect(() => {
    if (!cliente || !pode('pacotes.ver')) return setPacotes([]);
    api(`/clientes/${cliente.id}/pacotes`).then((r) => {
      const ativos = r.pacotes.filter((p) => p.situacao === 'ATIVO' && (p.sessoes_usadas + p.sessoes_agendadas < p.sessoes_total || p.id === inicial.pacote_id));
      setPacotes(ativos);
    }).catch(() => setPacotes([]));
  }, [cliente?.id]);

  const escolherPacote = (id) => {
    const p = pacotes.find((x) => x.id === id);
    if (!p) return set('pacote_id', '');
    const proc = config.procedimentos.find((x) => x.id === p.procedimento_id);
    setF((x) => ({ ...x, pacote_id: id, procedimento_id: p.procedimento_id, duracao_min: proc?.duracao_min || x.duracao_min }));
  };

  useEffect(() => {
    if (!f.profissional_id || !f.dia) return;
    setLivres(null);
    api(`/agenda/disponibilidade?data=${f.dia}&duracao_min=${f.duracao_min}&profissional_id=${f.profissional_id}`)
      .then((r) => setLivres(r.profissionais[0]?.horarios || []))
      .catch(() => setLivres([]));
  }, [f.profissional_id, f.dia, f.duracao_min]);

  const escolherProc = (id) => {
    const p = config.procedimentos.find((x) => x.id === id);
    setF((x) => ({ ...x, procedimento_id: id, duracao_min: p ? p.duracao_min : x.duracao_min }));
  };

  const salvar = async (e) => {
    e.preventDefault();
    if (!cliente) return setErro('Escolha a cliente');
    if (!f.hora) return setErro('Escolha o horário');
    setErro(''); setSalvando(true);
    try {
      const corpo = {
        cliente_id: cliente.id, profissional_id: f.profissional_id, sala_id: f.sala_id || null,
        procedimento_id: f.procedimento_id || null, pacote_id: f.pacote_id || null, inicio: paraInstante(f.dia, f.hora),
        duracao_min: Number(f.duracao_min), observacoes: f.observacoes, encaixe: f.encaixe,
      };
      const r = await api(editando ? `/agenda/${inicial.id}` : '/agenda', { method: editando ? 'PUT' : 'POST', body: corpo });
      aoSalvar(r);
    } catch (err) {
      setErro(err.message);
    } finally {
      setSalvando(false);
    }
  };

  const procsAtivos = config.procedimentos.filter((p) => p.ativo || p.id === f.procedimento_id);
  const salasAtivas = config.salas.filter((s) => s.ativo || s.id === f.sala_id);
  const horaLivre = livres?.includes(f.hora);

  return (
    <Modal titulo={editando ? 'Remarcar atendimento' : 'Novo agendamento'} aoFechar={aoFechar} largo>
      <form onSubmit={salvar} className="grade">
        <div className="campo-largo">
          {cliente ? (
            <div className="cliente-escolhida">
              <div className="avatar">{cliente.nome[0]?.toUpperCase()}</div>
              <strong>{cliente.nome}</strong>
              {!editando && !inicial.cliente_id && <button type="button" className="btn-link" onClick={() => setCliente(null)}>trocar</button>}
            </div>
          ) : <BuscaCliente aoEscolher={setCliente} />}
        </div>

        {pacotes.length > 0 && (
          <Campo rotulo="Usar pacote" largo dica={f.pacote_id ? 'A sessão será descontada do pacote quando marcar "Atendido"' : 'Sessão avulsa (fora de pacote)'}>
            <select value={f.pacote_id} onChange={(e) => escolherPacote(e.target.value)}>
              <option value="">Não, sessão avulsa</option>
              {pacotes.map((p) => (
                <option key={p.id} value={p.id}>{p.nome} — sessão {p.sessoes_usadas + p.sessoes_agendadas + (p.id === inicial.pacote_id ? 0 : 1)} de {p.sessoes_total}</option>
              ))}
            </select>
          </Campo>
        )}
        <Campo rotulo="Procedimento">
          <select value={f.procedimento_id} onChange={(e) => escolherProc(e.target.value)} disabled={!!f.pacote_id}>
            <option value="">Outro / não definido</option>
            {procsAtivos.map((p) => <option key={p.id} value={p.id}>{p.nome} ({p.duracao_min} min)</option>)}
          </select>
        </Campo>
        <Campo rotulo="Profissional">
          <select value={f.profissional_id} onChange={(e) => set('profissional_id', e.target.value)} required>
            {config.profissionais.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
          </select>
        </Campo>
        <Campo rotulo="Dia"><input type="date" value={f.dia} onChange={(e) => set('dia', e.target.value)} required /></Campo>
        <Campo rotulo="Duração (min)"><input type="number" min="5" max="600" step="5" value={f.duracao_min} onChange={(e) => set('duracao_min', e.target.value)} required /></Campo>

        <div className="campo campo-largo">
          <span className="campo-rotulo">Horário</span>
          {livres === null && <span className="sub">Buscando horários livres…</span>}
          {livres?.length === 0 && <span className="sub">Nenhum horário livre nesse dia para essa profissional.</span>}
          {livres?.length > 0 && (
            <div className="pilulas horarios">
              {livres.map((h) => (
                <button type="button" key={h} className={`pilula${f.hora === h ? ' marcada' : ''}`} onClick={() => set('hora', h)}>{h}</button>
              ))}
            </div>
          )}
          <div className="linha">
            <input type="time" step="300" value={f.hora} onChange={(e) => set('hora', e.target.value)} aria-label="Outro horário" />
          </div>
          {f.hora && livres && !horaLivre && <span className="campo-dica">Horário fora da lista de livres: o sistema vai conferir ao salvar.</span>}
        </div>

        {salasAtivas.length > 1 && (
          <Campo rotulo="Sala">
            <select value={f.sala_id} onChange={(e) => set('sala_id', e.target.value)}>
              <option value="">Escolher automaticamente</option>
              {salasAtivas.map((s) => <option key={s.id} value={s.id}>{s.nome}</option>)}
            </select>
          </Campo>
        )}
        <Campo rotulo="Observações" largo><input value={f.observacoes} onChange={(e) => set('observacoes', e.target.value)} placeholder="Ex.: retorno, trazer exame" /></Campo>
        {pode('agenda.configurar') && (
          <label className="check campo-largo">
            <input type="checkbox" checked={f.encaixe} onChange={(e) => set('encaixe', e.target.checked)} />
            <span>Encaixe fora do horário de funcionamento</span>
          </label>
        )}
        <Aviso>{erro}</Aviso>
        <div className="acoes-rodape campo-largo">
          <button type="button" className="btn" onClick={aoFechar}>Cancelar</button>
          <button className="btn btn-principal" disabled={salvando}>{salvando ? 'Salvando…' : editando ? 'Remarcar' : 'Agendar'}</button>
        </div>
      </form>
    </Modal>
  );
}

function BuscaCliente({ aoEscolher }) {
  const [busca, setBusca] = useState('');
  const [itens, setItens] = useState([]);
  const [nova, setNova] = useState(false);
  const [n, setN] = useState({ nome: '', whatsapp: '' });
  const [erro, setErro] = useState('');

  useEffect(() => {
    if (busca.trim().length < 2) return setItens([]);
    const t = setTimeout(() => api(`/clientes?busca=${encodeURIComponent(busca)}`).then((r) => setItens(r.itens.slice(0, 6))), 250);
    return () => clearTimeout(t);
  }, [busca]);

  const cadastrar = async () => {
    setErro('');
    try {
      const c = await api('/clientes', { method: 'POST', body: { nome: n.nome, whatsapp: n.whatsapp, origem: 'OUTRO' } });
      aoEscolher(c);
    } catch (e) { setErro(e.message); }
  };

  if (nova) {
    return (
      <div className="painel-interno">
        <strong>Cadastro rápido</strong>
        <p className="sub">Complete o cadastro e o consentimento LGPD depois, na ficha da cliente.</p>
        <div className="grade">
          <Campo rotulo="Nome completo"><input value={n.nome} onChange={(e) => setN({ ...n, nome: e.target.value })} autoFocus /></Campo>
          <Campo rotulo="WhatsApp"><input inputMode="tel" value={n.whatsapp} onChange={(e) => setN({ ...n, whatsapp: telefone(e.target.value) })} /></Campo>
        </div>
        <Aviso>{erro}</Aviso>
        <div className="linha">
          <button type="button" className="btn" onClick={() => setNova(false)}>Voltar</button>
          <button type="button" className="btn btn-principal" onClick={cadastrar} disabled={n.nome.trim().length < 2}>Cadastrar e usar</button>
        </div>
      </div>
    );
  }
  return (
    <div className="campo">
      <span className="campo-rotulo">Cliente</span>
      <input type="search" placeholder="Digite nome, CPF ou telefone" value={busca} onChange={(e) => setBusca(e.target.value)} autoFocus />
      {itens.length > 0 && (
        <ul className="sugestoes">
          {itens.map((c) => (
            <li key={c.id}><button type="button" onClick={() => aoEscolher(c)}>
              <strong>{c.nome}</strong><span>{telefone(c.whatsapp || c.telefone)}</span>
            </button></li>
          ))}
        </ul>
      )}
      <button type="button" className="btn-link" onClick={() => { setNova(true); setN({ nome: busca, whatsapp: '' }); }}>+ Cliente nova (cadastro rápido)</button>
    </div>
  );
}
