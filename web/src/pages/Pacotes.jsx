import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useSessao } from '../App.jsx';
import { Aviso, Cabecalho, Campo, Modal, Vazio } from '../components/ui.jsx';
import { data, linkWhatsapp, telefone } from '../lib/formato.js';
import { intervaloTexto, reais } from '../lib/pacotes.js';

const diasEntre = (de, ate) => Math.round((new Date(ate + 'T12:00:00Z') - new Date(de + 'T12:00:00Z')) / 864e5);

export default function Pacotes() {
  const { pode } = useSessao();
  const [aba, setAba] = useState('retornos');
  return (
    <>
      <Cabecalho titulo="Pacotes" sub="Quem precisa voltar, e o que a clínica vende" />
      <div className="abas">
        <button className={`aba${aba === 'retornos' ? ' ativa' : ''}`} onClick={() => setAba('retornos')}>Retornos</button>
        <button className={`aba${aba === 'modelos' ? ' ativa' : ''}`} onClick={() => setAba('modelos')}>Pacotes à venda</button>
      </div>
      {aba === 'retornos' ? <Retornos /> : <Modelos podeEditar={pode('pacotes.configurar')} />}
    </>
  );
}

function Retornos() {
  const [dias, setDias] = useState(30);
  const [r, setR] = useState(null);
  const [erro, setErro] = useState('');
  useEffect(() => { setR(null); api(`/pacotes/retornos?dias=${dias}`).then(setR).catch((e) => setErro(e.message)); }, [dias]);
  if (!r) return <p className="carregando">{erro || 'Carregando…'}</p>;

  const msgRetorno = (p) => {
    const nome = p.cliente_nome.split(' ')[0];
    const atrasado = p.proxima_prevista < r.hoje;
    return `Olá, ${nome}! Aqui é da Estética Bela Vista 💛 ${atrasado ? 'Já está na hora' : 'Está chegando a hora'} da sua próxima sessão de ${p.procedimento_nome} (pacote ${p.nome}, sessão ${p.sessoes_usadas + 1} de ${p.sessoes_total}). Qual o melhor dia e horário para você?`;
  };
  const msgValidade = (p) => {
    const nome = p.cliente_nome.split(' ')[0];
    const faltam = p.sessoes_total - p.sessoes_usadas;
    return `Olá, ${nome}! Aqui é da Estética Bela Vista 💛 Seu pacote ${p.nome} ainda tem ${faltam} ${faltam === 1 ? 'sessão' : 'sessões'} e vale até ${data(p.validade)}. Vamos agendar para você não perder?`;
  };

  const Linha = ({ p, quando, alerta, msg }) => {
    const zap = linkWhatsapp(p.cliente_whatsapp || p.cliente_telefone);
    return (
      <li className="lista-item retorno">
        <div className="lista-info">
          <Link to={`/clientes/${p.cliente_id}`}><strong>{p.cliente_nome}</strong></Link>
          <span>{p.nome} · sessão {p.sessoes_usadas + 1} de {p.sessoes_total} · {telefone(p.cliente_whatsapp || p.cliente_telefone) || 'sem telefone'}</span>
        </div>
        <span className={`selo ${alerta ? 'selo-alerta' : ''}`}>{quando}</span>
        {zap && <a className="btn btn-zap" href={`${zap}?text=${encodeURIComponent(msg)}`} target="_blank" rel="noreferrer">WhatsApp</a>}
      </li>
    );
  };

  const quando = (d) => {
    const n = diasEntre(r.hoje, d);
    if (n < 0) return `atrasado ${-n} ${n === -1 ? 'dia' : 'dias'}`;
    if (n === 0) return 'hoje';
    return `em ${n} ${n === 1 ? 'dia' : 'dias'} (${data(d)})`;
  };

  return (
    <>
      <section className="painel">
        <div className="painel-topo">
          <h3>Sessões a agendar</h3>
          <select className="seletor-curto" value={dias} onChange={(e) => setDias(Number(e.target.value))} aria-label="Período">
            <option value={7}>próximos 7 dias</option>
            <option value={30}>próximos 30 dias</option>
            <option value={60}>próximos 60 dias</option>
          </select>
        </div>
        <p className="sub">Clientes com pacote ativo, sessão prevista no período e <strong>sem horário marcado</strong>. Inclui o Botox de 6 meses.</p>
        {!r.pendentes.length && <Vazio>Ninguém pendente nesse período. 🎉</Vazio>}
        <ul className="lista">
          {r.pendentes.map((p) => <Linha key={p.id} p={p} quando={quando(p.proxima_prevista)} alerta={p.proxima_prevista < r.hoje} msg={msgRetorno(p)} />)}
        </ul>
      </section>
      {r.vencendo.length > 0 && (
        <section className="painel">
          <h3>Pacotes perto de vencer</h3>
          <p className="sub">Vencem nos próximos 30 dias e ainda têm sessões sem agendar.</p>
          <ul className="lista">
            {r.vencendo.map((p) => <Linha key={p.id} p={p} quando={`vence ${data(p.validade)}`} alerta msg={msgValidade(p)} />)}
          </ul>
        </section>
      )}
    </>
  );
}

