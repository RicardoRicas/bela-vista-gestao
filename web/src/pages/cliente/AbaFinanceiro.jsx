import { useEffect, useState } from 'react';
import { api } from '../../lib/api.js';
import { Vazio } from '../../components/ui.jsx';
import NovaVenda from '../../components/financeiro/NovaVenda.jsx';
import DetalheVenda from '../../components/financeiro/DetalheVenda.jsx';
import { reais } from '../../lib/financeiro.js';
import { data } from '../../lib/formato.js';

export default function AbaFinanceiro({ cliente }) {
  const [vendas, setVendas] = useState(null);
  const [nova, setNova] = useState(false);
  const [aberta, setAberta] = useState(null);
  const carregar = () => api(`/clientes/${cliente.id}/vendas`).then(setVendas);
  useEffect(() => { carregar(); }, [cliente.id]);
  if (!vendas) return <p className="carregando">Carregando…</p>;
  const ativas = vendas.filter((v) => v.status === 'ATIVA');
  const total = ativas.reduce((s, v) => s + v.valor_total, 0);
  const aberto = ativas.reduce((s, v) => s + v.saldo, 0);
  return (
    <section className="painel">
      <div className="painel-topo">
        <h3>Compras e pagamentos</h3>
        <button className="btn btn-principal" onClick={() => setNova(true)}>+ Cobrar</button>
      </div>
      {ativas.length > 0 && (
        <div className="resumo-cliente">
          <div><small>Total comprado</small><strong>{reais(total)}</strong></div>
          <div><small>Em aberto</small><strong className={aberto > 0 ? 'texto-alerta' : ''}>{reais(aberto)}</strong></div>
        </div>
      )}
      {!vendas.length && <Vazio>Nenhuma compra registrada. Pacotes vendidos aparecem aqui automaticamente.</Vazio>}
      <ul className="lista">
        {vendas.map((v) => (
          <li key={v.id} className={`lista-item${v.status === 'CANCELADA' ? ' inativo' : ''}`} onClick={() => setAberta(v)} style={{ cursor: 'pointer' }}>
            <div className="lista-info">
              <strong>{v.descricao}</strong>
              <span>{data(v.data)}{v.vendedora_nome ? ` · ${v.vendedora_nome}` : ''}{v.status === 'CANCELADA' ? ' · cancelada' : ''}</span>
            </div>
            <div className="lista-lado">
              <strong>{reais(v.valor_total)}</strong>
              {v.status === 'ATIVA' && (v.saldo > 0 ? <span className="selo selo-alerta">falta {reais(v.saldo)}</span> : <span className="selo selo-depois">pago</span>)}
            </div>
          </li>
        ))}
      </ul>
      {nova && <NovaVenda cliente={cliente} aoFechar={() => setNova(false)} aoSalvar={() => { setNova(false); carregar(); }} />}
      {aberta && <DetalheVenda venda={aberta} aoFechar={() => setAberta(null)} aoMudar={carregar} />}
    </section>
  );
}
