import { useEffect, useState } from 'react';
import { api } from '../../lib/api.js';
import { useSessao } from '../../App.jsx';
import { Aviso, Campo, Modal, Vazio } from '../ui.jsx';
import { reais } from '../../lib/financeiro.js';
import { data } from '../../lib/formato.js';
import { hojeISO } from '../../lib/tempo.js';

export default function Comissoes({ de, ate }) {
  const { pode } = useSessao();
  const admin = pode('financeiro.gerenciar');
  const [r, setR] = useState(null);
  const [pagando, setPagando] = useState(null);
  const [erro, setErro] = useState('');
  const carregar = () => api(`/financeiro/comissoes?de=${de}&ate=${ate}`).then(setR).catch((e) => setErro(e.message));
  useEffect(() => { setR(null); carregar(); }, [de, ate]);
  if (!r) return <p className="carregando">{erro || 'Carregando…'}</p>;

  const Tabela = ({ titulo, linhas, tipo }) => (
    <section className="painel">
      <h3>{titulo}</h3>
      {!linhas.length ? <Vazio>Nenhuma comissão no período.</Vazio> : (
        <div className="comissao-cartoes">
          {linhas.map((l) => (
            <article key={l.id} className="comissao-cartao">
              <header><strong>{l.nome}</strong><small>{l.vendas} {l.vendas === 1 ? 'venda' : 'vendas'} · base {reais(l.base)}</small></header>
              <div className="comissao-numeros">
                <div><small>Comissão</small><span>{reais(l.comissao)}</span></div>
                <div><small>Pago</small><span>{reais(l.pago)}</span></div>
                <div><small>A pagar</small><strong className={l.saldo > 0 ? 'texto-alerta' : ''}>{reais(l.saldo)}</strong></div>
              </div>
              {admin && l.saldo > 0 && <button className="btn" onClick={() => setPagando({ ...l, tipo })}>Registrar pagamento</button>}
            </article>
          ))}
        </div>
      )}
    </section>
  );

  return (
    <>
      <p className="sub">Comissão calculada sobre o valor das vendas do período (data da venda), com a porcentagem gravada em cada venda.</p>
      <Tabela titulo={admin ? 'Vendedoras' : 'Minhas comissões'} linhas={r.vendedoras} tipo="usuario" />
      {admin && <Tabela titulo="Salões parceiros" linhas={r.parceiros} tipo="parceiro" />}
      {r.vendas.length > 0 && (
        <section className="painel">
          <h3>Vendas do período</h3>
          <div className="tabela-rolagem">
            <table className="tabela">
              <thead><tr><th>Data</th><th>Cliente</th><th>Descrição</th><th>Total</th><th>Vendedora</th>{admin && <th>Salão</th>}<th>Em aberto</th></tr></thead>
              <tbody>
                {r.vendas.map((v) => (
                  <tr key={v.id}>
                    <td>{data(v.data)}</td><td>{v.cliente_nome}</td><td>{v.descricao}</td><td>{reais(v.valor_total)}</td>
                    <td>{v.vendedora_nome ? `${v.vendedora_pct}% · ${reais(v.comissao_vendedora)}` : '—'}</td>
                    {admin && <td>{v.parceiro_nome ? `${v.parceiro_nome} ${v.parceiro_pct}% · ${reais(v.comissao_parceiro)}` : '—'}</td>}
                    <td className={v.saldo > 0 ? 'texto-alerta' : ''}>{v.saldo > 0 ? reais(v.saldo) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
      {r.pagas.length > 0 && (
        <section className="painel">
          <h3>Pagamentos de comissão</h3>
          <ul className="lista">
            {r.pagas.map((p) => (
              <li key={p.id} className="lista-item">
                <div className="lista-info"><strong>{p.usuario_nome || p.parceiro_nome} · {reais(p.valor)}</strong>
                  <span>pago em {data(p.pago_em)} · referente a {data(p.referencia_de)} a {data(p.referencia_ate)}{p.observacoes ? ` · ${p.observacoes}` : ''}</span></div>
              </li>
            ))}
          </ul>
        </section>
      )}
      {pagando && <PagarComissao linha={pagando} de={de} ate={ate} aoFechar={() => setPagando(null)} aoSalvar={() => { setPagando(null); carregar(); }} />}
    </>
  );
}

function PagarComissao({ linha, de, ate, aoFechar, aoSalvar }) {
  const [f, setF] = useState({ valor: linha.saldo, pago_em: hojeISO(), observacoes: '' });
  const [erro, setErro] = useState('');
  const salvar = async (e) => {
    e.preventDefault();
    try {
      await api('/financeiro/comissoes/pagar', { method: 'POST', body: {
        [linha.tipo === 'usuario' ? 'usuario_id' : 'parceiro_id']: linha.id,
        referencia_de: de, referencia_ate: ate, valor: Number(f.valor), pago_em: f.pago_em, observacoes: f.observacoes } });
      aoSalvar();
    } catch (err) { setErro(err.message); }
  };
  return (
    <Modal titulo={`Pagar comissão · ${linha.nome}`} aoFechar={aoFechar}>
      <form onSubmit={salvar} className="grade">
        <p className="sub campo-largo">Referente a {data(de)} a {data(ate)}. A pagar: {reais(linha.saldo)}</p>
        <Campo rotulo="Valor pago (R$)"><input type="number" min="0.01" step="0.01" value={f.valor} onChange={(e) => setF({ ...f, valor: e.target.value })} required /></Campo>
        <Campo rotulo="Pago em"><input type="date" value={f.pago_em} onChange={(e) => setF({ ...f, pago_em: e.target.value })} required /></Campo>
        <Campo rotulo="Observação" largo><input value={f.observacoes} onChange={(e) => setF({ ...f, observacoes: e.target.value })} placeholder="Ex.: Pix" /></Campo>
        <Aviso>{erro}</Aviso>
        <div className="acoes-rodape campo-largo"><button type="button" className="btn" onClick={aoFechar}>Cancelar</button><button className="btn btn-principal">Registrar</button></div>
      </form>
    </Modal>
  );
}
