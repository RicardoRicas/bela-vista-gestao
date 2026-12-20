import { NavLink, Outlet } from 'react-router-dom';
import { useSessao } from '../App.jsx';
import { PERFIS } from '../lib/formato.js';

export default function Layout() {
  const { usuario, pode, sair } = useSessao();
  const itens = [
    pode('agenda.ver') && { para: '/agenda', rotulo: 'Agenda', icone: '◷', fim: true },
    { para: pode('agenda.ver') ? '/clientes' : '/', rotulo: usuario.perfil === 'PARCEIRO' ? 'Indicações' : 'Clientes', icone: '◎', fim: !pode('agenda.ver') },
    pode('pacotes.ver') && { para: '/pacotes', rotulo: 'Pacotes', icone: '❖' },
    pode('financeiro.ver') && { para: '/financeiro', rotulo: 'Financeiro', icone: '◈' },
    pode('comissoes.proprias') && !pode('financeiro.ver') && { para: '/comissoes', rotulo: 'Comissões', icone: '◈' },
    pode('parceiros.ver') && { para: '/parceiros', rotulo: 'Parceiros', icone: '✦' },
    pode('usuarios.gerenciar') && { para: '/usuarios', rotulo: 'Equipe', icone: '♢' },
    pode('termos.gerenciar') && { para: '/termos', rotulo: 'Termos', icone: '✎' },
    pode('auditoria.ver') && { para: '/auditoria', rotulo: 'Acessos', icone: '⌕' },
    pode('agenda.configurar') && { para: '/agenda/configurar', rotulo: 'Config. agenda', icone: '⚙' },
    { para: '/conta', rotulo: 'Conta', icone: '○' },
  ].filter(Boolean);
  // Celular: 3 atalhos principais + "Mais" (Conta reúne o restante)
  const principais = itens.filter((i) => i.para !== '/conta').slice(0, 3);
  const barra = [...principais, { para: '/conta', rotulo: itens.length > 4 ? 'Mais' : 'Conta', icone: itens.length > 4 ? '☰' : '○' }];

  return (
    <div className="app">
      <aside className="lateral">
        <div className="marca">
          <img src="/logo.png" alt="Estética Bela Vista" className="marca-logo" />
          <span className="marca-sub">Gestão</span>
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
        {barra.map((i) => (
          <NavLink key={i.para} to={i.para} end={i.fim} className="barra-item">
            <span>{i.icone}</span><small>{i.rotulo}</small>
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