function Modelos({ podeEditar }) {
  const [lista, setLista] = useState(null);
  const [procs, setProcs] = useState([]);
  const [ed, setEd] = useState(null);
  const [erro, setErro] = useState('');
  const carregar = () => api('/pacotes/modelos').then(setLista);
  useEffect(() => { carregar(); api('/agenda/config').then((c) => setProcs(c.procedimentos.filter((p) => p.ativo))); }, []);

  const salvar = async (e) => {
    e.preventDefault();
    try {
      await api(ed.id ? `/pacotes/modelos/${ed.id}` : '/pacotes/modelos', { method: ed.id ? 'PUT' : 'POST', body: ed });
      setEd(null); carregar();
    } catch (err) { setErro(err.message); }
  };
  if (!lista) return <p className="carregando">Carregando…</p>;
  const set = (k) => (e) => setEd({ ...ed, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });

  return (
    <section className="painel">
      <div className="painel-topo">
        <h3>Pacotes à venda</h3>
        {podeEditar && <button className="btn" onClick={() => { setErro(''); setEd({ nome: '', procedimento_id: procs[0]?.id || '', sessoes: 4, intervalo_dias: 30, validade_dias: 180, preco: '', descricao: '', ativo: true }); }}>+ Pacote</button>}
      </div>
      {podeEditar && <p className="sub">Mudanças aqui valem para as próximas vendas; pacotes já vendidos mantêm as condições do dia.</p>}
      <ul className="lista">
        {lista.map((m) => (
          <li key={m.id} className={`lista-item${m.ativo ? '' : ' inativo'}`} onClick={() => podeEditar && (setErro(''), setEd({ ...m, preco: m.preco ?? '', validade_dias: m.validade_dias ?? '' }))} style={{ cursor: podeEditar ? 'pointer' : 'default' }}>
            <div className="avatar">❖</div>
            <div className="lista-info">
              <strong>{m.nome}</strong>
              <span>{m.procedimento_nome} · {m.sessoes} {m.sessoes === 1 ? 'sessão' : 'sessões'} · {intervaloTexto(m.intervalo_dias)}{m.validade_dias ? ` · vale ${m.validade_dias} dias` : ''}</span>
            </div>
            <div className="lista-lado">{m.preco ? <strong>{reais(m.preco)}</strong> : <small>sem preço</small>}{!m.ativo && <small>inativo</small>}</div>
          </li>
        ))}
      </ul>
      {ed && (
        <Modal titulo={ed.id ? 'Editar pacote' : 'Novo pacote'} aoFechar={() => setEd(null)}>
          <form onSubmit={salvar} className="grade">
            <Campo rotulo="Nome *" largo><input value={ed.nome} onChange={set('nome')} required /></Campo>
            <Campo rotulo="Procedimento *" largo>
              <select value={ed.procedimento_id} onChange={set('procedimento_id')} required>
                {procs.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
              </select>
            </Campo>
            <Campo rotulo="Nº de sessões *"><input type="number" min="1" max="100" value={ed.sessoes} onChange={set('sessoes')} required /></Campo>
            <Campo rotulo="Intervalo entre sessões (dias) *" dica={ed.intervalo_dias ? intervaloTexto(Number(ed.intervalo_dias)) : ''}>
              <input type="number" min="1" max="730" value={ed.intervalo_dias} onChange={set('intervalo_dias')} required />
            </Campo>
            <Campo rotulo="Validade (dias após a compra)" dica="Vazio = sem prazo"><input type="number" min="1" value={ed.validade_dias} onChange={set('validade_dias')} /></Campo>
            <Campo rotulo="Preço (R$)"><input type="number" min="0" step="0.01" value={ed.preco} onChange={set('preco')} /></Campo>
            <Campo rotulo="Descrição" largo><input value={ed.descricao || ''} onChange={set('descricao')} /></Campo>
            {ed.id && <label className="check campo-largo"><input type="checkbox" checked={ed.ativo} onChange={set('ativo')} /><span>À venda</span></label>}
            <Aviso>{erro}</Aviso>
            <div className="acoes-rodape campo-largo"><button type="button" className="btn" onClick={() => setEd(null)}>Cancelar</button><button className="btn btn-principal">Salvar</button></div>
          </form>
        </Modal>
      )}
    </section>
  );
}
