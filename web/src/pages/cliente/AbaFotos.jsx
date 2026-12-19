import { useEffect, useMemo, useState } from 'react';
import { api } from '../../lib/api.js';
import { useSessao } from '../../App.jsx';
import { Aviso, Campo, Modal, Vazio } from '../../components/ui.jsx';
import { TIPOS_FOTO, data } from '../../lib/formato.js';

const hoje = () => new Date().toLocaleDateString('sv-SE');

export default function AbaFotos({ clienteId, aoMudar }) {
  const { pode } = useSessao();
  const [fotos, setFotos] = useState(null);
  const [filtro, setFiltro] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [vendo, setVendo] = useState(null);
  const [comparar, setComparar] = useState([]);
  const [erro, setErro] = useState('');

  const carregar = () => api(`/clientes/${clienteId}/fotos`).then(setFotos).catch((e) => setErro(e.message));
  useEffect(() => { carregar(); }, [clienteId]);

  const procedimentos = useMemo(() => [...new Set((fotos || []).map((f) => f.procedimento).filter(Boolean))], [fotos]);
  const visiveis = (fotos || []).filter((f) => !filtro || f.procedimento === filtro);

  const marcar = (f) => setComparar((c) => c.includes(f.id) ? c.filter((x) => x !== f.id) : [...c, f.id].slice(-2));

  const excluir = async (f) => {
    if (!confirm('Excluir esta foto definitivamente? Não é possível desfazer.')) return;
    try {
      await api(`/fotos/${f.id}`, { method: 'DELETE' });
      setVendo(null); carregar(); aoMudar();
    } catch (e) { setErro(e.message); }
  };

  if (!fotos) return <p className="carregando">Carregando…</p>;

  return (
    <section className="painel">
      <div className="painel-topo">
        <h3>Fotos antes e depois</h3>
        <div className="cabecalho-acoes">
          {comparar.length === 2 && <button className="btn" onClick={() => setVendo('comparar')}>Comparar 2 fotos</button>}
          {pode('saude.editar') && <button className="btn btn-principal" onClick={() => setEnviando(true)}>+ Foto</button>}
        </div>
      </div>
      <Aviso>{erro}</Aviso>
      {procedimentos.length > 0 && (
        <div className="pilulas">
          <button className={`pilula${!filtro ? ' marcada' : ''}`} onClick={() => setFiltro('')}>Todas</button>
          {procedimentos.map((p) => (
            <button key={p} className={`pilula${filtro === p ? ' marcada' : ''}`} onClick={() => setFiltro(p)}>{p}</button>
          ))}
        </div>
      )}
      {!fotos.length && <Vazio>Nenhuma foto ainda. As fotos ficam guardadas criptografadas no servidor.</Vazio>}
      {fotos.length > 1 && <p className="sub">Toque no círculo de duas fotos para comparar lado a lado.</p>}
      <div className="galeria">
        {visiveis.map((f) => (
          <figure key={f.id} className={`foto${comparar.includes(f.id) ? ' selecionada' : ''}`}>
            <img src={`/api/fotos/${f.id}/arquivo`} alt={`${TIPOS_FOTO[f.tipo]} ${f.procedimento || ''}`} loading="lazy" onClick={() => setVendo(f)} />
            <button className="foto-marcar" onClick={() => marcar(f)} aria-label="Selecionar para comparar">
              {comparar.includes(f.id) ? '✓' : ''}
            </button>
            <figcaption>
              <span className={`selo selo-${f.tipo.toLowerCase()}`}>{TIPOS_FOTO[f.tipo]}</span>
              <span>{f.procedimento || 'Sem procedimento'}{f.regiao ? ` · ${f.regiao}` : ''}</span>
              <small>{data(f.data_foto)}</small>
            </figcaption>
          </figure>
        ))}
      </div>

      {enviando && <EnviarFoto clienteId={clienteId} procedimentos={procedimentos} aoFechar={() => setEnviando(false)}
        aoSalvar={() => { setEnviando(false); carregar(); aoMudar(); }} />}

      {vendo && vendo !== 'comparar' && (
        <Modal titulo={`${TIPOS_FOTO[vendo.tipo]} · ${data(vendo.data_foto)}`} aoFechar={() => setVendo(null)} largo>
          <img className="foto-grande" src={`/api/fotos/${vendo.id}/arquivo`} alt="" />
          <p>{[vendo.procedimento, vendo.regiao].filter(Boolean).join(' · ')}</p>
          {vendo.descricao && <p className="sub">{vendo.descricao}</p>}
          <p className="sub">Enviada por {vendo.criado_por_nome || '—'}</p>
          {pode('saude.excluir') && <button className="btn btn-perigo" onClick={() => excluir(vendo)}>Excluir foto</button>}
        </Modal>
      )}

      {vendo === 'comparar' && (
        <Modal titulo="Comparação" aoFechar={() => setVendo(null)} largo>
          <div className="comparar">
            {comparar.map((id) => fotos.find((f) => f.id === id))
              .sort((a, b) => a.data_foto.localeCompare(b.data_foto))
              .map((f) => (
                <figure key={f.id}>
                  <img src={`/api/fotos/${f.id}/arquivo`} alt="" />
                  <figcaption>{TIPOS_FOTO[f.tipo]} · {data(f.data_foto)}</figcaption>
                </figure>
              ))}
          </div>
        </Modal>
      )}
    </section>
  );
}

