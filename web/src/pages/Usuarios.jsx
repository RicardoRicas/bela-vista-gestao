import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { useSessao } from '../App.jsx';
import { Aviso, Cabecalho, Campo, Modal } from '../components/ui.jsx';
import { PERFIS, dataHora } from '../lib/formato.js';

const VAZIO = { nome: '', email: '', perfil: 'PROFISSIONAL', parceiro_id: '', acesso_ate: '', senha: '', ativo: true, atende: true, cor: '#b8976a' };

// datetime-local trabalha no horário local, sem fuso
const paraLocal = (iso) => {
  if (!iso) return '';
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};
const fimDoDia = () => { const d = new Date(); d.setHours(23, 59, 0, 0); return paraLocal(d.toISOString()); };

export default function Usuarios() {
  const { usuario } = useSessao();
  const [lista, setLista] = useState(null);
  const [parceiros, setParceiros] = useState([]);
  const [editando, setEditando] = useState(null);
  const [erro, setErro] = useState('');
  const carregar = () => api('/usuarios').then(setLista).catch((e) => setErro(e.message));
  useEffect(() => { carregar(); api('/parceiros').then(setParceiros); }, []);

  const status = (u) => {
    if (!u.ativo) return <span className="selo">desativado</span>;
    if (u.acesso_ate) {
      const venceu = new Date(u.acesso_ate) < new Date();
      return <span className={`selo ${venceu ? '' : 'selo-alerta'}`}>{venceu ? 'acesso vencido' : `até ${dataHora(u.acesso_ate)}`}</span>;
    }
    return null;
  };

  return (
    <>
      <Cabecalho titulo="Equipe e acessos" sub="Biomédicas de campanha podem ter acesso só por um dia">
        <button className="btn btn-principal" onClick={() => setEditando(VAZIO)}>+ Usuário</button>
      </Cabecalho>
      <Aviso>{erro}</Aviso>
      <ul className="lista">
        {lista?.map((u) => (
          <li key={u.id} className={`lista-item${u.ativo ? '' : ' inativo'}`} onClick={() => setEditando({ ...u, senha: '' })} style={{ cursor: 'pointer' }}>
            <div className="avatar">{u.nome[0]?.toUpperCase()}</div>
            <div className="lista-info">
              <strong>{u.nome}{u.id === usuario.id && ' (você)'}</strong>
              <span>{PERFIS[u.perfil]}{u.perfil === 'PARCEIRO' && ` · ${parceiros.find((p) => p.id === u.parceiro_id)?.nome || ''}`} · {u.email}</span>
            </div>
            <div className="lista-lado">{status(u)}<small>{u.ultimo_login ? `último acesso ${dataHora(u.ultimo_login)}` : 'nunca entrou'}</small></div>
          </li>
        ))}
      </ul>
      {editando && <FormUsuario inicial={editando} parceiros={parceiros} aoFechar={() => setEditando(null)}
        aoSalvar={() => { setEditando(null); carregar(); }} />}
    </>
  );
}

