import { useEffect, useState } from 'react';
import { api } from '../../lib/api.js';
import { useSessao } from '../../App.jsx';
import { Aviso, Campo, Modal } from '../ui.jsx';
import CamposPagamento, { pagamentoVazio, paraApi } from './CamposPagamento.jsx';
import { reais, cent } from '../../lib/financeiro.js';

// Venda avulsa (procedimento, produto...). Pacotes são vendidos pela aba Pacotes.
export default function NovaVenda({ cliente, inicial = {}, aoFechar, aoSalvar }) {
  const { pode } = useSessao();
  const admin = pode('financeiro.gerenciar');
  const [procs, setProcs] = useState([]);
  const [vendedoras, setVendedoras] = useState([]);
  const [f, setF] = useState({
    procedimento_id: inicial.procedimento_id || '', descricao: inicial.descricao || '',
    valor_bruto: inicial.valor ?? '', desconto: '', vendedora_id: '', vendedora_pct: '', parceiro_pct: '', observacoes: '',
  });
  const [pagarAgora, setPagarAgora] = useState(true);
  const [pag, setPag] = useState(pagamentoVazio());
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    api('/agenda/config').then((c) => setProcs(c.procedimentos.filter((p) => p.ativo)));
    if (pode('usuarios.gerenciar')) api('/usuarios').then((l) => setVendedoras(l.filter((u) => u.perfil === 'VENDEDORA' && u.ativo)));
  }, []);

  const total = cent(Number(f.valor_bruto || 0) - Number(f.desconto || 0));
  useEffect(() => { setPag((p) => ({ ...p, valor: total > 0 ? total : '' })); }, [total]);

  const escolherProc = (id) => {
    const p = procs.find((x) => x.id === id);
    setF((x) => ({ ...x, procedimento_id: id, descricao: p ? p.nome : x.descricao, valor_bruto: p?.preco ?? x.valor_bruto }));
  };
  const escolherVendedora = (id) => {
    const v = vendedoras.find((x) => x.id === id);
    setF((x) => ({ ...x, vendedora_id: id, vendedora_pct: v ? v.comissao_pct : '' }));
  };

  const salvar = async (e) => {
    e.preventDefault();
    setErro(''); setSalvando(true);
    try {
      const corpo = {
        descricao: f.descricao, procedimento_id: f.procedimento_id || null, agendamento_id: inicial.agendamento_id || null,
        valor_bruto: Number(f.valor_bruto), desconto: Number(f.desconto || 0), observacoes: f.observacoes,
        pagamento: pagarAgora && total > 0 ? paraApi(pag) : null,
      };
      if (admin) {
        corpo.vendedora_id = f.vendedora_id || null;
        if (f.vendedora_pct !== '') corpo.vendedora_pct = Number(f.vendedora_pct);
        if (f.parceiro_pct !== '') corpo.parceiro_pct = Number(f.parceiro_pct);
      }
      await api(`/clientes/${cliente.id}/vendas`, { method: 'POST', body: corpo });
      aoSalvar();
    } catch (err) { setErro(err.message); } finally { setSalvando(false); }
  };

  return (
    <Modal titulo={`Cobrar · ${cliente.nome.split(' ')[0]}`} aoFechar={aoFechar}>
      <form onSubmit={salvar} className="grade">
        <Campo rotulo="Procedimento" largo>
          <select value={f.procedimento_id} onChange={(e) => escolherProc(e.target.value)}>
            <option value="">Outro (descrever)</option>
            {procs.map((p) => <option key={p.id} value={p.id}>{p.nome}{p.preco ? ` · ${reais(p.preco)}` : ''}</option>)}
          </select>
        </Campo>
        <Campo rotulo="Descrição *" largo><input value={f.descricao} onChange={(e) => setF({ ...f, descricao: e.target.value })} required /></Campo>
        <Campo rotulo="Valor (R$) *"><input type="number" min="0" step="0.01" value={f.valor_bruto} onChange={(e) => setF({ ...f, valor_bruto: e.target.value })} required /></Campo>
        <Campo rotulo="Desconto (R$)"><input type="number" min="0" step="0.01" value={f.desconto} onChange={(e) => setF({ ...f, desconto: e.target.value })} /></Campo>
        <p className="total-venda campo-largo">Total: <strong>{reais(total)}</strong></p>

        {admin && (
          <details className="campo-largo ajuste-comissao">
            <summary>Vendedora e comissão (ajuste manual)</summary>
            <div className="grade">
              <Campo rotulo="Vendedora">
                <select value={f.vendedora_id} onChange={(e) => escolherVendedora(e.target.value)}>
                  <option value="">Nenhuma</option>
                  {vendedoras.map((v) => <option key={v.id} value={v.id}>{v.nome} ({v.comissao_pct}%)</option>)}
                </select>
              </Campo>
              {f.vendedora_id && <Campo rotulo="Comissão da vendedora (%)"><input type="number" min="0" max="100" step="0.5" value={f.vendedora_pct} onChange={(e) => setF({ ...f, vendedora_pct: e.target.value })} /></Campo>}
              {cliente.parceiro_nome && <Campo rotulo={`Comissão ${cliente.parceiro_nome} (%)`} dica="Vazio = padrão do salão"><input type="number" min="0" max="100" step="0.5" value={f.parceiro_pct} onChange={(e) => setF({ ...f, parceiro_pct: e.target.value })} /></Campo>}
            </div>
          </details>
        )}

        <label className="check campo-largo"><input type="checkbox" checked={pagarAgora} onChange={(e) => setPagarAgora(e.target.checked)} /><span>Receber agora</span></label>
        {pagarAgora && total > 0 && <CamposPagamento valor={pag} setValor={setPag} max={total} />}
        {!pagarAgora && <p className="sub campo-largo">A venda fica em aberto em "A receber".</p>}

        <Aviso>{erro}</Aviso>
        <div className="acoes-rodape campo-largo">
          <button type="button" className="btn" onClick={aoFechar}>Cancelar</button>
          <button className="btn btn-principal" disabled={salvando}>{salvando ? 'Salvando…' : 'Confirmar'}</button>
        </div>
      </form>
    </Modal>
  );
}
