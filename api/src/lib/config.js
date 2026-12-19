import 'dotenv/config';
import path from 'node:path';

function required(name) {
  const v = process.env[name];
  if (!v) throw new Error(`Variável de ambiente ${name} não definida (veja .env.example)`);
  return v;
}

const fotoKeyHex = required('FOTO_KEY');
if (!/^[0-9a-fA-F]{64}$/.test(fotoKeyHex)) {
  throw new Error('FOTO_KEY deve ter 64 caracteres hexadecimais (gere com: openssl rand -hex 32)');
}

export const config = {
  port: Number(process.env.PORT || 3000),
  databaseUrl: required('DATABASE_URL'),
  jwtSecret: required('JWT_SECRET'),
  fotoKey: Buffer.from(fotoKeyHex, 'hex'),
  dataDir: path.resolve(process.env.DATA_DIR || './data'),
  secureCookie: process.env.COOKIE_SECURE !== 'false',
  sessionHours: Number(process.env.SESSION_HOURS || 12),
  // Origem do site público (Vercel) liberada para o agendamento online (fase 5)
  siteOrigin: process.env.SITE_ORIGIN || 'https://esteticabelavista.com.br',
};
