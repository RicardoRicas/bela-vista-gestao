import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useSessao } from '../App.jsx';
import { Aviso, Cabecalho, Vazio } from '../components/ui.jsx';
import Comissoes from '../components/financeiro/Comissoes.jsx';
import DetalheVenda from '../components/financeiro/DetalheVenda.jsx';
import { FORMAS, formaTexto, reais } from '../lib/financeiro.js';
import { data } from '../lib/formato.js';
import { hojeISO, hora, segundaDaSemana, somaDias } from '../lib/tempo.js';

function periodoPadrao(tipo) {
  const h = hojeISO();
  if (tipo === 'hoje') return [h, h];
  if (tipo === 'semana') return [segundaDaSemana(h), h];
  if (tipo === 'mes') return [h.slice(0, 8) + '01', h];
  if (tipo === 'mes_passado') {
    const fim = somaDias(h.slice(0, 8) + '01', -1);
    return [fim.slice(0, 8) + '01', fim];
  }
  return [h, h];
}

export default function Financeiro({ soComissoes }) {
  const { pode } = useSessao();
  const [tipo, setTipo] = useState(soComissoes ? 'mes' : 'hoje');
  const [[de, ate], setPeriodo] = useState(periodoPadrao(soComissoes ? 'mes' : 'hoje'));
  const [aba, setAba] = useState(soComissoes ? 'comissoes' : 'caixa');
  const escolher = (t) => { setTipo(t); if (t !== 'outro') setPeriodo(periodoPadrao(t)); };

  return (
    <>
      <Cabecalho titulo={soComissoes ? 'Minhas comissões' : 'Financeiro'} />
      <div className="periodo">
        <div className="pilulas">
          {[['hoje', 'Hoje'], ['semana', 'Semana'], ['mes', 'Mês'], ['mes_passado', 'Mês passado'], ['outro', 'Outro']].map(([k, r]) => (
            <button key={k} className={`pilula${tipo === k ? ' marcada' : ''}`} onClick={() => escolher(k)}>{r}</button>
          ))}
        </div>
        {tipo === 'outro' && (
          <div className="linha">
            <input type="date" value={de} onChange={(e) => setPeriodo([e.target.value, ate < e.target.value ? e.target.value : ate])} aria-label="De" />
            <input type="date" value={ate} min={de} onChange={(e) => setPeriodo([de, e.target.value])} aria-label="Até" />
          </div>
        )}
      </div>
      {!soComissoes && pode('financeiro.ver') && (
        <div className="abas">
          <button className={`aba${aba === 'caixa' ? ' ativa' : ''}`} onClick={() => setAba('caixa')}>Caixa e vendas</button>
          <button className={`aba${aba === 'comissoes' ? ' ativa' : ''}`} onClick={() => setAba('comissoes')}>Comissões</button>
        </div>
      )}
      {aba === 'caixa' ? <Caixa de={de} ate={ate} /> : <Comissoes de={de} ate={ate} />}
    </>
  );
}

function Caixa({ de, ate }) {
  const [r, setR] = useState(null);
  const [erro, setErro] = useState('');
  const [aberta, setAberta] = useState(null);
  const carregar = () => api(`/financeiro/resumo?de=${de}&ate=${ate}`).then(setR).catch((e) => setErro(e.message));
  useEffect(() => { setR(null); carregar(); }, [de, ate]);
  if (!r) return <p className="carregando">{erro || 'Carregando…'}</p>;
  const porForma = Object.fromEntries(r.por_forma.map((f) => [f.forma, f]));
  const umDia = de === ate;

  return (
    <>
      <Aviso>{erro}</Aviso>
      <div className="cartoes">
        <div className="cartao"><small>Vendido</small><strong>{reais(r.vendido)}</strong><span>{r.vendas_qtd} {r.vendas_qtd === 1 ? 'venda' : 'vendas'}{r.descontos > 0 ? ` · ${reais(r.descontos)} em descontos` : ''}</span></div>
        <div className="cartao destaque"><small>Recebido</small><strong>{reais(r.recebido)}</strong><span>{r.recebimentos.length} {r.recebimentos.length === 1 ? 'pagamento' : 'pagamentos'}</span></div>
        <div className="cartao"><small>A receber (total geral)</small><strong className={r.a_receber > 0 ? 'texto-alerta' : ''}>{reais(r.a_receber)}</strong><span>{r.a_receber_qtd} em aberto</span></div>
      </div>

      <section className="painel">
        <h3>{umDia ? 'Caixa do dia' : 'Recebido por forma de pagamento'}</h3>
        <div className="formas">
          {Object.entries(FORMAS).map(([k, f]) => (
            <div key={k} className="forma">
              <small>{f.rotulo}</small>
              <strong>{reais(porForma[k]?.total || 0)}</strong>
              <span>{porForma[k]?.quantidade || 0}×</span>
            </div>
          ))}
        </div>
        {umDia && <p className="sub">Dinheiro que deve estar na gaveta (sem troco inicial): <strong>{reais(porForma.DINHEIRO?.total || 0)}</strong></p>}
      </section>

      <section className="painel">
        <h3>Recebimentos</h3>
        {!r.recebimentos.length && <Vazio>Nenhum pagamento recebido no período.</Vazio>}
        <ul className="lista">
          {r.recebimentos.map((p) => (
            <li key={p.id} className="lista-item">
              <div className="lista-info">
                <strong><Link to={`/clientes/${p.cliente_id}`}>{p.cliente_nome}</Link> · {reais(p.valor)}</strong>
                <span>{formaTexto(p)} · {p.descricao} · {umDia ? hora(p.recebido_em) : `${data(p.recebido_em)} ${hora(p.recebido_em)}`}{p.recebido_por ? ` · ${p.recebido_por}` : ''}</span>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section className="painel">
        <h3>Em aberto (todas as datas)</h3>
        {!r.em_aberto.length && <Vazio>Nada a receber. 🎉</Vazio>}
        <ul className="lista">
          {r.em_aberto.map((v) => (
            <li key={v.id} className="lista-item" onClick={() => setAberta(v)} style={{ cursor: 'pointer' }}>
              <div className="lista-info"><strong>{v.cliente_nome}</strong><span>{v.descricao} · {data(v.data)}</span></div>
              <div className="lista-lado"><span className="selo selo-alerta">falta {reais(v.saldo)}</span><small>de {reais(v.valor_total)}</small></div>
            </li>
          ))}
        </ul>
      </section>

      <section className="painel">
        <h3>Vendas do período</h3>
        {!r.vendas.length && <Vazio>Nenhuma venda no período.</Vazio>}
        <ul className="lista">
          {r.vendas.map((v) => (
            <li key={v.id} className={`lista-item${v.status === 'CANCELADA' ? ' inativo' : ''}`} onClick={() => setAberta(v)} style={{ cursor: 'pointer' }}>
              <div className="lista-info"><strong>{v.cliente_nome} · {v.descricao}</strong>
                <span>{data(v.data)}{v.vendedora_nome ? ` · ${v.vendedora_nome}` : ''}{v.parceiro_nome ? ` · ${v.parceiro_nome}` : ''}{v.status === 'CANCELADA' ? ' · cancelada' : ''}</span></div>
              <div className="lista-lado"><strong>{reais(v.valor_total)}</strong>{v.status === 'ATIVA' && v.saldo > 0 && <small className="texto-alerta">falta {reais(v.saldo)}</small>}</div>
            </li>
          ))}
        </ul>
      </section>
      {aberta && <DetalheVenda venda={aberta} aoFechar={() => setAberta(null)} aoMudar={carregar} />}
    </>
  );
}
