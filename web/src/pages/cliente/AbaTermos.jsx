import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../lib/api.js';
import { useSessao } from '../../App.jsx';
import { Aviso, Campo, Modal, Vazio } from '../../components/ui.jsx';
import AssinaturaPad from '../../components/AssinaturaPad.jsx';
import { cpf, dataHora } from '../../lib/formato.js';

export default function AbaTermos({ cliente, aoMudar }) {
  const { pode } = useSessao();
  const [lista, setLista] = useState(null);
  const [assinando, setAssinando] = useState(false);
  const [erro, setErro] = useState('');

  const carregar = () => api(`/clientes/${cliente.id}/termos`).then(setLista).catch((e) => setErro(e.message));
  useEffect(() => { carregar(); }, [cliente.id]);

  if (!lista) return <p className="carregando">Carregando…</p>;

  return (
    <section className="painel">
      <div className="painel-topo">
        <h3>Termos assinados</h3>
        {pode('saude.editar') && <button className="btn btn-principal" onClick={() => setAssinando(true)}>Coletar assinatura</button>}
      </div>
      <Aviso>{erro}</Aviso>
      {!lista.length && <Vazio>Nenhum termo assinado ainda.</Vazio>}
      <ul className="lista">
        {lista.map((t) => (
          <li key={t.id} className="lista-item">
            <div className="lista-info">
              <strong>{t.titulo}</strong>
              <span>{t.procedimento ? `${t.procedimento} · ` : ''}{dataHora(t.assinado_em)} · registrado por {t.registrado_por_nome}</span>
            </div>
            <Link className="btn" to={`/termos/assinados/${t.id}/imprimir`} target="_blank">Ver / imprimir</Link>
          </li>
        ))}
      </ul>
      {assinando && <Assinar cliente={cliente} aoFechar={() => setAssinando(false)}
        aoSalvar={() => { setAssinando(false); carregar(); aoMudar(); }} />}
    </section>
  );
}

function Assinar({ cliente, aoFechar, aoSalvar }) {
  const [modelos, setModelos] = useState([]);
  const [modeloId, setModeloId] = useState('');
  const [procedimento, setProcedimento] = useState('');
  const [assinatura, setAssinatura] = useState(null);
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    api('/termos/modelos').then((l) => { setModelos(l); if (l[0]) setModeloId(l[0].id); });
  }, []);
  const modelo = modelos.find((m) => m.id === modeloId);

  const salvar = async () => {
    if (!assinatura) return setErro('Peça para a cliente assinar no quadro');
    setErro(''); setSalvando(true);
    try {
      await api(`/clientes/${cliente.id}/termos`, { method: 'POST', body: { modelo_id: modeloId, procedimento, assinatura_png: assinatura } });
      aoSalvar();
    } catch (e) {
      setErro(e.message);
    } finally {
      setSalvando(false);
    }
  };

  return (
    <Modal titulo="Coletar assinatura" aoFechar={aoFechar} largo>
      <div className="grade">
        <Campo rotulo="Termo">
          <select value={modeloId} onChange={(e) => setModeloId(e.target.value)}>
            {modelos.map((m) => <option key={m.id} value={m.id}>{m.titulo}</option>)}
          </select>
        </Campo>
        <Campo rotulo="Procedimento"><input value={procedimento} onChange={(e) => setProcedimento(e.target.value)} placeholder="Ex.: Toxina botulínica" /></Campo>
      </div>
      {modelo && <div className="termo-texto">{modelo.conteudo}</div>}
      <p className="termo-assinante">
        <strong>{cliente.nome}</strong>{cliente.cpf && ` · CPF ${cpf(cliente.cpf)}`}
      </p>
      <AssinaturaPad onChange={setAssinatura} />
      <Aviso>{erro}</Aviso>
      <div className="acoes-rodape">
        <button className="btn" onClick={aoFechar}>Cancelar</button>
        <button className="btn btn-principal" disabled={salvando || !modelo} onClick={salvar}>{salvando ? 'Salvando…' : 'Confirmar assinatura'}</button>
      </div>
    </Modal>
  );
}
