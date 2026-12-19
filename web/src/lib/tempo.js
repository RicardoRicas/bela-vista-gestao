// A clínica funciona no horário de Brasília. Tudo é exibido e enviado nesse fuso,
// mesmo se o celular de alguém estiver com outro fuso configurado.
export const TZ = 'America/Sao_Paulo';
const OFFSET = '-03:00'; // Brasil sem horário de verão desde 2019

const fmt = (op) => new Intl.DateTimeFormat('pt-BR', { timeZone: TZ, ...op });
const fHora = fmt({ hour: '2-digit', minute: '2-digit' });
const fISO = new Intl.DateTimeFormat('sv-SE', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
const fDiaLongo = fmt({ weekday: 'long', day: 'numeric', month: 'long' });
const fDiaCurto = fmt({ weekday: 'short', day: '2-digit', month: '2-digit' });

export const hora = (iso) => fHora.format(new Date(iso));
export const diaISO = (iso) => fISO.format(new Date(iso));
export const hojeISO = () => fISO.format(new Date());
export const paraInstante = (dia, hhmm) => `${dia}T${hhmm}:00${OFFSET}`;
export const minutosDoDia = (iso) => { const [h, m] = hora(iso).split(':').map(Number); return h * 60 + m; };
export const hhmm = (min) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
export const paraMin = (s) => { const [h, m] = s.split(':').map(Number); return h * 60 + m; };

// Datas "AAAA-MM-DD" tratadas como dia do calendário (sem fuso)
const meio = (d) => new Date(`${d}T12:00:00${OFFSET}`);
export const somaDias = (d, n) => { const x = meio(d); x.setUTCDate(x.getUTCDate() + n); return diaISO(x); };
export const diaSemana = (d) => meio(d).getUTCDay();
const maiuscula = (t) => t.charAt(0).toUpperCase() + t.slice(1);
export const diaLongo = (d) => maiuscula(fDiaLongo.format(meio(d)));
export const diaCurto = (d) => maiuscula(fDiaCurto.format(meio(d)));
export const segundaDaSemana = (d) => somaDias(d, -((diaSemana(d) + 6) % 7));

export const STATUS = {
  AGENDADO: { rotulo: 'Agendado', cor: '#8a6440' },
  CONFIRMADO: { rotulo: 'Confirmado', cor: '#3f7a52' },
  CHEGOU: { rotulo: 'Chegou', cor: '#2f6f9f' },
  ATENDIDO: { rotulo: 'Atendido', cor: '#5b5b5b' },
  FALTOU: { rotulo: 'Faltou', cor: '#a86a1c' },
  CANCELADO: { rotulo: 'Cancelado', cor: '#a33b3b' },
};
export const DIAS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
