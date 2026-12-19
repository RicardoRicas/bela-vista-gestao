import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useSessao } from '../App.jsx';
import { Aviso } from '../components/ui.jsx';
import FormAgendamento from '../components/agenda/FormAgendamento.jsx';
import DetalheAgendamento from '../components/agenda/DetalheAgendamento.jsx';
import {
  STATUS, diaCurto, diaISO, diaLongo, diaSemana, hhmm, hojeISO, hora, minutosDoDia, paraMin, segundaDaSemana, somaDias,
} from '../lib/tempo.js';

const PX_MIN = 1.6; // altura de 1 minuto na grade

export default function Agenda() {
  const { pode } = useSessao();
  const [config, setConfig] = useState(null);
  const [dia, setDia] = useState(hojeISO());
  const [modo, setModo] = useState(() => (window.innerWidth >= 900 ? 'dia' : 'dia'));
  const [dados, setDados] = useState(null);
  const [erro, setErro] = useState('');
  const [novo, setNovo] = useState(null);
  const [aberto, setAberto] = useState(null);
  const [agora, setAgora] = useState(Date.now());

  useEffect(() => { api('/agenda/config').then(setConfig).catch((e) => setErro(e.message)); }, []);
  useEffect(() => { const t = setInterval(() => setAgora(Date.now()), 60000); return () => clearInterval(t); }, []);

  const periodo = modo === 'dia' ? [dia, dia] : [segundaDaSemana(dia), somaDias(segundaDaSemana(dia), 5)];
  const carregar = useCallback(() => {
    api(`/agenda?de=${periodo[0]}&ate=${periodo[1]}`).then(setDados).catch((e) => setErro(e.message));
  }, [periodo[0], periodo[1]]);
  useEffect(() => { setDados(null); carregar(); }, [carregar]);

  const passo = modo === 'dia' ? 1 : 7;
  const titulo = modo === 'dia' ? diaLongo(dia) : `Semana de ${diaCurto(periodo[0])} a ${diaCurto(periodo[1])}`;

  if (!config) return <p className="carregando">{erro || 'Carregando…'}</p>;

  const depoisDeSalvar = () => { setNovo(null); setAberto(null); carregar(); };

  return (
    <>
      <header className="agenda-topo">
        <div className="agenda-nav">
          <button className="btn" onClick={() => setDia(somaDias(dia, -passo))} aria-label="Anterior">‹</button>
          <button className="btn" onClick={() => setDia(hojeISO())}>Hoje</button>
          <button className="btn" onClick={() => setDia(somaDias(dia, passo))} aria-label="Próximo">›</button>
          <input type="date" className="agenda-data" value={dia} onChange={(e) => e.target.value && setDia(e.target.value)} aria-label="Ir para data" />
        </div>
        <h1 className="agenda-titulo">{titulo}</h1>
        <div className="cabecalho-acoes">
          <div className="alternar">
            <button className={modo === 'dia' ? 'ativo' : ''} onClick={() => setModo('dia')}>Dia</button>
            <button className={modo === 'semana' ? 'ativo' : ''} onClick={() => setModo('semana')}>Semana</button>
          </div>
          {pode('agenda.editar') && <button className="btn btn-principal" onClick={() => setNovo({ dia })}>+ Agendar</button>}
        </div>
      </header>
      <Aviso>{erro}</Aviso>
      {!config.profissionais.length && (
        <Aviso tipo="info">Nenhuma profissional está marcada para atender. Em <Link to="/usuarios">Equipe</Link>, marque "Atende na agenda".</Aviso>
      )}

      {dados && modo === 'dia' && (
        <GradeDia dia={dia} config={config} dados={dados} agora={agora} podeEditar={pode('agenda.editar')}
          aoClicarVazio={(profissional_id, min) => setNovo({ dia, hora: hhmm(min), profissional_id })}
          aoAbrir={setAberto} />
      )}
      {dados && modo === 'semana' && (
        <Semana inicio={periodo[0]} config={config} dados={dados} aoAbrir={setAberto}
          aoIrDia={(d) => { setDia(d); setModo('dia'); }} />
      )}
      {!dados && <p className="carregando">Carregando agenda…</p>}

      {novo && <FormAgendamento config={config} inicial={novo} aoFechar={() => setNovo(null)} aoSalvar={depoisDeSalvar} />}
      {aberto && !aberto.remarcar && (
        <DetalheAgendamento ag={aberto} aoFechar={() => setAberto(null)}
          aoMudar={(a) => { setAberto(a); carregar(); }}
          aoRemarcar={() => setAberto({ ...aberto, remarcar: true })} />
      )}
      {aberto?.remarcar && (
        <FormAgendamento config={config} inicial={aberto} aoFechar={() => setAberto(null)} aoSalvar={depoisDeSalvar} />
      )}
    </>
  );
}

