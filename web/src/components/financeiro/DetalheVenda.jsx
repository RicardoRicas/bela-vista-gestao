import { useState } from 'react';
import { api } from '../../lib/api.js';
import { useSessao } from '../../App.jsx';
import { Aviso, Campo, Modal } from '../ui.jsx';
import CamposPagamento, { pagamentoVazio, paraApi } from './CamposPagamento.jsx';
import { formaTexto, reais } from '../../lib/financeiro.js';
import { data, dataHora } from '../../lib/formato.js';

export default function DetalheVenda({ venda, aoFechar, aoMudar }) {
  const { pode } = useSessao();
  const admin = pode('financeiro.gerenciar');
  const [v, setV] = useState(venda);
  const [modo, setModo] = useState(null);
  const [pag, setPag] = useState(pagamentoVazio(venda.saldo));
  const [aj, setAj] = useState({ vendedora_id: venda.vendedora_id || '', vendedora_pct: venda.vendedora_pct, parceiro_pct: venda.parceiro_pct, desconto: venda.desconto, observacoes: venda.observacoes || '' });
  const [motivo, setMotivo] = useState('');
  const [erro, setErro] = useState('');
  const atualizar = (nv) => { setV(nv); setModo(null); setErro(''); aoMudar(); };
  const rodar = async (fn) => { setErro(''); try { atualizar(await fn()); } catch (e) { setErro(e.message); } };

  const receber = (e) => { e.preventDefault(); rodar(() => api(`/vendas/${v.id}/pagamentos`, { method: 'POST', body: paraApi(pag) })); };
  const ajustar = (e) => {
    e.preventDefault();
    rodar(() => api(`/vendas/${v.id}`, { method: 'PATCH', body: { ...aj, vendedora_id: aj.vendedora_id || null, desconto: Number(aj.desconto || 0) } }));
  };
  const estornar = (p) => {
    const m = prompt(`Estornar ${formaTexto(p)} de ${reais(p.valor)}? Informe o motivo:`);
    if (m && m.trim().length >= 2) rodar(() => api(`/pagamentos/${p.id}?motivo=${encodeURIComponent(m.trim())}`, { method: 'DELETE' }));
  };
  const cancelar = (e) => { e.preventDefault(); rodar(() => api(`/vendas/${v.id}/cancelar`, { method: 'PATCH', body: { motivo } })); };

  const cancelada = v.status === 'CANCELADA';
  return (
    <Modal titulo={v.descricao} aoFechar={aoFechar}>
      {cancelada && <Aviso>Venda cancelada: {v.motivo_cancelamento}</Aviso>}
      <dl className="dados venda-dados">
        <div className="dado"><dt>Cliente</dt><dd>{v.cliente_nome}</dd></div>
        <div className="dado"><dt>Data</dt><dd>{data(v.data)}</dd></div>
        <div className="dado"><dt>Valor</dt><dd>{reais(v.valor_bruto)}{v.desconto > 0 && ` − ${reais(v.desconto)} desconto`}</dd></div>
        <div className="dado"><dt>Total</dt><dd><strong>{reais(v.valor_total)}</strong></dd></div>
        <div className="dado"><dt>Recebido</dt><dd>{reais(v.recebido)}</dd></div>
        <div className="dado"><dt>Em aberto</dt><dd className={v.saldo > 0 ? 'texto-alerta' : ''}>{reais(v.saldo)}</dd></div>
        {v.vendedora_nome && <div className="dado"><dt>Vendedora</dt><dd>{v.vendedora_nome} · {v.vendedora_pct}% = {reais(v.comissao_vendedora)}</dd></div>}
        {v.parceiro_nome && admin && <div className="dado"><dt>Salão</dt><dd>{v.parceiro_nome} · {v.parceiro_pct}% = {reais(v.comissao_parceiro)}</dd></div>}
      </dl>

      <h4>Pagamentos</h4>
      {!v.pagamentos.length && <p className="sub">Nenhum pagamento ainda.</p>}
      <ul className="lista">
        {v.pagamentos.map((p) => (
          <li key={p.id} className="lista-item">
            <div className="lista-info"><strong>{formaTexto(p)} · {reais(p.valor)}</strong><span>{dataHora(p.recebido_em)}</span></div>
            {admin && <button className="btn-link texto-erro" onClick={() => estornar(p)}>Estornar</button>}
          </li>
        ))}
      </ul>
      <Aviso>{erro}</Aviso>

      {modo === 'receber' && (
        <form onSubmit={receber} className="grade painel-interno">
          <CamposPagamento valor={pag} setValor={setPag} max={v.saldo} />
          <div className="acoes-rodape campo-largo"><button type="button" className="btn" onClick={() => setModo(null)}>Voltar</button><button className="btn btn-principal">Confirmar recebimento</button></div>
        </form>
      )}
      {modo === 'ajustar' && (
        <form onSubmit={ajustar} className="grade painel-interno">
          <Campo rotulo="Comissão da vendedora (%)"><input type="number" min="0" max="100" step="0.5" value={aj.vendedora_pct} onChange={(e) => setAj({ ...aj, vendedora_pct: e.target.value })} disabled={!aj.vendedora_id} /></Campo>
          {v.parceiro_id && <Campo rotulo="Comissão do salão (%)"><input type="number" min="0" max="100" step="0.5" value={aj.parceiro_pct} onChange={(e) => setAj({ ...aj, parceiro_pct: e.target.value })} /></Campo>}
          <Campo rotulo="Desconto (R$)"><input type="number" min="0" step="0.01" value={aj.desconto} onChange={(e) => setAj({ ...aj, desconto: e.target.value })} /></Campo>
          <Campo rotulo="Observações" largo><input value={aj.observacoes} onChange={(e) => setAj({ ...aj, observacoes: e.target.value })} /></Campo>
          <div className="acoes-rodape campo-largo"><button type="button" className="btn" onClick={() => setModo(null)}>Voltar</button><button className="btn btn-principal">Salvar ajuste</button></div>
        </form>
      )}
      {modo === 'cancelar' && (
        <form onSubmit={cancelar} className="painel-interno">
          <Campo rotulo="Motivo do cancelamento"><input value={motivo} onChange={(e) => setMotivo(e.target.value)} required autoFocus /></Campo>
          <div className="acoes-rodape"><button type="button" className="btn" onClick={() => setModo(null)}>Voltar</button><button className="btn btn-perigo">Cancelar venda</button></div>
        </form>
      )}
      {!modo && !cancelada && (
        <div className="acoes-rodape">
          {admin && v.recebido === 0 && <button className="btn btn-perigo" onClick={() => setModo('cancelar')}>Cancelar venda</button>}
          {admin && <button className="btn" onClick={() => setModo('ajustar')}>Ajustar comissão/desconto</button>}
          {v.saldo > 0 && <button className="btn btn-principal" onClick={() => { setPag(pagamentoVazio(v.saldo)); setModo('receber'); }}>Receber</button>}
        </div>
      )}
    </Modal>
  );
}
