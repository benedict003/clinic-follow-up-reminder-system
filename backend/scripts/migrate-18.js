// backend/scripts/migrate-18.js
//
// Applies schema-18.sql, then adds the foreign key and the index only when they
// are absent. ADD CONSTRAINT has no IF NOT EXISTS on every server this runs on,
// so the script asks information_schema rather than trying and swallowing the
// error — a swallowed duplicate-key error is indistinguishable from a real one.
//
//   usage: node --env-file=.env scripts/migrate-18.js
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pool } from '../db.js';

const here = dirname(fileURLToPath(import.meta.url));
const sql = readFileSync(join(here, '..', 'schema-18.sql'), 'utf8');

const statements = sql
  .split('\n')
  .filter(line => !line.trim().startsWith('--'))
  .join('\n')
  .split(';')
  .map(s => s.trim())
  .filter(Boolean);

async function exists(kind, name) {
  const q = kind === 'constraint'
    ? `SELECT COUNT(*) AS n FROM information_schema.TABLE_CONSTRAINTS
        WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = 'users'
          AND CONSTRAINT_NAME = ?`
    : `SELECT COUNT(*) AS n FROM information_schema.STATISTICS
        WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND INDEX_NAME = ?`;
  const [rows] = await pool.execute(q, [name]);
  return Number(rows[0].n) > 0;
}

try {
  for (const statement of statements) {
    await pool.query(statement);
    console.log('ok   ', statement.split('\n')[0].slice(0, 72));
  }

  if (await exists('constraint', 'fk_users_patient')) {
    console.log('skip  fk_users_patient already present');
  } else {
    await pool.query(
      `ALTER TABLE users ADD CONSTRAINT fk_users_patient
         FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE SET NULL`
    );
    console.log('ok    fk_users_patient');
  }

  if (await exists('index', 'idx_users_patient')) {
    console.log('skip  idx_users_patient already present');
  } else {
    await pool.query('CREATE INDEX idx_users_patient ON users (patient_id)');
    console.log('ok    idx_users_patient');
  }

  const [cols] = await pool.query('SHOW COLUMNS FROM users');
  console.log('users columns:', cols.map(c => c.Field).join(', '));
  const [roles] = await pool.query('SHOW COLUMNS FROM users LIKE "role"');
  console.log('role type:', roles[0]?.Type);
} finally {
  await pool.end();
}
