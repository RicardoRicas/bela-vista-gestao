export { reais } from './pacotes.js';
export const FORMAS = {
  PIX: { rotulo: 'Pix', icone: '◆' },
  CREDITO: { rotulo: 'Crédito', icone: '▭' },
  DEBITO: { rotulo: 'Débito', icone: '▭' },
  DINHEIRO: { rotulo: 'Dinheiro', icone: '$' },
};
export const formaTexto = (p) => `${FORMAS[p.forma].rotulo}${p.forma === 'CREDITO' && p.parcelas > 1 ? ` ${p.parcelas}x` : ''}`;
// Arredonda para centavos (evita 0,1 + 0,2)
export const cent = (v) => Math.round(Number(v || 0) * 100) / 100;
