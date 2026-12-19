import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { useSessao } from '../App.jsx';
import { Aviso, Cabecalho, Campo, Modal, Vazio } from '../components/ui.jsx';
import { telefone } from '../lib/formato.js';

const VAZIO = { nome: '', responsavel: '', telefone: '', email: '', comissao_pct: 0, observacoes: '', ativo: true };

export default function Parceiros() {
  const { pode } = useSessao();
  const [lista, setLista] = useState(null);
  const [editando, setEditando] = useState(null);
  const [erro, setErro] = useState('');
  const carregar = () => api('/parceiros').then(setLista).catch((e) => setErro(e.message));
  useEffect(() => { carregar(); }, []);

  return (
    <>
      <Cabecalho titulo="Salões parceiros" sub="Parceiros que indicam clientes para a clínica">
        {pode('parceiros.gerenciar') && <button className="btn btn-principal" onClick={() => setEditando(VAZIO)}>+ Parceiro</button>}
      </Cabecalho>
      <Aviso>{erro}</Aviso>
      {lista && !lista.length && <Vazio>Nenhum parceiro cadastrado.</Vazio>}
      <ul className="lista">
        {lista?.map((p) => (
          <li key={p.id} className={`lista-item${p.ativo ? '' : ' inativo'}`}
            onClick={() => pode('parceiros.gerenciar') && setEditando(p)} style={{ cursor: pode('parceiros.gerenciar') ? 'pointer' : 'default' }}>
            <div className="avatar">✦</div>
            <div className="lista-info">
              <strong>{p.nome}</strong>
              <span>{[p.responsavel, telefone(p.telefone)].filter(Boolean).join(' · ') || 'sem contato'}</span>
            </div>
            <div className="lista-lado">
              <span className="selo">{p.total_indicacoes} indicações</span>
              {Number(p.comissao_pct) > 0 && <small>{Number(p.comissao_pct)}% comissão</small>}
              {!p.ativo && <small>inativo</small>}
            </div>
          </li>
        ))}
      </ul>
      {editando && <FormParceiro inicial={editando} aoFechar={() => setEditando(null)} aoSalvar={() => { setEditando(null); carregar(); }} />}
    </>
  );
}

function FormParceiro({ inicial, aoFechar, aoSalvar }) {
  const [f, setF] = useState({ ...VAZIO, ...inicial });
  const [erro, setErro] = useState('');
  const muda = (k, fmt) => (e) => {
    const v = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
    setF((x) => ({ ...x, [k]: fmt ? fmt(v) : v }));
  };
  const salvar = async (e) => {
    e.preventDefault();
    try {
      await api(inicial.id ? `/parceiros/${inicial.id}` : '/parceiros', { method: inicial.id ? 'PUT' : 'POST', body: f });
      aoSalvar();
    } catch (err) { setErro(err.message); }
  };
  return (
    <Modal titulo={inicial.id ? 'Editar parceiro' : 'Novo parceiro'} aoFechar={aoFechar}>
      <form onSubmit={salvar} className="grade">
        <Campo rotulo="Nome do salão *" largo><input value={f.nome} onChange={muda('nome')} required /></Campo>
        <Campo rotulo="Responsável"><input value={f.responsavel || ''} onChange={muda('responsavel')} /></Campo>
        <Campo rotulo="Telefone"><input inputMode="tel" value={f.telefone || ''} onChange={muda('telefone', telefone)} /></Campo>
        <Campo rotulo="E-mail"><input type="email" value={f.email || ''} onChange={muda('email')} /></Campo>
        <Campo rotulo="Comissão (%)" dica="Usada no financeiro (fase 4)"><input type="number" min="0" max="100" step="0.5" value={f.comissao_pct} onChange={muda('comissao_pct')} /></Campo>
        <Campo rotulo="Observações" largo><textarea rows={2} value={f.observacoes || ''} onChange={muda('observacoes')} /></Campo>
        {inicial.id && <label className="check campo-largo"><input type="checkbox" checked={f.ativo} onChange={muda('ativo')} /><span>Parceria ativa</span></label>}
        <Aviso>{erro}</Aviso>
        <div className="acoes-rodape campo-largo">
          <button type="button" className="btn" onClick={aoFechar}>Cancelar</button>
          <button className="btn btn-principal">Salvar</button>
        </div>
      </form>
    </Modal>
  );
}