function EnviarFoto({ clienteId, procedimentos, aoFechar, aoSalvar }) {
  const [arquivos, setArquivos] = useState([]);
  const [f, setF] = useState({ tipo: 'ANTES', procedimento: '', regiao: '', descricao: '', data_foto: hoje() });
  const [erro, setErro] = useState('');
  const [progresso, setProgresso] = useState('');
  const muda = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));

  const enviar = async (e) => {
    e.preventDefault();
    if (!arquivos.length) return setErro('Escolha ou tire pelo menos uma foto');
    setErro('');
    try {
      for (let i = 0; i < arquivos.length; i++) {
        setProgresso(`Enviando ${i + 1} de ${arquivos.length}…`);
        const form = new FormData();
        Object.entries(f).forEach(([k, v]) => form.append(k, v));
        form.append('foto', arquivos[i]);
        await api(`/clientes/${clienteId}/fotos`, { method: 'POST', form });
      }
      aoSalvar();
    } catch (err) {
      setErro(err.message);
      setProgresso('');
    }
  };

  return (
    <Modal titulo="Adicionar fotos" aoFechar={aoFechar}>
      <form onSubmit={enviar} className="grade">
        <Campo rotulo="Fotos" largo dica="No celular, você pode tirar a foto na hora ou escolher da galeria">
          <input type="file" accept="image/*" multiple onChange={(e) => setArquivos([...e.target.files])} />
        </Campo>
        <Campo rotulo="Tipo">
          <select value={f.tipo} onChange={muda('tipo')}>
            {Object.entries(TIPOS_FOTO).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </Campo>
        <Campo rotulo="Data"><input type="date" value={f.data_foto} onChange={muda('data_foto')} /></Campo>
        <Campo rotulo="Procedimento">
          <input list="procs" value={f.procedimento} onChange={muda('procedimento')} placeholder="Ex.: Botox, Peeling" />
          <datalist id="procs">{procedimentos.map((p) => <option key={p} value={p} />)}</datalist>
        </Campo>
        <Campo rotulo="Região"><input value={f.regiao} onChange={muda('regiao')} placeholder="Ex.: Testa, Abdômen" /></Campo>
        <Campo rotulo="Observação" largo><input value={f.descricao} onChange={muda('descricao')} /></Campo>
        <Aviso>{erro}</Aviso>
        <Aviso tipo="info">{progresso}</Aviso>
        <div className="acoes-rodape campo-largo">
          <button type="button" className="btn" onClick={aoFechar}>Cancelar</button>
          <button className="btn btn-principal" disabled={!!progresso}>Enviar</button>
        </div>
      </form>
    </Modal>
  );
}
