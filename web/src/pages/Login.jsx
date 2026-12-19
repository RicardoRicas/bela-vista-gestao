import { useState } from 'react';
import { api } from '../lib/api.js';
import { useSessao } from '../App.jsx';
import { Aviso } from '../components/ui.jsx';

export default function Login() {
  const { entrar } = useSessao();
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);

  const enviar = async (e) => {
    e.preventDefault();
    setErro(''); setEnviando(true);
    try {
      await api('/auth/login', { method: 'POST', body: { email, senha } });
      await entrar();
    } catch (err) {
      setErro(err.message);
    } finally {
      setEnviando(false);
    }
  };

  return (
    <div className="login-tela">
      <form className="login-cartao" onSubmit={enviar}>
        <div className="marca marca-login">
          <img src="/logo.png" alt="Estética Bela Vista" className="marca-logo" />
          <span className="marca-sub">Gestão de clientes</span>
        </div>
        <label className="campo">
          <span className="campo-rotulo">E-mail</span>
          <input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus />
        </label>
        <label className="campo">
          <span className="campo-rotulo">Senha</span>
          <input type="password" autoComplete="current-password" value={senha} onChange={(e) => setSenha(e.target.value)} required />
        </label>
        <Aviso>{erro}</Aviso>
        <button className="btn btn-principal btn-bloco" disabled={enviando}>{enviando ? 'Entrando…' : 'Entrar'}</button>
      </form>
    </div>
  );
}
