import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { Aviso, Cabecalho, Campo, Modal, Vazio } from '../components/ui.jsx';
import { DIAS, diaISO, hora, hojeISO, paraInstante } from '../lib/tempo.js';
import { data } from '../lib/formato.js';

export default function AgendaConfig() {
  const [config, setConfig] = useState(null);
  const [bloqueios, setBloqueios] = useState([]);
  const [erro, setErro] = useState('');
  const carregar = () => {
    api('/agenda/config').then(setConfig).catch((e) => setErro(e.message));
    api('/agenda/bloqueios').then(setBloqueios);
  };
  useEffect(carregar, []);
  if (!config) return <p className="carregando">{erro || 'Carregando…'}</p>;

  return (
    <>
      <Cabecalho titulo="Configurar agenda" sub="Horários, salas, procedimentos e feriados" />
      <Aviso>{erro}</Aviso>
      <Horarios inicial={config.horarios} aoSalvar={carregar} />
      <Bloqueios lista={bloqueios} config={config} aoMudar={carregar} />
      <Procedimentos lista={config.procedimentos} aoMudar={carregar} />
      <Salas lista={config.salas} aoMudar={carregar} />
    </>
  );
}

function Horarios({ inicial, aoSalvar }) {
  const [dias, setDias] = useState(() => DIAS.map((_, i) => {
    const h = inicial.find((x) => x.dia_semana === i);
    return { aberto: !!h, abre: h?.abre || '09:00', fecha: h?.fecha || '18:00' };
  }));
  const [msg, setMsg] = useState({});
  const set = (i, k, v) => setDias((d) => d.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  const salvar = async () => {
    setMsg({});
    try {
      await api('/agenda/horarios', { method: 'PUT', body: dias.map((d, i) => ({ dia_semana: i, ...d })).filter((d) => d.aberto).map(({ aberto, ...d }) => d) });
      setMsg({ ok: 'Horários salvos.' });
      aoSalvar();
    } catch (e) { setMsg({ erro: e.message }); }
  };
  const ordem = [1, 2, 3, 4, 5, 6, 0];
  return (
    <section className="painel">
      <h3>Horário de funcionamento</h3>
      <div className="horarios-semana">
        {ordem.map((i) => (
          <div key={i} className={`horario-linha${dias[i].aberto ? '' : ' fechado'}`}>
            <label className="check"><input type="checkbox" checked={dias[i].aberto} onChange={(e) => set(i, 'aberto', e.target.checked)} /><span>{DIAS[i]}</span></label>
            {dias[i].aberto ? (
              <div className="linha">
                <input type="time" value={dias[i].abre} onChange={(e) => set(i, 'abre', e.target.value)} aria-label={`${DIAS[i]} abre`} />
                <span>às</span>
                <input type="time" value={dias[i].fecha} onChange={(e) => set(i, 'fecha', e.target.value)} aria-label={`${DIAS[i]} fecha`} />
              </div>
            ) : <span className="sub">Fechado</span>}
          </div>
        ))}
      </div>
      <Aviso>{msg.erro}</Aviso><Aviso tipo="ok">{msg.ok}</Aviso>
      <div className="acoes-rodape"><button className="btn btn-principal" onClick={salvar}>Salvar horários</button></div>
    </section>
  );
}

function Bloqueios({ lista, config, aoMudar }) {
  const [novo, setNovo] = useState(false);
  const remover = async (b) => {
    if (!confirm(`Remover o bloqueio "${b.motivo}"?`)) return;
    await api(`/agenda/bloqueios/${b.id}`, { method: 'DELETE' });
    aoMudar();
  };
  const periodo = (b) => {
    const di = diaISO(b.inicio), df = diaISO(b.fim);
    if (di === df) return `${data(di)}, ${hora(b.inicio)} às ${hora(b.fim)}`;
    return `${data(di)} ${hora(b.inicio)} até ${data(df)} ${hora(b.fim)}`;
  };
  return (
    <section className="painel">
      <div className="painel-topo"><h3>Feriados, folgas e bloqueios</h3><button className="btn" onClick={() => setNovo(true)}>+ Bloqueio</button></div>
      {!lista.length && <Vazio>Nenhum bloqueio programado.</Vazio>}
      <ul className="lista">
        {lista.map((b) => (
          <li key={b.id} className="lista-item">
            <div className="lista-info"><strong>{b.motivo}</strong><span>{periodo(b)} · {b.profissional_nome || b.sala_nome || 'Clínica toda'}</span></div>
            <button className="btn btn-perigo" onClick={() => remover(b)}>Remover</button>
          </li>
        ))}
      </ul>
      {novo && <NovoBloqueio config={config} aoFechar={() => setNovo(false)} aoSalvar={aoMudar} />}
    </section>
  );
}

function NovoBloqueio({ config, aoFechar, aoSalvar }) {
  const hoje = hojeISO();
  const [f, setF] = useState({ motivo: '', de: hoje, ate: hoje, diaTodo: true, hIni: '09:00', hFim: '13:00', profissional_id: '', sala_id: '' });
  const [erro, setErro] = useState('');
  const [afetados, setAfetados] = useState(null);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));
  const salvar = async (e) => {
    e.preventDefault();
    try {
      const r = await api('/agenda/bloqueios', { method: 'POST', body: {
        motivo: f.motivo,
        inicio: paraInstante(f.de, f.diaTodo ? '00:00' : f.hIni),
        fim: paraInstante(f.diaTodo ? f.ate : f.de, f.diaTodo ? '23:59' : f.hFim),
        profissional_id: f.profissional_id || null, sala_id: f.sala_id || null,
      } });
      aoSalvar();
      if (r.agendamentos_afetados.length) setAfetados(r.agendamentos_afetados);
      else aoFechar();
    } catch (err) { setErro(err.message); }
  };
  if (afetados) {
    return (
      <Modal titulo="Bloqueio criado" aoFechar={aoFechar}>
        <Aviso tipo="alerta">Já existem {afetados.length} atendimento(s) marcados nesse período. Remarque ou cancele pela agenda:</Aviso>
        <ul className="lista">
          {afetados.map((a) => <li key={a.id} className="lista-item"><div className="lista-info"><strong>{a.cliente_nome}</strong><span>{data(diaISO(a.inicio))} {hora(a.inicio)} · {a.profissional_nome}</span></div></li>)}
        </ul>
        <div className="acoes-rodape"><button className="btn btn-principal" onClick={aoFechar}>Entendi</button></div>
      </Modal>
    );
  }
  return (
    <Modal titulo="Novo bloqueio" aoFechar={aoFechar}>
      <form onSubmit={salvar} className="grade">
        <Campo rotulo="Motivo *" largo><input value={f.motivo} onChange={set('motivo')} placeholder="Ex.: Feriado de Natal, curso, folga" required /></Campo>
        <label className="check campo-largo"><input type="checkbox" checked={f.diaTodo} onChange={set('diaTodo')} /><span>Dia(s) inteiro(s)</span></label>
        <Campo rotulo={f.diaTodo ? 'De' : 'Dia'}><input type="date" value={f.de} onChange={set('de')} required /></Campo>
        {f.diaTodo ? <Campo rotulo="Até"><input type="date" value={f.ate} min={f.de} onChange={set('ate')} required /></Campo> : (
          <Campo rotulo="Horário"><div className="linha"><input type="time" value={f.hIni} onChange={set('hIni')} /><input type="time" value={f.hFim} onChange={set('hFim')} /></div></Campo>
        )}
        <Campo rotulo="Vale para">
          <select value={f.profissional_id} onChange={set('profissional_id')}>
            <option value="">Clínica toda</option>
            {config.profissionais.map((p) => <option key={p.id} value={p.id}>Só {p.nome}</option>)}
          </select>
        </Campo>
        {config.salas.length > 1 && !f.profissional_id && (
          <Campo rotulo="Ou só uma sala">
            <select value={f.sala_id} onChange={set('sala_id')}>
              <option value="">—</option>
              {config.salas.filter((s) => s.ativo).map((s) => <option key={s.id} value={s.id}>{s.nome}</option>)}
            </select>
          </Campo>
        )}
        <Aviso>{erro}</Aviso>
        <div className="acoes-rodape campo-largo"><button type="button" className="btn" onClick={aoFechar}>Cancelar</button><button className="btn btn-principal">Bloquear</button></div>
      </form>
    </Modal>
  );
}

