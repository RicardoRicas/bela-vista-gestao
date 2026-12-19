export const SITUACAO = {
  ATIVO: { rotulo: 'Ativo', classe: 'selo-depois' },
  CONCLUIDO: { rotulo: 'Concluído', classe: '' },
  VENCIDO: { rotulo: 'Vencido', classe: 'selo-alerta' },
  CANCELADO: { rotulo: 'Cancelado', classe: 'selo-erro' },
};
export const reais = (v) => (v === null || v === undefined || v === '' ? '' : Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }));
export function intervaloTexto(d) {
  if (d % 30 === 0 && d >= 60) return `a cada ${d / 30} meses`;
  if (d === 30) return 'mensal';
  if (d % 7 === 0) return d === 7 ? 'semanal' : `a cada ${d / 7} semanas`;
  return `a cada ${d} dias`;
}
