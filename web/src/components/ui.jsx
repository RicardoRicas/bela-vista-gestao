import { useEffect } from 'react';

export function Campo({ rotulo, dica, children, largo }) {
  return (
    <label className={`campo${largo ? ' campo-largo' : ''}`}>
      <span className="campo-rotulo">{rotulo}</span>
      {children}
      {dica && <span className="campo-dica">{dica}</span>}
    </label>
  );
}

export function Aviso({ tipo = 'erro', children }) {
  if (!children) return null;
  return <div className={`aviso aviso-${tipo}`} role={tipo === 'erro' ? 'alert' : 'status'}>{children}</div>;
}

export function Modal({ titulo, aoFechar, children, largo }) {
  useEffect(() => {
    const esc = (e) => e.key === 'Escape' && aoFechar();
    window.addEventListener('keydown', esc);
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', esc); document.body.style.overflow = ''; };
  }, [aoFechar]);
  return (
    <div className="modal-fundo" onMouseDown={(e) => e.target === e.currentTarget && aoFechar()}>
      <div className={`modal${largo ? ' modal-largo' : ''}`} role="dialog" aria-label={titulo}>
        <header className="modal-topo">
          <h2>{titulo}</h2>
          <button className="btn-icone" onClick={aoFechar} aria-label="Fechar">×</button>
        </header>
        <div className="modal-corpo">{children}</div>
      </div>
    </div>
  );
}

export function Vazio({ children }) {
  return <div className="vazio">{children}</div>;
}

export function Cabecalho({ titulo, sub, children }) {
  return (
    <header className="cabecalho">
      <div><h1>{titulo}</h1>{sub && <p className="sub">{sub}</p>}</div>
      <div className="cabecalho-acoes">{children}</div>
    </header>
  );
}