function Procedimentos({ lista, aoMudar }) {
  const [ed, setEd] = useState(null);
  const [erro, setErro] = useState('');
  const salvar = async (e) => {
    e.preventDefault();
    try {
      await api(ed.id ? `/agenda/procedimentos/${ed.id}` : '/agenda/procedimentos', { method: ed.id ? 'PUT' : 'POST', body: ed });
      setEd(null); aoMudar();
    } catch (err) { setErro(err.message); }
  };
  return (
    <section className="painel">
      <div className="painel-topo"><h3>Procedimentos</h3><button className="btn" onClick={() => { setErro(''); setEd({ nome: '', duracao_min: 60, preco: '', ativo: true }); }}>+ Procedimento</button></div>
      <ul className="lista">
        {lista.map((p) => (
          <li key={p.id} className={`lista-item${p.ativo ? '' : ' inativo'}`} onClick={() => { setErro(''); setEd({ ...p, preco: p.preco ?? '' }); }} style={{ cursor: 'pointer' }}>
            <div className="lista-info"><strong>{p.nome}</strong><span>{p.duracao_min} min{p.preco ? ` · R$ ${Number(p.preco).toFixed(2).replace('.', ',')}` : ''}</span></div>
            {!p.ativo && <small>inativo</small>}
          </li>
        ))}
      </ul>
      {ed && (
        <Modal titulo={ed.id ? 'Editar procedimento' : 'Novo procedimento'} aoFechar={() => setEd(null)}>
          <form onSubmit={salvar} className="grade">
            <Campo rotulo="Nome *" largo><input value={ed.nome} onChange={(e) => setEd({ ...ed, nome: e.target.value })} required /></Campo>
            <Campo rotulo="Duração (min) *"><input type="number" min="5" step="5" value={ed.duracao_min} onChange={(e) => setEd({ ...ed, duracao_min: e.target.value })} required /></Campo>
            <Campo rotulo="Preço (R$)" dica="Opcional; usado no financeiro"><input type="number" min="0" step="0.01" value={ed.preco} onChange={(e) => setEd({ ...ed, preco: e.target.value })} /></Campo>
            {ed.id && <label className="check campo-largo"><input type="checkbox" checked={ed.ativo} onChange={(e) => setEd({ ...ed, ativo: e.target.checked })} /><span>Ativo</span></label>}
            <Aviso>{erro}</Aviso>
            <div className="acoes-rodape campo-largo"><button type="button" className="btn" onClick={() => setEd(null)}>Cancelar</button><button className="btn btn-principal">Salvar</button></div>
          </form>
        </Modal>
      )}
    </section>
  );
}

