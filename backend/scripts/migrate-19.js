// backend/scripts/migrate-19.js
//
// Applies schema-19.sql: appointments, outbound messages, inbound replies, staff
// tasks and the waitlist, plus the patient fields the clinic needs (preferred
// channel, opt-out, email). Every statement is idempotent.
//
//   usage: node --env-file=.env scripts/migrate-19.js
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pool } from '../db.js';

const here = dirname(fileURLToPath(import.meta.url));
const sql = readFileSync(join(here, '..', 'schema-19.sql'), 'utf8');

// Split on statement-ending semicolons, keeping comment lines out of the way. The
// comment-free pass matters: a semicolon inside a comment split a statement once.
const statements = sql
  .split('\n')
  .filter(line => !line.trim().startsWith('--'))
  .join('\n')
  .split(';')
  .map(s => s.trim())
  .filter(Boolean);

try {
  for (const statement of statements) {
    try {
      await pool.query(statement);
      console.log('ok   ', statement.split('\n')[0].slice(0, 76));
    } catch (e) {
      console.error('fail ', e.code || '', e.message);
      console.error(statement.slice(0, 240));
      process.exitCode = 1;
    }
  }
  const [tables] = await pool.query('SHOW TABLES');
  console.log('tables:', tables.map(t => Object.values(t)[0]).join(', '));
  const [tpl] = await pool.query('SELECT COUNT(*) AS n FROM message_templates WHERE approved = 1');
  console.log('approved templates:', Number(tpl[0].n));
} finally {
  await pool.end();
}
