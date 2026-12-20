import { useState } from 'react';
import { useSessao } from '../../App.jsx';
import NovaVenda from '../financeiro/NovaVenda.jsx';
import { Link } from 'react-router-dom';
import { api } from '../../lib/api.js';
import { Aviso, Modal } from '../ui.jsx';
import { linkWhatsapp, telefone } from '../../lib/formato.js';
import { STATUS, diaLongo, diaISO, hojeISO, hora } from '../../lib/tempo.js';

export default function DetalheAgendamento({ ag, aoFechar, aoMudar, aoRemarcar }) {
  const { pode } = useSessao();
  const [cobrando, setCobrando] = useState(false);
  const [erro, setErro] = useState('');
  const [cancelando, setCancelando] = useState(false);
  const [motivo, setMotivo] = useState('');
  const encerrado = ['ATENDIDO', 'CANCELADO'].includes(ag.status);
  const futuro = diaISO(ag.inicio) > hojeISO();

  const mudar = async (status) => {
    setErro('');
    try {
      const r = await api(`/agenda/${ag.id}/status`, { method: 'PATCH', body: { status, motivo_cancelamento: motivo } });
      aoMudar(r);
    } catch (e) { setErro(e.message); }
  };

  const dia = diaLongo(diaISO(ag.inicio));
  const primeiroNome = ag.cliente_nome.split(' ')[0];
  const oque = ag.procedimento_nome ? ` de ${ag.procedimento_nome}` : '';
  const msg = `Olá, ${primeiroNome}! Aqui é da Estética Bela Vista. Passando para confirmar seu horário${oque} ${dia}, às ${hora(ag.inicio)}. Podemos confirmar? 💆‍♀️`;
  const zap = linkWhatsapp(ag.cliente_whatsapp || ag.cliente_telefone);

  return (
    <Modal titulo={ag.procedimento_nome || ag.titulo || 'Atendimento'} aoFechar={aoFechar}>
      <div className="detalhe-ag">
        <span className="selo" style={{ background: STATUS[ag.status].cor, color: '#fff' }}>{STATUS[ag.status].rotulo}</span>
        <p className="detalhe-quando"><strong>{dia}</strong><br />{hora(ag.inicio)} às {hora(ag.fim)}</p>
        <dl className="dados">
          <div className="dado"><dt>Cliente</dt><dd><Link to={`/clientes/${ag.cliente_id}`}>{ag.cliente_nome}</Link></dd></div>
          <div className="dado"><dt>WhatsApp</dt><dd>{telefone(ag.cliente_whatsapp || ag.cliente_telefone) || '—'}</dd></div>
          <div className="dado"><dt>Profissional</dt><dd>{ag.profissional_nome}</dd></div>
          <div className="dado"><dt>Sala</dt><dd>{ag.sala_nome || '—'}</dd></div>
          {ag.pacote_nome && <div className="dado"><dt>Pacote</dt><dd>{ag.pacote_nome}</dd></div>}
          {ag.sessao_id && <div className="dado"><dt>Sessão</dt><dd>Registrada{ag.pacote_nome ? ' e descontada do pacote' : ''}</dd></div>}
          {ag.venda_id && <div className="dado"><dt>Pagamento</dt><dd>Cobrado ✓</dd></div>}
          {ag.observacoes && <div className="dado campo-largo"><dt>Observações</dt><dd>{ag.observacoes}</dd></div>}
          {ag.motivo_cancelamento && <div className="dado"><dt>Motivo do cancelamento</dt><dd>{ag.motivo_cancelamento}</dd></div>}
        </dl>
      </div>

      {zap && !encerrado && (
        <a className="btn btn-zap btn-bloco" href={`${zap}?text=${encodeURIComponent(msg)}`} target="_blank" rel="noreferrer">
          Pedir confirmação no WhatsApp
        </a>
      )}

      {!ag.pacote_id && !ag.venda_id && ag.status !== 'CANCELADO' && pode('vendas.registrar') && (
        <button className="btn btn-bloco cobrar" onClick={() => setCobrando(true)}>Cobrar atendimento</button>
      )}
      {cobrando && (
        <NovaVenda cliente={{ id: ag.cliente_id, nome: ag.cliente_nome }}
          inicial={{ agendamento_id: ag.id, procedimento_id: ag.procedimento_id, descricao: ag.procedimento_nome || ag.titulo || '', valor: ag.procedimento_preco ?? '' }}
          aoFechar={() => setCobrando(false)} aoSalvar={() => { setCobrando(false); aoMudar({ ...ag, venda_id: 'novo' }); }} />
      )}
      <Aviso>{erro}</Aviso>
      {!cancelando ? (
        <>
          <div className="status-botoes">
            {(futuro ? ['CONFIRMADO'] : ['CONFIRMADO', 'CHEGOU', 'ATENDIDO', 'FALTOU']).filter((s) => s !== ag.status).map((s) => (
              <button key={s} className="btn" onClick={() => mudar(s)} style={{ borderColor: STATUS[s].cor, color: STATUS[s].cor }}>{STATUS[s].rotulo}</button>
            ))}
            {['FALTOU', 'CANCELADO'].includes(ag.status) && <button className="btn" onClick={() => mudar('AGENDADO')}>Reativar</button>}
          </div>
          <div className="acoes-rodape">
            {!encerrado && <button className="btn btn-perigo" onClick={() => setCancelando(true)}>Cancelar atendimento</button>}
            {!encerrado && <button className="btn btn-principal" onClick={aoRemarcar}>Remarcar</button>}
          </div>
        </>
      ) : (
        <div className="painel-interno">
          <label className="campo">
            <span className="campo-rotulo">Motivo do cancelamento</span>
            <input value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ex.: cliente pediu para remarcar" autoFocus />
          </label>
          <div className="acoes-rodape">
            <button className="btn" onClick={() => setCancelando(false)}>Voltar</button>
            <button className="btn btn-perigo" onClick={() => mudar('CANCELADO')}>Confirmar cancelamento</button>
          </div>
        </div>
      )}
    </Modal>
  );
}