function GradeDia({ dia, config, dados, agora, podeEditar, aoClicarVazio, aoAbrir }) {
  const dow = diaSemana(dia);
  const h = config.horarios.find((x) => x.dia_semana === dow);
  const ags = dados.agendamentos;

  // Colunas: quem atende + quem tiver atendimento no dia (ex.: biomédica com acesso vencido)
  const colunas = useMemo(() => {
    const m = new Map(config.profissionais.map((p) => [p.id, { id: p.id, nome: p.nome, cor: p.cor }]));
    for (const a of ags) if (!m.has(a.profissional_id)) m.set(a.profissional_id, { id: a.profissional_id, nome: a.profissional_nome, cor: a.profissional_cor });
    return [...m.values()];
  }, [config, ags]);

  let ini = h ? paraMin(h.abre) : 9 * 60;
  let fim = h ? paraMin(h.fecha) : 18 * 60;
  for (const a of ags) { ini = Math.min(ini, minutosDoDia(a.inicio)); fim = Math.max(fim, minutosDoDia(a.fim) || 24 * 60); }
  ini = Math.floor(ini / 60) * 60; fim = Math.ceil(fim / 60) * 60;
  const altura = (fim - ini) * PX_MIN;
  const horas = []; for (let m = ini; m <= fim; m += 60) horas.push(m);

  const ehHoje = dia === hojeISO();
  const minAgora = minutosDoDia(new Date(agora).toISOString());

  const bloqueiosDe = (pid) => dados.bloqueios.filter((b) => !b.sala_id && (!b.profissional_id || b.profissional_id === pid));
  const recorte = (b) => {
    const s = diaISO(b.inicio) < dia ? ini : minutosDoDia(b.inicio);
    const e = diaISO(b.fim) > dia ? fim : minutosDoDia(b.fim);
    return [Math.max(s, ini), Math.min(e, fim)];
  };

  const clicar = (e, pid) => {
    if (!podeEditar || e.target !== e.currentTarget) return;
    const y = e.nativeEvent.offsetY;
    const min = ini + Math.floor(y / PX_MIN / 15) * 15;
    aoClicarVazio(pid, min);
  };

  const resumo = ags.filter((a) => a.status !== 'CANCELADO').length;

  return (
    <>
      <p className="sub agenda-resumo">
        {h ? `Aberto das ${h.abre} às ${h.fecha}` : 'Clínica fechada neste dia'} · {resumo} {resumo === 1 ? 'atendimento' : 'atendimentos'}
        {podeEditar && ' · toque num horário vazio para agendar'}
      </p>
      <div className="grade-dia" style={{ '--colunas': colunas.length || 1 }}>
        <div className="grade-cabecalho">
          <div className="grade-canto" />
          {colunas.map((c) => (
            <div key={c.id} className="grade-prof"><span className="ponto" style={{ background: c.cor }} />{c.nome}</div>
          ))}
        </div>
        <div className="grade-corpo" style={{ height: altura }}>
          <div className="grade-horas">
            {horas.map((m) => <span key={m} style={{ top: (m - ini) * PX_MIN }}>{hhmm(m)}</span>)}
          </div>
          {colunas.map((c) => (
            <div key={c.id} className="grade-coluna" onClick={(e) => clicar(e, c.id)}
              style={{ backgroundSize: `100% ${60 * PX_MIN}px` }}>
              {h && <div className="grade-fechado" style={{ top: 0, height: (paraMin(h.abre) - ini) * PX_MIN }} />}
              {h && <div className="grade-fechado" style={{ top: (paraMin(h.fecha) - ini) * PX_MIN, bottom: 0 }} />}
              {!h && <div className="grade-fechado" style={{ top: 0, bottom: 0 }} />}
              {bloqueiosDe(c.id).map((b) => {
                const [s, e] = recorte(b);
                return <div key={b.id} className="grade-bloqueio" style={{ top: (s - ini) * PX_MIN, height: (e - s) * PX_MIN }}>{b.motivo}</div>;
              })}
              {ags.filter((a) => a.profissional_id === c.id).map((a) => {
                const s = minutosDoDia(a.inicio), e = minutosDoDia(a.fim) || 24 * 60;
                const st = STATUS[a.status];
                const apagado = ['CANCELADO', 'FALTOU'].includes(a.status);
                return (
                  <button key={a.id} className={`grade-ag${apagado ? ' apagado' : ''}`} onClick={() => aoAbrir(a)}
                    style={{ top: (s - ini) * PX_MIN, height: Math.max((e - s) * PX_MIN - 2, 22), borderLeftColor: c.cor || st.cor }}>
                    <span className="grade-ag-hora">{hora(a.inicio)} · <span style={{ color: st.cor }}>{st.rotulo}</span></span>
                    <strong>{a.cliente_nome}</strong>
                    {(e - s) >= 40 && <span>{a.procedimento_nome || a.titulo || ''}{a.sala_nome ? ` · ${a.sala_nome}` : ''}</span>}
                  </button>
                );
              })}
              {ehHoje && minAgora >= ini && minAgora <= fim && <div className="grade-agora" style={{ top: (minAgora - ini) * PX_MIN }} />}
            </div>
          ))}
        </div>
      </div>
    </>
  );
}

