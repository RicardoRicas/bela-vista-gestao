import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useSessao } from '../App.jsx';
import { Aviso } from '../components/ui.jsx';
import { ORIGENS, cpf, data, dataHora, idade, linkWhatsapp, telefone } from '../lib/formato.js';
import AbaAnamnese from './cliente/AbaAnamnese.jsx';
import AbaFotos from './cliente/AbaFotos.jsx';
import AbaTermos from './cliente/AbaTermos.jsx';
import AbaAgenda from './cliente/AbaAgenda.jsx';
import AbaPacotes from './cliente/AbaPacotes.jsx';
import AbaFinanceiro from './cliente/AbaFinanceiro.jsx';

export default function ClienteDetalhe() {
  const { id } = useParams();
  const { pode } = useSessao();
  const [c, setC] = useState(null);
  const [erro, setErro] = useState('');
  const [aba, setAba] = useState('dados');
  const saude = pode('saude.ver');

  const carregar = () => api(`/clientes/${id}`).then(setC).catch((e) => setErro(e.message));
  useEffect(() => { carregar(); }, [id]);

  if (erro) return <Aviso>{erro}</Aviso>;
  if (!c) return <p className="carregando">Carregando…</p>;

  const zap = linkWhatsapp(c.whatsapp || c.telefone);
  const anos = idade(c.data_nascimento);
  const abas = [
    ['dados', 'Dados'],
    ...(pode('agenda.ver') ? [['agenda', 'Agenda']] : []),
    ...(pode('pacotes.ver') ? [['pacotes', 'Pacotes']] : []),
    ...(pode('vendas.registrar') ? [['financeiro', 'Financeiro']] : []),
    ...(saude ? [
      ['anamnese', `Anamnese${c.total_anamneses ? ` (${c.total_anamneses})` : ''}`],
      ['fotos', `Fotos${c.total_fotos ? ` (${c.total_fotos})` : ''}`],
      ['termos', `Termos${c.total_termos ? ` (${c.total_termos})` : ''}`],
    ] : []),
  ];

  return (
    <>
      <Link to="/clientes" className="voltar">‹ Clientes</Link>
      <header className="ficha-topo">
        <div className="avatar avatar-grande">{c.nome.trim()[0]?.toUpperCase()}</div>
        <div className="ficha-titulo">
          <h1>{c.nome}</h1>
          <p className="sub">
            {anos !== null && `${anos} anos · `}
            {c.origem === 'PARCEIRO' && c.parceiro_nome ? `Indicada por ${c.parceiro_nome}` : ORIGENS[c.origem]}
            {' · '}cliente desde {data(c.criado_em)}
          </p>
          {!c.consentimento_lgpd_em && <span className="selo selo-alerta">Sem consentimento LGPD registrado</span>}
        </div>
        <div className="cabecalho-acoes">
          {zap && <a className="btn btn-zap" href={zap} target="_blank" rel="noreferrer">WhatsApp</a>}
          {pode('clientes.editar') && <Link className="btn" to={`/clientes/${id}/editar`}>Editar</Link>}
        </div>
      </header>

      <div className="abas" role="tablist">
        {abas.map(([k, r]) => (
          <button key={k} role="tab" aria-selected={aba === k} className={`aba${aba === k ? ' ativa' : ''}`} onClick={() => setAba(k)}>{r}</button>
        ))}
      </div>

      {aba === 'dados' && (
        <section className="painel">
          <dl className="dados">
            <Dado r="WhatsApp" v={telefone(c.whatsapp)} />
            <Dado r="Telefone" v={telefone(c.telefone)} />
            <Dado r="CPF" v={cpf(c.cpf)} />
            <Dado r="Nascimento" v={data(c.data_nascimento)} />
            <Dado r="E-mail" v={c.email} />
            <Dado r="Instagram" v={c.instagram} />
            <Dado r="Profissão" v={c.profissao} />
            <Dado r="Endereço" v={[c.endereco, c.cidade, c.cep].filter(Boolean).join(' · ')} />
            <Dado r="Vendedora" v={c.vendedora_nome} />
            <Dado r="Promoções" v={c.aceita_marketing ? 'Aceita receber' : 'Não aceita'} />
            <Dado r="LGPD" v={c.consentimento_lgpd_em ? `Consentimento em ${dataHora(c.consentimento_lgpd_em)}` : 'Não registrado'} />
          </dl>
          {c.observacoes && <div className="observacoes"><strong>Observações</strong><p>{c.observacoes}</p></div>}
        </section>
      )}
      {aba === 'agenda' && <AbaAgenda cliente={c} />}
      {aba === 'pacotes' && <AbaPacotes cliente={c} />}
      {aba === 'financeiro' && <AbaFinanceiro cliente={c} />}
      {aba === 'anamnese' && <AbaAnamnese clienteId={id} aoMudar={carregar} />}
      {aba === 'fotos' && <AbaFotos clienteId={id} aoMudar={carregar} />}
      {aba === 'termos' && <AbaTermos cliente={c} aoMudar={carregar} />}
    </>
  );
}

function Dado({ r, v }) {
  return <div className="dado"><dt>{r}</dt><dd>{v || '—'}</dd></div>;
}
