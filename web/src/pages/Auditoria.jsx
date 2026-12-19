import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api.js';
import { Aviso, Cabecalho } from '../components/ui.jsx';
import { dataHora } from '../lib/formato.js';

const ACOES = {
  'login': 'Entrou no sistema', 'login.falhou': 'Tentativa de login falhou', 'senha.alterada': 'Alterou a própria senha',
  'cliente.criado': 'Cadastrou cliente', 'cliente.alterado': 'Editou cliente', 'cliente.visualizado': 'Abriu ficha',
  'cliente.inativado': 'Inativou cliente', 'anamnese.criada': 'Preencheu anamnese', 'anamnese.visualizada': 'Viu anamnese',
  'foto.enviada': 'Enviou foto', 'foto.visualizada': 'Viu foto', 'foto.excluida': 'Excluiu foto',
  'termo.assinado': 'Coletou assinatura', 'termo.visualizado': 'Viu termo assinado',
  'usuario.criado': 'Criou usuário', 'usuario.alterado': 'Alterou usuário',
  'parceiro.criado': 'Cadastrou parceiro', 'parceiro.alterado': 'Alterou parceiro',
  'termo_modelo.criado': 'Criou modelo de termo', 'termo_modelo.alterado': 'Alterou modelo de termo',
};

export default function Auditoria() {
  const [lista, setLista] = useState(null);
  const [erro, setErro] = useState('');
  useEffect(() => { api('/auditoria').then(setLista).catch((e) => setErro(e.message)); }, []);

  return (
    <>
      <Cabecalho titulo="Registro de acessos" sub="Últimas 300 ações: quem viu ou alterou o quê (LGPD)" />
      <Aviso>{erro}</Aviso>
      <div className="tabela-rolagem">
        <table className="tabela">
          <thead><tr><th>Quando</th><th>Quem</th><th>Ação</th><th>Cliente</th></tr></thead>
          <tbody>
            {lista?.map((a) => (
              <tr key={a.id} className={a.acao === 'login.falhou' ? 'linha-alerta' : ''}>
                <td>{dataHora(a.criado_em)}</td>
                <td>{a.usuario_nome || a.detalhes?.email || '—'}</td>
                <td>{ACOES[a.acao] || a.acao}</td>
                <td>{a.cliente_nome ? <Link to={`/clientes/${a.entidade_id}`}>{a.cliente_nome}</Link> : ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
