import { NavLink, Outlet } from 'react-router-dom';
import { useSessao } from '../App.jsx';
import { PERFIS } from '../lib/formato.js';

export default function Layout() {
  const { usuario, pode, sair } = useSessao();
  const itens = [
    { para: '/', rotulo: usuario.perfil === 'PARCEIRO' ? 'Indicações' : 'Clientes', icone: '◎', fim: true },
    pode('parceiros.ver') && { para: '/parceiros', rotulo: 'Parceiros', icone: '✦' },
    pode('usuarios.gerenciar') && { para: '/usuarios', rotulo: 'Equipe', icone: '♢' },
    pode('termos.gerenciar') && { para: '/termos', rotulo: 'Termos', icone: '✎' },
    pode('auditoria.ver') && { para: '/auditoria', rotulo: 'Acessos', icone: '⌕' },
    { para: '/conta', rotulo: 'Conta', icone: '○' },
  ].filter(Boolean);

  return (
    <div className="app">
      <aside className="lateral">
        <div className="marca">
          <span className="marca-nome">Bela Vista</span>
          <span className="marca-sub">Estética · Gestão</span>
        </div>
        <nav>
          {itens.map((i) => (
            <NavLink key={i.para} to={i.para} end={i.fim} className="nav-item">
              <span className="nav-icone">{i.icone}</span>{i.rotulo}
            </NavLink>
          ))}
        </nav>
        <div className="lateral-rodape">
          <div className="quem">{usuario.nome}<small>{PERFIS[usuario.perfil]}</small></div>
          <button className="btn-link" onClick={sair}>Sair</button>
        </div>
      </aside>
      <main className="conteudo"><Outlet /></main>
      <nav className="barra-inferior">
        {itens.slice(0, 5).map((i) => (
          <NavLink key={i.para} to={i.para} end={i.fim} className="barra-item">
            <span>{i.icone}</span><small>{i.rotulo}</small>
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
