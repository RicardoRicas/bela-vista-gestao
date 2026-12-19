import { useEffect, useState } from 'react';
import { api } from '../../lib/api.js';
import { useSessao } from '../../App.jsx';
import { Aviso, Modal, Vazio } from '../../components/ui.jsx';
import { dataHora } from '../../lib/formato.js';

export default function AbaAnamnese({ clienteId, aoMudar }) {
  const { pode } = useSessao();
  const [modelo, setModelo] = useState(null);
  const [lista, setLista] = useState(null);
  const [aberta, setAberta] = useState(0);
  const [editando, setEditando] = useState(false);
  const [erro, setErro] = useState('');

  const carregar = () => api(`/clientes/${clienteId}/anamneses`).then(setLista).catch((e) => setErro(e.message));
  useEffect(() => { api('/anamnese/modelo').then(setModelo); carregar(); }, [clienteId]);

  if (!modelo || !lista) return <p className="carregando">Carregando…</p>;
  const atual = lista[aberta];

  return (
    <section className="painel">
      <div className="painel-topo">
        <h3>Ficha de anamnese</h3>
        {pode('saude.editar') && (
          <button className="btn btn-principal" onClick={() => setEditando(true)}>
            {lista.length ? 'Atualizar anamnese' : 'Preencher anamnese'}
          </button>
        )}
      </div>
      <Aviso>{erro}</Aviso>
      {!lista.length && <Vazio>Nenhuma anamnese preenchida ainda.</Vazio>}
      {lista.length > 1 && (
        <select className="versao" value={aberta} onChange={(e) => setAberta(Number(e.target.value))}>
          {lista.map((a, i) => (
            <option key={a.id} value={i}>{i === 0 ? 'Atual' : 'Versão anterior'} · {dataHora(a.criado_em)} · {a.criado_por_nome}</option>
          ))}
        </select>
      )}
      {atual && (
        <>
          <p className="sub">Preenchida em {dataHora(atual.criado_em)} por {atual.criado_por_nome || '—'}</p>
          <Alertas respostas={atual.respostas} />
          {modelo.map((s) => (
            <div key={s.secao} className="anamnese-secao">
              <h4>{s.secao}</h4>
              <dl className="dados">
                {s.campos.map((c) => <div key={c.id} className="dado"><dt>{c.rotulo}</dt><dd>{resposta(c, atual.respostas[c.id])}</dd></div>)}
              </dl>
            </div>
          ))}
        </>
      )}
      {editando && (
        <FormAnamnese modelo={modelo} inicial={lista[0]?.respostas || {}} clienteId={clienteId}
          aoFechar={() => setEditando(false)}
          aoSalvar={() => { setEditando(false); setAberta(0); carregar(); aoMudar(); }} />
      )}
    </section>
  );
}

// Destaca o que a profissional precisa ver antes de qualquer procedimento
function Alertas({ respostas: r }) {
  const itens = [];
  const sim = (k) => r[k] === 'Sim' || r[k]?.resposta === 'Sim';
  const qual = (k) => (r[k]?.qual ? `: ${r[k].qual}` : '');
  if (sim('alergias')) itens.push(`Alergias${qual('alergias')}`);
  if (sim('gestante')) itens.push('Gestante ou amamentando');
  if (sim('anticoagulante')) itens.push('Usa anticoagulante / AAS / anti-inflamatório');
  if (sim('isotretinoina')) itens.push('Isotretinoína nos últimos 6 meses');
  if (sim('marcapasso_metais')) itens.push(`Marca-passo / metais${qual('marcapasso_metais')}`);
  if (sim('queloide')) itens.push('Tendência a queloide');
  if (sim('contraindicacao')) itens.push(`Contraindicação${qual('contraindicacao')}`);
  const doencas = (r.doencas || []).filter((d) => d !== 'Nenhuma');
  if (doencas.length) itens.push(doencas.join(', '));
  if (!itens.length) return null;
  return (
    <div className="aviso aviso-alerta">
      <strong>Atenção</strong>
      <ul>{itens.map((i) => <li key={i}>{i}</li>)}</ul>
    </div>
  );
}