function Semana({ inicio, config, dados, aoAbrir, aoIrDia }) {
  const dias = Array.from({ length: 6 }, (_, i) => somaDias(inicio, i));
  return (
    <div className="semana">
      {dias.map((d) => {
        const doDia = dados.agendamentos.filter((a) => diaISO(a.inicio) === d);
        const h = config.horarios.find((x) => x.dia_semana === diaSemana(d));
        const bloq = dados.bloqueios.filter((b) => diaISO(b.inicio) <= d && diaISO(b.fim) >= d && !b.profissional_id && !b.sala_id);
        return (
          <section key={d} className={`semana-dia${d === hojeISO() ? ' hoje' : ''}`}>
            <button className="semana-titulo" onClick={() => aoIrDia(d)}>
              <strong>{diaCurto(d)}</strong>
              <small>{h ? `${h.abre}–${h.fecha}` : 'fechado'} · {doDia.filter((a) => a.status !== 'CANCELADO').length}</small>
            </button>
            {bloq.map((b) => <div key={b.id} className="semana-bloqueio">{b.motivo}</div>)}
            {doDia.map((a) => (
              <button key={a.id} className={`semana-ag${['CANCELADO', 'FALTOU'].includes(a.status) ? ' apagado' : ''}`}
                onClick={() => aoAbrir(a)} style={{ borderLeftColor: a.profissional_cor }}>
                <span>{hora(a.inicio)}</span>
                <strong>{a.cliente_nome}</strong>
                <small>{a.procedimento_nome || ''} · {a.profissional_nome.split(' ')[0]} · <span style={{ color: STATUS[a.status].cor }}>{STATUS[a.status].rotulo}</span></small>
              </button>
            ))}
            {!doDia.length && !bloq.length && <p className="semana-vazio">—</p>}
          </section>
        );
      })}
    </div>
  );
}
