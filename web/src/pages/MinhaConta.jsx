import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useSessao } from '../App.jsx';
import { Aviso, Cabecalho, Campo } from '../components/ui.jsx';
import { PERFIS, dataHora } from '../lib/formato.js';

export default function MinhaConta() {
  const { usuario, sair, pode } = useSessao();
  const atalhos = [
    pode('financeiro.ver') && ['/financeiro', 'Financeiro e caixa'],
    pode('comissoes.proprias') && !pode('financeiro.ver') && ['/comissoes', 'Minhas comissões'],
    pode('pacotes.ver') && ['/pacotes', 'Pacotes e retornos'],
    pode('parceiros.ver') && ['/parceiros', 'Salões parceiros'],
    pode('usuarios.gerenciar') && ['/usuarios', 'Equipe e acessos'],
    pode('agenda.configurar') && ['/agenda/configurar', 'Configurar agenda'],
    pode('termos.gerenciar') && ['/termos', 'Modelos de termo'],
    pode('auditoria.ver') && ['/auditoria', 'Registro de acessos'],
  ].filter(Boolean);
  const [f, setF] = useState({ atual: '', nova: '', conf: '' });
  const [msg, setMsg] = useState({});

  const salvar = async (e) => {
    e.preventDefault();
    if (f.nova !== f.conf) return setMsg({ erro: 'A confirmação não confere com a nova senha' });
    try {
      await api('/auth/senha', { method: 'POST', body: { atual: f.atual, nova: f.nova } });
      setMsg({ ok: 'Senha alterada.' });
      setF({ atual: '', nova: '', conf: '' });
    } catch (err) { setMsg({ erro: err.message }); }
  };

  return (
    <>
      <Cabecalho titulo="Minha conta" sub={`${usuario.nome} · ${PERFIS[usuario.perfil]}`} />
      {atalhos.length > 0 && (
        <nav className="painel atalhos">
          {atalhos.map(([para, rot]) => <Link key={para} to={para} className="atalho">{rot}<span>›</span></Link>)}
        </nav>
      )}
      {usuario.acesso_ate && <Aviso tipo="info">Seu acesso é temporário e vale até {dataHora(usuario.acesso_ate)}.</Aviso>}
      <form className="painel" onSubmit={salvar}>
        <h3>Trocar senha</h3>
        <div className="grade">
          <Campo rotulo="Senha atual" largo><input type="password" autoComplete="current-password" value={f.atual} onChange={(e) => setF({ ...f, atual: e.target.value })} required /></Campo>
          <Campo rotulo="Nova senha"><input type="password" autoComplete="new-password" minLength={8} value={f.nova} onChange={(e) => setF({ ...f, nova: e.target.value })} required /></Campo>
          <Campo rotulo="Confirmar nova senha"><input type="password" autoComplete="new-password" value={f.conf} onChange={(e) => setF({ ...f, conf: e.target.value })} required /></Campo>
        </div>
        <Aviso>{msg.erro}</Aviso>
        <Aviso tipo="ok">{msg.ok}</Aviso>
        <div className="acoes-rodape"><button className="btn btn-principal">Salvar senha</button></div>
      </form>
      <button className="btn btn-bloco sair-celular" onClick={sair}>Sair do sistema</button>
    </>
  );
}
