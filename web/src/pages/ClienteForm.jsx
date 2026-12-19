import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useSessao } from '../App.jsx';
import { Aviso, Cabecalho, Campo } from '../components/ui.jsx';
import { ORIGENS, cpf, telefone } from '../lib/formato.js';

const VAZIO = {
  nome: '', cpf: '', data_nascimento: '', telefone: '', whatsapp: '', email: '', instagram: '',
  cep: '', endereco: '', cidade: 'Santo André', profissao: '', origem: 'INSTAGRAM', parceiro_id: '',
  vendedora_id: '', observacoes: '', aceita_marketing: false, consentimento_lgpd: false,
};

export default function ClienteForm() {
  const { id } = useParams();
  const { usuario, pode } = useSessao();
  const parceiro = usuario.perfil === 'PARCEIRO';
  const navegar = useNavigate();
  const [f, setF] = useState(VAZIO);
  const [parceiros, setParceiros] = useState([]);
  const [vendedoras, setVendedoras] = useState([]);
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    if (pode('parceiros.ver')) api('/parceiros').then((l) => setParceiros(l.filter((p) => p.ativo)));
    if (pode('usuarios.gerenciar')) api('/usuarios').then((l) => setVendedoras(l.filter((u) => u.perfil === 'VENDEDORA' && u.ativo)));
    if (id) {
      api(`/clientes/${id}`).then((c) => {
        const d = { ...VAZIO };
        for (const k of Object.keys(VAZIO)) if (c[k] !== undefined && c[k] !== null) d[k] = c[k];
        d.cpf = cpf(c.cpf);
        d.consentimento_lgpd = !!c.consentimento_lgpd_em;
        setF(d);
      }).catch((e) => setErro(e.message));
    }
  }, [id]);

  const muda = (k, fmt) => (e) => {
    const v = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
    setF((x) => ({ ...x, [k]: fmt ? fmt(v) : v }));
  };

  const salvar = async (e) => {
    e.preventDefault();
    setErro(''); setSalvando(true);
    try {
      const r = await api(id ? `/clientes/${id}` : '/clientes', { method: id ? 'PUT' : 'POST', body: f });
      navegar(parceiro ? '/' : `/clientes/${r.id}`, { replace: true });
    } catch (err) {
      setErro(err.message);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } finally {
      setSalvando(false);
    }
  };

  return (
    <form onSubmit={salvar}>
      <Cabecalho titulo={id ? 'Editar cliente' : parceiro ? 'Indicar cliente' : 'Nova cliente'} />
      <Aviso>{erro}</Aviso>

      <section className="painel">
        <h3>Dados pessoais</h3>
        <div className="grade">
          <Campo rotulo="Nome completo *" largo><input value={f.nome} onChange={muda('nome')} required /></Campo>
          <Campo rotulo="WhatsApp"><input inputMode="tel" value={f.whatsapp} onChange={muda('whatsapp', telefone)} placeholder="(11) 99999-9999" /></Campo>
          {!parceiro && (
            <>
              <Campo rotulo="Telefone"><input inputMode="tel" value={f.telefone} onChange={muda('telefone', telefone)} /></Campo>
              <Campo rotulo="CPF"><input inputMode="numeric" value={f.cpf} onChange={muda('cpf', cpf)} placeholder="000.000.000-00" /></Campo>
              <Campo rotulo="Data de nascimento"><input type="date" value={f.data_nascimento} onChange={muda('data_nascimento')} /></Campo>
              <Campo rotulo="E-mail"><input type="email" value={f.email} onChange={muda('email')} /></Campo>
              <Campo rotulo="Instagram"><input value={f.instagram} onChange={muda('instagram')} placeholder="@perfil" /></Campo>
              <Campo rotulo="Profissão"><input value={f.profissao} onChange={muda('profissao')} /></Campo>
            </>
          )}
          {parceiro && <Campo rotulo="Telefone"><input inputMode="tel" value={f.telefone} onChange={muda('telefone', telefone)} /></Campo>}
        </div>
      </section>

      {!parceiro && (
        <>
          <section className="painel">
            <h3>Endereço</h3>
            <div className="grade">
              <Campo rotulo="CEP"><input inputMode="numeric" value={f.cep} onChange={muda('cep')} /></Campo>
              <Campo rotulo="Cidade"><input value={f.cidade} onChange={muda('cidade')} /></Campo>
              <Campo rotulo="Endereço" largo><input value={f.endereco} onChange={muda('endereco')} placeholder="Rua, número, bairro" /></Campo>
            </div>
          </section>

          <section className="painel">
            <h3>Como chegou até a clínica</h3>
            <div className="grade">
              <Campo rotulo="Origem">
                <select value={f.origem} onChange={muda('origem')}>
                  {Object.entries(ORIGENS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </Campo>
              {f.origem === 'PARCEIRO' && (
                <Campo rotulo="Salão parceiro *">
                  <select value={f.parceiro_id || ''} onChange={muda('parceiro_id')} required>
                    <option value="">Escolha…</option>
                    {parceiros.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
                  </select>
                </Campo>
              )}
              {vendedoras.length > 0 && (
                <Campo rotulo="Vendedora responsável">
                  <select value={f.vendedora_id || ''} onChange={muda('vendedora_id')}>
                    <option value="">Nenhuma</option>
                    {vendedoras.map((v) => <option key={v.id} value={v.id}>{v.nome}</option>)}
                  </select>
                </Campo>
              )}
              <Campo rotulo="Observações" largo><textarea rows={3} value={f.observacoes || ''} onChange={muda('observacoes')} /></Campo>
            </div>
          </section>

          <section className="painel">
            <h3>Consentimentos</h3>
            <label className="check">
              <input type="checkbox" checked={f.consentimento_lgpd} onChange={muda('consentimento_lgpd')} />
              <span>A cliente autorizou o armazenamento dos seus dados pessoais e de saúde para o atendimento (LGPD)</span>
            </label>
            <label className="check">
              <input type="checkbox" checked={f.aceita_marketing} onChange={muda('aceita_marketing')} />
              <span>Aceita receber promoções e novidades por WhatsApp</span>
            </label>
          </section>
        </>
      )}

      <div className="acoes-rodape">
        <button type="button" className="btn" onClick={() => navegar(-1)}>Cancelar</button>
        <button className="btn btn-principal" disabled={salvando}>{salvando ? 'Salvando…' : 'Salvar'}</button>
      </div>
    </form>
  );
}