function Salas({ lista, aoMudar }) {
  const [nome, setNome] = useState('');
  const [erro, setErro] = useState('');
  const adicionar = async (e) => {
    e.preventDefault();
    try { await api('/agenda/salas', { method: 'POST', body: { nome } }); setNome(''); aoMudar(); } catch (err) { setErro(err.message); }
  };
  const alternar = async (s) => { await api(`/agenda/salas/${s.id}`, { method: 'PUT', body: { nome: s.nome, ativo: !s.ativo } }); aoMudar(); };
  const renomear = async (s) => {
    const n = prompt('Novo nome da sala', s.nome);
    if (n && n.trim()) { await api(`/agenda/salas/${s.id}`, { method: 'PUT', body: { nome: n.trim() } }); aoMudar(); }
  };
  return (
    <section className="painel">
      <h3>Salas / macas</h3>
      <p className="sub">Duas pessoas não são agendadas na mesma sala ao mesmo tempo.</p>
      <ul className="lista">
        {lista.map((s) => (
          <li key={s.id} className={`lista-item${s.ativo ? '' : ' inativo'}`}>
            <div className="lista-info"><strong>{s.nome}</strong></div>
            <button className="btn" onClick={() => renomear(s)}>Renomear</button>
            <button className="btn" onClick={() => alternar(s)}>{s.ativo ? 'Desativar' : 'Ativar'}</button>
          </li>
        ))}
      </ul>
      <form className="linha" onSubmit={adicionar} style={{ marginTop: 12 }}>
        <input value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Nome da nova sala" required />
        <button className="btn">Adicionar</button>
      </form>
      <Aviso>{erro}</Aviso>
    </section>
  );
}
