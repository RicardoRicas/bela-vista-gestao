// Aplica, em ordem, os arquivos .sql de db/migrations que ainda não rodaram
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pool } from '../src/lib/db.js';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'migrations');

export async function migrate() {
  const c = await pool.connect();
  try {
    await c.query('CREATE TABLE IF NOT EXISTS _migracoes (nome text PRIMARY KEY, aplicada_em timestamptz DEFAULT now())');
    const feitas = new Set((await c.query('SELECT nome FROM _migracoes')).rows.map((r) => r.nome));
    for (const f of fs.readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) {
      if (feitas.has(f)) continue;
      await c.query('BEGIN');
      try {
        await c.query(fs.readFileSync(path.join(dir, f), 'utf8'));
        await c.query('INSERT INTO _migracoes (nome) VALUES ($1)', [f]);
        await c.query('COMMIT');
        console.log(`✔ migração aplicada: ${f}`);
      } catch (e) {
        await c.query('ROLLBACK');
        throw new Error(`Falha na migração ${f}: ${e.message}`);
      }
    }
  } finally {
    c.release();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  migrate().then(() => pool.end()).catch((e) => { console.error(e.message); process.exit(1); });
}
