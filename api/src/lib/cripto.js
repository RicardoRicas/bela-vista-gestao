// Criptografia das fotos em disco: AES-256-GCM.
// Formato do arquivo: [12 bytes IV][16 bytes tag][dados cifrados]
import crypto from 'node:crypto';
import { config } from './config.js';

export function cifrar(buffer) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', config.fotoKey, iv);
  const dados = Buffer.concat([c.update(buffer), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), dados]);
}

export function decifrar(buffer) {
  const iv = buffer.subarray(0, 12);
  const tag = buffer.subarray(12, 28);
  const d = crypto.createDecipheriv('aes-256-gcm', config.fotoKey, iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(buffer.subarray(28)), d.final()]);
}
