import { z } from 'zod';
import { erro } from './auth.js';

export function validar(schema, dados) {
  const r = schema.safeParse(dados ?? {});
  if (!r.success) {
    const p = r.error.issues[0];
    throw erro(400, `${p.path.join('.') || 'dados'}: ${p.message}`);
  }
  return r.data;
}

// '' vira null, para campos opcionais vindos de formulário
export const opcional = (s) => z.preprocess((v) => (v === '' ? null : v), s.nullable().optional());

export function cpfValido(cpf) {
  const d = cpf.replace(/\D/g, '');
  if (d.length !== 11 || /^(\d)\1+$/.test(d)) return false;
  for (const t of [9, 10]) {
    let soma = 0;
    for (let i = 0; i < t; i++) soma += Number(d[i]) * (t + 1 - i);
    const dig = ((soma * 10) % 11) % 10;
    if (dig !== Number(d[t])) return false;
  }
  return true;
}

export const uuid = z.string().uuid('id inválido');
