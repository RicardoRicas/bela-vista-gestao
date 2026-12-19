// Quadro para a cliente assinar com o dedo (celular/tablet) ou mouse
import { useEffect, useRef, useState } from 'react';

export default function AssinaturaPad({ onChange }) {
  const canvas = useRef(null);
  const desenhando = useRef(false);
  const [vazio, setVazio] = useState(true);

  useEffect(() => {
    const c = canvas.current;
    const ajustar = () => {
      const r = c.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      c.width = r.width * dpr;
      c.height = r.height * dpr;
      const ctx = c.getContext('2d');
      ctx.scale(dpr, dpr);
      ctx.lineWidth = 2.2;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = '#1f1a19';
      setVazio(true);
      onChange(null);
    };
    ajustar();
    window.addEventListener('resize', ajustar);
    return () => window.removeEventListener('resize', ajustar);
  }, []);

  const ponto = (e) => {
    const r = canvas.current.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };
  const iniciar = (e) => {
    e.preventDefault();
    canvas.current.setPointerCapture(e.pointerId);
    desenhando.current = true;
    const ctx = canvas.current.getContext('2d');
    ctx.beginPath();
    ctx.moveTo(...ponto(e));
  };
  const mover = (e) => {
    if (!desenhando.current) return;
    const ctx = canvas.current.getContext('2d');
    ctx.lineTo(...ponto(e));
    ctx.stroke();
  };
  const terminar = () => {
    if (!desenhando.current) return;
    desenhando.current = false;
    setVazio(false);
    onChange(canvas.current.toDataURL('image/png'));
  };
  const limpar = () => {
    const c = canvas.current;
    c.getContext('2d').clearRect(0, 0, c.width, c.height);
    setVazio(true);
    onChange(null);
  };

  return (
    <div className="assinatura">
      <canvas ref={canvas} onPointerDown={iniciar} onPointerMove={mover} onPointerUp={terminar}
        onPointerLeave={terminar} aria-label="Área de assinatura" />
      {vazio && <span className="assinatura-dica">Assine aqui com o dedo</span>}
      <button type="button" className="btn-link" onClick={limpar}>Limpar</button>
    </div>
  );
}
