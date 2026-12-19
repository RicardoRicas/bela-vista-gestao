import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { Aviso, Cabecalho, Campo, Modal } from '../components/ui.jsx';

export default function TermosModelos() {
  const [lista, setLista] = useState(null);
  const [editando, setEditando] = useState(null);
  const [erro, setErro] = useState('');
  const carregar = () => api('/termos/modelos?todos=1').then(setLista).catch((e) => setErro(e.message));
  useEffect(() => { carregar(); }, []);

  return (
    <>
      <Cabecalho titulo="Modelos de termo" sub="Alterar um modelo não muda os termos já assinados">
        <button className="btn btn-principal" onClick={() => setEditando({ titulo: '', conteudo: '', ativo: true })}>+ Modelo</button>
      </Cabecalho>
      <Aviso>{erro}</Aviso>
      <ul className="lista">
        {lista?.map((t) => (
          <li key={t.id} className={`lista-item${t.ativo ? '' : ' inativo'}`} onClick={() => setEditando(t)} style={{ cursor: 'pointer' }}>
            <div className="avatar">✎</div>
            <div className="lista-info"><strong>{t.titulo}</strong><span>{t.conteudo.slice(0, 90)}…</span></div>
            {!t.ativo && <small>inativo</small>}
          </li>
        ))}
      </ul>
      {editando && <Form inicial={editando} aoFechar={() => setEditando(null)} aoSalvar={() => { setEditando(null); carregar(); }} />}
    </>
  );
}

function Form({ inicial, aoFechar, aoSalvar }) {
  const [f, setF] = useState(inicial);
  const [erro, setErro] = useState('');
  const salvar = async (e) => {
    e.preventDefault();
    try {
      await api(inicial.id ? `/termos/modelos/${inicial.id}` : '/termos/modelos', { method: inicial.id ? 'PUT' : 'POST', body: f });
      aoSalvar();
    } catch (err) { setErro(err.message); }
  };
  return (
    <Modal titulo={inicial.id ? 'Editar modelo' : 'Novo modelo'} aoFechar={aoFechar} largo>
      <form onSubmit={salvar}>
        <Campo rotulo="Título"><input value={f.titulo} onChange={(e) => setF({ ...f, titulo: e.target.value })} required /></Campo>
        <Campo rotulo="Texto do termo"><textarea rows={16} value={f.conteudo} onChange={(e) => setF({ ...f, conteudo: e.target.value })} required /></Campo>
        {inicial.id && <label className="check"><input type="checkbox" checked={f.ativo} onChange={(e) => setF({ ...f, ativo: e.target.checked })} /><span>Disponível para assinatura</span></label>}
        <Aviso>{erro}</Aviso>
        <div className="acoes-rodape">
          <button type="button" className="btn" onClick={aoFechar}>Cancelar</button>
          <button className="btn btn-principal">Salvar</button>
        </div>
      </form>
    </Modal>
  );
}