function FormUsuario({ inicial, parceiros, aoFechar, aoSalvar }) {
  const [f, setF] = useState({ ...VAZIO, ...inicial, acesso_ate: paraLocal(inicial.acesso_ate), parceiro_id: inicial.parceiro_id || '' });
  const [temporario, setTemporario] = useState(!!inicial.acesso_ate);
  const [erro, setErro] = useState('');
  const muda = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));

  const salvar = async (e) => {
    e.preventDefault();
    const corpo = { ...f, comissao_pct: f.comissao_pct === '' || f.comissao_pct === undefined ? undefined : Number(f.comissao_pct), atende: ['ADMIN', 'PROFISSIONAL'].includes(f.perfil) && !!f.atende, acesso_ate: temporario && f.acesso_ate ? new Date(f.acesso_ate).toISOString() : null };
    try {
      await api(inicial.id ? `/usuarios/${inicial.id}` : '/usuarios', { method: inicial.id ? 'PUT' : 'POST', body: corpo });
      aoSalvar();
    } catch (err) { setErro(err.message); }
  };

  return (
    <Modal titulo={inicial.id ? 'Editar usuário' : 'Novo usuário'} aoFechar={aoFechar}>
      <form onSubmit={salvar} className="grade">
        <Campo rotulo="Nome *" largo><input value={f.nome} onChange={muda('nome')} required /></Campo>
        <Campo rotulo="E-mail (login) *"><input type="email" value={f.email} onChange={muda('email')} required /></Campo>
        <Campo rotulo="Perfil">
          <select value={f.perfil} onChange={muda('perfil')}>
            {Object.entries(PERFIS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </Campo>
        {f.perfil === 'PARCEIRO' && (
          <Campo rotulo="Salão *" largo>
            <select value={f.parceiro_id} onChange={muda('parceiro_id')} required>
              <option value="">Escolha…</option>
              {parceiros.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
            </select>
          </Campo>
        )}
        <div className="campo-largo perfil-explica">{EXPLICA[f.perfil]}</div>
        {['ADMIN', 'PROFISSIONAL'].includes(f.perfil) && (
          <div className="campo-largo linha atende-linha">
            <label className="check"><input type="checkbox" checked={!!f.atende} onChange={muda('atende')} /><span>Atende na agenda</span></label>
            {f.atende && <label className="cor-campo">Cor <input type="color" value={f.cor} onChange={muda('cor')} /></label>}
          </div>
        )}
        {f.perfil === 'VENDEDORA' && (
          <Campo rotulo="Comissão padrão (%)" dica="Sugerida em cada venda; pode ser ajustada venda a venda">
            <input type="number" min="0" max="100" step="0.5" value={f.comissao_pct ?? 15} onChange={muda('comissao_pct')} />
          </Campo>
        )}
        <Campo rotulo={inicial.id ? 'Nova senha (deixe vazio para manter)' : 'Senha inicial *'} largo dica="Mínimo de 8 caracteres">
          <input type="password" autoComplete="new-password" value={f.senha} onChange={muda('senha')} required={!inicial.id} minLength={8} />
        </Campo>
        <label className="check campo-largo">
          <input type="checkbox" checked={temporario} onChange={(e) => { setTemporario(e.target.checked); if (e.target.checked && !f.acesso_ate) setF((x) => ({ ...x, acesso_ate: fimDoDia() })); }} />
          <span>Acesso temporário (ex.: biomédica em dia de campanha)</span>
        </label>
        {temporario && (
          <Campo rotulo="Acesso válido até" largo>
            <div className="linha">
              <input type="datetime-local" value={f.acesso_ate} onChange={muda('acesso_ate')} required />
              <button type="button" className="btn" onClick={() => setF((x) => ({ ...x, acesso_ate: fimDoDia() }))}>Só hoje</button>
            </div>
          </Campo>
        )}
        {inicial.id && <label className="check campo-largo"><input type="checkbox" checked={f.ativo} onChange={muda('ativo')} /><span>Usuário ativo</span></label>}
        <Aviso>{erro}</Aviso>
        <div className="acoes-rodape campo-largo">
          <button type="button" className="btn" onClick={aoFechar}>Cancelar</button>
          <button className="btn btn-principal">Salvar</button>
        </div>
      </form>
    </Modal>
  );
}

const EXPLICA = {
  ADMIN: 'Acesso total: clientes, saúde, equipe, parceiros, termos e registro de acessos.',
  PROFISSIONAL: 'Vê e edita clientes, anamnese, fotos e termos. Não mexe em equipe nem parceiros.',
  VENDEDORA: 'Agenda, cadastra clientes, vende pacotes e cobra. Vê as próprias comissões. Não vê anamnese, fotos, termos nem o caixa.',
  PARCEIRO: 'Só cadastra indicações e vê nome e telefone das clientes que o próprio salão indicou.',
};
