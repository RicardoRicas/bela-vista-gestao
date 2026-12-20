import { createContext, useContext, useEffect, useState } from 'react';
import { Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import { api, quandoSessaoExpirar } from './lib/api.js';
import Layout from './components/Layout.jsx';
import Login from './pages/Login.jsx';
import Clientes from './pages/Clientes.jsx';
import ClienteForm from './pages/ClienteForm.jsx';
import ClienteDetalhe from './pages/ClienteDetalhe.jsx';
import Parceiros from './pages/Parceiros.jsx';
import Usuarios from './pages/Usuarios.jsx';
import TermosModelos from './pages/TermosModelos.jsx';
import Auditoria from './pages/Auditoria.jsx';
import MinhaConta from './pages/MinhaConta.jsx';
import TermoImpressao from './pages/TermoImpressao.jsx';
import Agenda from './pages/Agenda.jsx';
import AgendaConfig from './pages/AgendaConfig.jsx';
import Pacotes from './pages/Pacotes.jsx';
import Financeiro from './pages/Financeiro.jsx';

const Sessao = createContext(null);
export const useSessao = () => useContext(Sessao);

export default function App() {
  const [usuario, setUsuario] = useState(undefined);
  const navegar = useNavigate();

  useEffect(() => {
    quandoSessaoExpirar(() => { setUsuario(null); navegar('/login'); });
    api('/auth/eu').then(setUsuario).catch(() => setUsuario(null));
  }, []);

  const pode = (p) => !!usuario && (usuario.permissoes.includes('*') || usuario.permissoes.includes(p));
  const sair = async () => { await api('/auth/logout', { method: 'POST' }); setUsuario(null); navegar('/login'); };
  const entrar = async () => setUsuario(await api('/auth/eu'));

  if (usuario === undefined) return <div className="carregando-tela">Carregando…</div>;

  return (
    <Sessao.Provider value={{ usuario, pode, sair, entrar }}>
      <Routes>
        <Route path="/login" element={usuario ? <Navigate to="/" /> : <Login />} />
        {usuario ? (
          <>
            <Route path="/termos/assinados/:id/imprimir" element={<TermoImpressao />} />
            <Route element={<Layout />}>
              <Route path="/" element={pode('agenda.ver') ? <Navigate to="/agenda" replace /> : <Clientes />} />
              <Route path="/clientes" element={<Clientes />} />
              {pode('agenda.ver') && <Route path="/agenda" element={<Agenda />} />}
              {pode('agenda.configurar') && <Route path="/agenda/configurar" element={<AgendaConfig />} />}
              {pode('pacotes.ver') && <Route path="/pacotes" element={<Pacotes />} />}
              {pode('financeiro.ver') && <Route path="/financeiro" element={<Financeiro />} />}
              {pode('comissoes.proprias') && !pode('financeiro.ver') && <Route path="/comissoes" element={<Financeiro soComissoes />} />}
              <Route path="/clientes/nova" element={<ClienteForm />} />
              <Route path="/clientes/:id" element={<ClienteDetalhe />} />
              <Route path="/clientes/:id/editar" element={<ClienteForm />} />
              {pode('parceiros.ver') && <Route path="/parceiros" element={<Parceiros />} />}
              {pode('usuarios.gerenciar') && <Route path="/usuarios" element={<Usuarios />} />}
              {pode('termos.gerenciar') && <Route path="/termos" element={<TermosModelos />} />}
              {pode('auditoria.ver') && <Route path="/auditoria" element={<Auditoria />} />}
              <Route path="/conta" element={<MinhaConta />} />
              <Route path="*" element={<Navigate to="/" />} />
            </Route>
          </>
        ) : (
          <Route path="*" element={<Navigate to="/login" />} />
        )}
      </Routes>
    </Sessao.Provider>
  );
}
