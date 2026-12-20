import { Campo } from '../ui.jsx';
import { FORMAS, reais, cent } from '../../lib/financeiro.js';

// Bloco reutilizável: forma, valor, parcelas (crédito) e troco (dinheiro)
export default function CamposPagamento({ valor, setValor, max }) {
  const v = valor;
  const set = (k, x) => setValor({ ...v, [k]: x });
  const parcela = v.forma === 'CREDITO' && v.parcelas > 1 && Number(v.valor) > 0 ? cent(v.valor / v.parcelas) : null;
  const troco = v.forma === 'DINHEIRO' && Number(v.entregue) > Number(v.valor) ? cent(v.entregue - v.valor) : null;
  return (
    <>
      <div className="campo campo-largo">
        <span className="campo-rotulo">Forma de pagamento</span>
        <div className="pilulas">
          {Object.entries(FORMAS).map(([k, f]) => (
            <button type="button" key={k} className={`pilula${v.forma === k ? ' marcada' : ''}`} onClick={() => set('forma', k)}>{f.rotulo}</button>
          ))}
        </div>
      </div>
      <Campo rotulo="Valor recebido (R$)" dica={max !== undefined ? `Em aberto: ${reais(max)}` : ''}>
        <div className="linha">
          <input type="number" min="0.01" step="0.01" value={v.valor} onChange={(e) => set('valor', e.target.value)} required />
          {max !== undefined && Number(v.valor) !== max && <button type="button" className="btn" onClick={() => set('valor', max)}>Tudo</button>}
        </div>
      </Campo>
      {v.forma === 'CREDITO' && (
        <Campo rotulo="Parcelas" dica={parcela ? `${v.parcelas}x de ${reais(parcela)}` : ''}>
          <select value={v.parcelas} onChange={(e) => set('parcelas', Number(e.target.value))}>
            {Array.from({ length: 12 }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n === 1 ? 'À vista' : `${n}x`}</option>)}
          </select>
        </Campo>
      )}
      {v.forma === 'DINHEIRO' && (
        <Campo rotulo="Valor entregue (para troco)" dica={troco ? `Troco: ${reais(troco)}` : ''}>
          <input type="number" min="0" step="0.01" value={v.entregue || ''} onChange={(e) => set('entregue', e.target.value)} />
        </Campo>
      )}
    </>
  );
}

export const pagamentoVazio = (valor = '') => ({ forma: 'PIX', valor, parcelas: 1, entregue: '' });
export const paraApi = (p) => ({ forma: p.forma, valor: Number(p.valor), parcelas: p.forma === 'CREDITO' ? Number(p.parcelas) : 1 });
