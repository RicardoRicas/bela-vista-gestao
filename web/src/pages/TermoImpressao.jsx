import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { api } from '../lib/api.js';
import { cpf, dataHora } from '../lib/formato.js';

export default function TermoImpressao() {
  const { id } = useParams();
  const [t, setT] = useState(null);
  const [erro, setErro] = useState('');
  useEffect(() => { api(`/termos/assinados/${id}`).then(setT).catch((e) => setErro(e.message)); }, [id]);
  if (erro) return <p className="aviso aviso-erro">{erro}</p>;
  if (!t) return <p className="carregando">Carregando…</p>;
  return (
    <article className="impressao">
      <button className="btn btn-principal nao-imprimir" onClick={() => window.print()}>Imprimir ou salvar em PDF</button>
      <header>
        <div className="marca marca-termo"><img src="/logo.png" alt="Estética Bela Vista" className="marca-logo" /><span className="marca-sub">Santo André · SP</span></div>
        <h1>{t.titulo}</h1>
        {t.procedimento && <p><strong>Procedimento:</strong> {t.procedimento}</p>}
      </header>
      <div className="termo-texto">{t.conteudo}</div>
      <footer>
        <img src={t.assinatura_png} alt="Assinatura da cliente" className="assinatura-img" />
        <div className="linha-assinatura">{t.cliente_nome}{t.cliente_cpf && ` · CPF ${cpf(t.cliente_cpf)}`}</div>
        <p className="sub">Assinado eletronicamente em {dataHora(t.assinado_em)} · registrado por {t.registrado_por_nome} · IP {t.ip} · código {t.id}</p>
      </footer>
    </article>
  );
}
