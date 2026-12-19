export const PERFIS = {
  ADMIN: 'Administradora',
  PROFISSIONAL: 'Profissional / Biomédica',
  VENDEDORA: 'Vendedora',
  PARCEIRO: 'Salão parceiro',
};

export const ORIGENS = {
  INSTAGRAM: 'Instagram', GOOGLE: 'Google', SITE: 'Site', INDICACAO: 'Indicação de cliente',
  PARCEIRO: 'Salão parceiro', CAMPANHA: 'Campanha', OUTRO: 'Outro',
};

export const TIPOS_FOTO = { ANTES: 'Antes', DEPOIS: 'Depois', OUTRA: 'Outra' };

export function data(v) {
  if (!v) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) { const [a, m, d] = v.split('-'); return `${d}/${m}/${a}`; }
  return new Date(v).toLocaleDateString('pt-BR');
}

export function dataHora(v) {
  return v ? new Date(v).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '';
}

export function idade(nasc) {
  if (!nasc) return null;
  const [a, m, d] = nasc.split('-').map(Number);
  const hoje = new Date();
  let i = hoje.getFullYear() - a;
  if (hoje.getMonth() + 1 < m || (hoje.getMonth() + 1 === m && hoje.getDate() < d)) i--;
  return i;
}

export function cpf(v) {
  const d = (v || '').replace(/\D/g, '').slice(0, 11);
  return d.replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d{1,2})$/, '$1-$2');
}

export function telefone(v) {
  const d = (v || '').replace(/\D/g, '').slice(0, 11);
  if (d.length <= 10) return d.replace(/(\d{2})(\d)/, '($1) $2').replace(/(\d{4})(\d)/, '$1-$2');
  return d.replace(/(\d{2})(\d)/, '($1) $2').replace(/(\d{5})(\d)/, '$1-$2');
}

export const linkWhatsapp = (tel) => {
  const d = (tel || '').replace(/\D/g, '');
  return d ? `https://wa.me/${d.length <= 11 ? '55' + d : d}` : null;
};