function resposta(campo, v) {
  if (v === undefined || v === null || v === '') return '—';
  if (Array.isArray(v)) return v.length ? v.join(', ') : '—';
  if (typeof v === 'object') return v.resposta ? `${v.resposta}${v.qual ? ` — ${v.qual}` : ''}` : '—';
  return String(v);
}

function FormAnamnese({ modelo, inicial, clienteId, aoFechar, aoSalvar }) {
  const [r, setR] = useState(inicial);
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  const set = (k, v) => setR((x) => ({ ...x, [k]: v }));

  const salvar = async (e) => {
    e.preventDefault();
    setErro(''); setSalvando(true);
    try {
      await api(`/clientes/${clienteId}/anamneses`, { method: 'POST', body: { respostas: r } });
      aoSalvar();
    } catch (err) {
      setErro(err.message);
    } finally {
      setSalvando(false);
    }
  };

  return (
    <Modal titulo="Anamnese" aoFechar={aoFechar} largo>
      <form onSubmit={salvar}>
        <p className="sub">As respostas anteriores já vêm preenchidas. Ao salvar, uma nova versão é criada e a antiga fica guardada.</p>
        {modelo.map((s) => (
          <fieldset key={s.secao} className="anamnese-secao">
            <legend>{s.secao}</legend>
            {s.campos.map((c) => <Pergunta key={c.id} c={c} v={r[c.id]} set={(v) => set(c.id, v)} />)}
          </fieldset>
        ))}
        <Aviso>{erro}</Aviso>
        <div className="acoes-rodape">
          <button type="button" className="btn" onClick={aoFechar}>Cancelar</button>
          <button className="btn btn-principal" disabled={salvando}>{salvando ? 'Salvando…' : 'Salvar anamnese'}</button>
        </div>
      </form>
    </Modal>
  );
}

function Pergunta({ c, v, set }) {
  const rot = <span className="campo-rotulo">{c.rotulo}{c.obrigatorio && ' *'}</span>;
  if (c.tipo === 'texto' || c.tipo === 'texto_longo') {
    return (
      <label className="campo">{rot}
        {c.tipo === 'texto' ? <input value={v || ''} onChange={(e) => set(e.target.value)} />
          : <textarea rows={3} value={v || ''} onChange={(e) => set(e.target.value)} required={c.obrigatorio} />}
      </label>
    );
  }
  if (c.tipo === 'sim_nao' || c.tipo === 'opcao') {
    const ops = c.tipo === 'sim_nao' ? ['Não', 'Sim'] : c.opcoes;
    return (
      <div className="campo">{rot}
        <div className="pilulas">
          {ops.map((o) => (
            <button type="button" key={o} className={`pilula${v === o ? ' marcada' : ''}`} onClick={() => set(v === o ? '' : o)}>{o}</button>
          ))}
        </div>
      </div>
    );
  }
  if (c.tipo === 'sim_nao_qual') {
    const atual = v || {};
    return (
      <div className="campo">{rot}
        <div className="pilulas">
          {['Não', 'Sim'].map((o) => (
            <button type="button" key={o} className={`pilula${atual.resposta === o ? ' marcada' : ''}`}
              onClick={() => set({ resposta: o, qual: o === 'Sim' ? atual.qual || '' : '' })}>{o}</button>
          ))}
        </div>
        {atual.resposta === 'Sim' && (
          <input placeholder="Qual? Detalhe" value={atual.qual || ''} onChange={(e) => set({ ...atual, qual: e.target.value })} />
        )}
      </div>
    );
  }
  if (c.tipo === 'multipla') {
    const marcadas = v || [];
    const alterna = (o) => {
      if (o === 'Nenhuma') return set(marcadas.includes(o) ? [] : ['Nenhuma']);
      const sem = marcadas.filter((x) => x !== 'Nenhuma');
      set(sem.includes(o) ? sem.filter((x) => x !== o) : [...sem, o]);
    };
    return (
      <div className="campo">{rot}
        <div className="pilulas">
          {c.opcoes.map((o) => (
            <button type="button" key={o} className={`pilula${marcadas.includes(o) ? ' marcada' : ''}`} onClick={() => alterna(o)}>{o}</button>
          ))}
        </div>
      </div>
    );
  }
  return null;
}
