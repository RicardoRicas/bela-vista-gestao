import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useSessao } from '../App.jsx';
import { Aviso, Cabecalho, Vazio } from '../components/ui.jsx';
import { ORIGENS, data, telefone } from '../lib/formato.js';

export default function Clientes() {
  const { usuario } = useSessao();
  const parceiro = usuario.perfil === 'PARCEIRO';
  const navegar = useNavigate();
  const [busca, setBusca] = useState('');
  const [pagina, setPagina] = useState(1);
  const [res, setRes] = useState(null);
  const [erro, setErro] = useState('');

  useEffect(() => {
    const t = setTimeout(() => {
      api(`/clientes?busca=${encodeURIComponent(busca)}&pagina=${pagina}`).then(setRes).catch((e) => setErro(e.message));
    }, busca ? 250 : 0);
    return () => clearTimeout(t);
  }, [busca, pagina]);

  const paginas = res ? Math.max(1, Math.ceil(res.total / 30)) : 1;

  return (
    <>
      <Cabecalho titulo={parceiro ? 'Minhas indicações' : 'Clientes'} sub={res ? `${res.total} ${res.total === 1 ? 'cadastro' : 'cadastros'}` : ''}>
        <Link className="btn btn-principal" to="/clientes/nova">{parceiro ? '+ Indicar cliente' : '+ Nova cliente'}</Link>
      </Cabecalho>
      <input className="busca" type="search" placeholder="Buscar por nome, CPF ou telefone"
        value={busca} onChange={(e) => { setBusca(e.target.value); setPagina(1); }} />
      <Aviso>{erro}</Aviso>
      {res && res.itens.length === 0 && (
        <Vazio>{busca ? 'Nenhuma cliente encontrada para essa busca.' : 'Nenhuma cliente cadastrada ainda.'}</Vazio>
      )}
      <ul className="lista">
        {res?.itens.map((c) => (
          <li key={c.id} className="lista-item" onClick={() => !parceiro && navegar(`/clientes/${c.id}`)}
            style={{ cursor: parceiro ? 'default' : 'pointer' }}>
            <div className="avatar">{c.nome.trim()[0]?.toUpperCase()}</div>
            <div className="lista-info">
              <strong>{c.nome}</strong>
              <span>{telefone(c.whatsapp || c.telefone) || 'sem telefone'}
                {c.origem && ` · ${c.origem === 'PARCEIRO' && c.parceiro_nome ? c.parceiro_nome : ORIGENS[c.origem]}`}</span>
            </div>
            <div className="lista-lado">
              {!parceiro && !c.tem_consentimento && <span className="selo selo-alerta">sem LGPD</span>}
              <small>{data(c.criado_em)}</small>
            </div>
          </li>
        ))}
      </ul>
      {paginas > 1 && (
        <div className="paginacao">
          <button className="btn" disabled={pagina <= 1} onClick={() => setPagina(pagina - 1)}>‹ Anterior</button>
          <span>{pagina} de {paginas}</span>
          <button className="btn" disabled={pagina >= paginas} onClick={() => setPagina(pagina + 1)}>Próxima ›</button>
        </div>
      )}
    </>
  );
}
