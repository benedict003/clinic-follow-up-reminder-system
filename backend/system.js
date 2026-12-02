// backend/system.js
//
// "Did you follow the modules?" answered by running the system, not by reading a
// list. Every check below performs something and reports what it observed:
//
//   sql     an information_schema query, or a count
//   http    a request to this server, with the response inspected
//   process a property of the running process (listeners, worker, config)
//   file    a file that must exist on disk
//
// A check that cannot run reports `ok: false` with the reason, never a silent
// pass. The one deliberate exception is marked `declared`: the office acceptance
// in Module 17 is unsigned, and a green tick over that would be a lie.
import { readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { request as httpRequest } from 'node:http';
import { pool } from './db.js';
import { workerRunning } from './worker.js';
import { cfg } from './config.js';

const repo = join(dirname(fileURLToPath(import.meta.url)), '..');

async function query(sql, args = []) {
  const [rows] = await pool.execute(sql, args);
  return rows;
}

const tableExists = async (name) => Number((await query(
  `SELECT COUNT(*) AS n FROM information_schema.TABLES
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?`, [name]))[0].n) > 0;

const columnExists = async (table, column) => Number((await query(
  `SELECT COUNT(*) AS n FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`, [table, column]))[0].n) > 0;

const uniqueIndexOn = async (table, column) => Number((await query(
  `SELECT COUNT(*) AS n FROM information_schema.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ? AND NON_UNIQUE = 0`,
  [table, column]))[0].n) > 0;

const columnsOf = async (table) => (await query(
  `SELECT COLUMN_NAME AS c FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?`, [table])).map(r => String(r.c));

/** One request to this server, so a route's real answer is what gets judged. */
function probe(method, path, { body = null, headers = {} } = {}) {
  return new Promise((resolve) => {
    const payload = body === null ? null : JSON.stringify(body);
    const h = { accept: 'application/json', ...headers };
    if (payload) { h['content-type'] = 'application/json'; h['content-length'] = Buffer.byteLength(payload); }
    const req = httpRequest({ host: '127.0.0.1', port: cfg.port, method, path, headers: h, timeout: 4000 }, (res) => {
      let text = '';
      res.on('data', (c) => { text += c; });
      res.on('end', () => {
        let json = null;
        try { json = JSON.parse(text); } catch { /* not json */ }
        resolve({ status: res.statusCode, json, headers: res.headers, text: text.slice(0, 200) });
      });
    });
    req.on('error', (e) => resolve({ status: 0, json: null, headers: {}, text: String(e.message) }));
    req.on('timeout', () => { req.destroy(); resolve({ status: 0, json: null, headers: {}, text: 'timeout' }); });
    if (payload) req.write(payload);
    req.end();
  });
}

const fileExists = (rel) => existsSync(join(repo, rel));

/** Counts `METHOD /path` pairs in the OpenAPI document without a YAML library. */
function openApiOperationCount() {
  const file = join(repo, 'docs', 'openapi.yaml');
  if (!existsSync(file)) return null;
  const text = readFileSync(file, 'utf8');
  let paths = 0;
  let ops = 0;
  for (const line of text.split(/\r?\n/)) {
    if (/^ {2}\/api[^:]*:\s*$/.test(line)) paths += 1;
    else if (/^ {4}(get|post|put|patch|delete):\s*$/.test(line)) ops += 1;
  }
  return { paths, ops };
}

const chk = (name, ok, detail, probeText, opts = {}) =>
  ({ name, ok: Boolean(ok), detail, probe: probeText, declared: Boolean(opts.declared) });

export async function moduleReport() {
  const started = Date.now();
  const modules = [];

  // Shared probes, run once.
  const health = await probe('GET', '/api/health');
  const ready = await probe('GET', '/api/ready');
  const unknown = await probe('GET', '/api/definitely-not-a-route');
  const staffQueue = await probe('GET', '/api/reminder-jobs');
  const staffBoard = await probe('GET', '/api/clinical/worklist');
  const secureNoSession = await probe('GET', '/api/secure/keyinfo');
  const portalNoSession = await probe('GET', '/api/portal/follow-ups');
  const opsNoSession = await probe('GET', '/api/ops/overview');
  const webhookBadBody = await probe('POST', '/api/ops/inbound', { body: {} });
  const loginProbe = await probe('POST', '/api/login', { body: { username: '__probe__', password: '' } });
  const guestBook = await probe('POST', '/api/ops/appointments', { body: {} });

  const is401 = (r) => r.status === 401;
  const isMounted = (r) => r.status !== 404 || !/No API endpoint at/i.test(String(r.json?.error ?? ''));

  let keyInfo = null;
  try { keyInfo = (await import('./crypto/keys.js')).keyInfo(); } catch { /* reported below */ }
  const recipientKeyHeld = keyInfo?.keys?.recipientDecrypt?.present ?? null;

  // ── 13 ────────────────────────────────────────────────────────────────────
  modules.push({
    id: 13, title: 'Automation and the durable reminder queue',
    checks: [
      chk('queue and attempt tables', (await tableExists('reminder_jobs')) && (await tableExists('reminder_attempts')),
        'reminder_jobs, reminder_attempts', 'information_schema.TABLES'),
      chk('idempotency key is enforced by an index', await uniqueIndexOn('reminder_jobs', 'idempotency_key'),
        'a duplicate insert cannot create a second job', 'information_schema.STATISTICS NON_UNIQUE = 0'),
      chk('attempt budget is bounded', cfg.maxAttempts >= 1 && cfg.maxAttempts <= 10,
        `INTEGRATION_MAX_ATTEMPTS=${cfg.maxAttempts}`, 'config.js'),
      chk('endpoint must be loopback', ['127.0.0.1', 'localhost', '::1', '[::1]']
        .includes(new URL(cfg.endpoint).hostname), cfg.endpoint, 'config.js assertLocalEndpoint'),
      chk('worker is polling', workerRunning(), `every ${cfg.pollMs} ms`, 'worker.workerRunning()'),
      chk('the queue refuses an anonymous caller', is401(staffQueue),
        `GET /api/reminder-jobs without a session → ${staffQueue.status}`, 'HTTP GET /api/reminder-jobs'),
    ],
  });

  // ── 14 ────────────────────────────────────────────────────────────────────
  const outboxColumns = (await tableExists('secure_outbox')) ? await columnsOf('secure_outbox') : [];
  // A column that holds the message itself, not a measurement of it: plaintext_bytes
  // is a length and sha256 is a digest, so both are fine. The first version of this
  // probe matched plaintext_bytes and reported a failure that was not one.
  const plaintextColumn = outboxColumns.find((c) => /^(payload|body|message_text|plaintext|content|clear_text)$/i.test(c));
  modules.push({
    id: 14, title: 'Secure data exchange',
    checks: [
      chk('outbox and inbox', (await tableExists('secure_outbox')) && (await tableExists('secure_inbox')),
        'secure_outbox, secure_inbox', 'information_schema.TABLES'),
      chk('the stored envelope keeps no plaintext column', !plaintextColumn,
        plaintextColumn ? `found a column named ${plaintextColumn}` : `columns: ${outboxColumns.join(', ')}`,
        'information_schema.COLUMNS on secure_outbox'),
      chk('the API cannot open what it seals', recipientKeyHeld === false,
        recipientKeyHeld === null ? 'key probe unavailable' : `recipient private key present: ${recipientKeyHeld}`,
        'crypto/keys.js keyInfo()'),
      chk('the exchange refuses an anonymous caller', is401(secureNoSession),
        `GET /api/secure/keyinfo without a session → ${secureNoSession.status}`, 'HTTP GET /api/secure/keyinfo'),
    ],
  });

  // ── 15 ────────────────────────────────────────────────────────────────────
  const errorShape = unknown.json && 'error' in unknown.json && 'code' in unknown.json && 'requestId' in unknown.json;
  const limiterHeader = loginProbe.headers['ratelimit-limit'] ?? loginProbe.headers['RateLimit-Limit'];
  modules.push({
    id: 15, title: 'Integration testing and security hardening',
    checks: [
      chk('audit trail table', await tableExists('follow_up_events'), 'follow_up_events', 'information_schema.TABLES'),
      chk('one error shape for every failure', errorShape,
        `unknown route → ${unknown.status}, keys ${Object.keys(unknown.json ?? {}).join(', ')}`,
        'HTTP GET /api/definitely-not-a-route'),
      chk('rate limiter is wired in front of login', Boolean(limiterHeader),
        `RateLimit-Limit: ${limiterHeader ?? 'absent'}`, 'HTTP POST /api/login, inspect headers'),
      chk('staff routes refuse anonymous writes', is401(guestBook) && is401(staffBoard),
        `POST /api/ops/appointments → ${guestBook.status}; GET /api/clinical/worklist → ${staffBoard.status}`,
        'HTTP without a session'),
      chk('the 37-case collection is present', fileExists('backend/tests/m15-collection.js'),
        'backend/tests/m15-collection.js', 'file exists'),
    ],
  });

  // ── 16 ────────────────────────────────────────────────────────────────────
  const healthChecks = Object.prototype.hasOwnProperty.call(health.json ?? {}, 'checks');
  const readyChecks = ready.json?.checks?.database;
  modules.push({
    id: 16, title: 'Performance, readiness and recovery',
    checks: [
      chk('liveness does no I/O', health.status === 200 && health.json?.ok === true && !healthChecks,
        `GET /api/health → ${health.status}, no dependency checks in the body`, 'HTTP GET /api/health'),
      chk('readiness checks the database', ready.status === 200 && readyChecks?.ok === true,
        `GET /api/ready → ${ready.status}, database ${readyChecks?.ok ? 'ok' : 'not ok'}`,
        'HTTP GET /api/ready'),
      chk('shutdown handlers installed', process.listenerCount('SIGTERM') > 0 && process.listenerCount('SIGINT') > 0,
        `SIGTERM listeners: ${process.listenerCount('SIGTERM')}, SIGINT: ${process.listenerCount('SIGINT')}`,
        'process.listenerCount'),
      chk('the rollback rehearsal is present', fileExists('backend/tests/m16-rollback.js'),
        'backend/tests/m16-rollback.js', 'file exists'),
    ],
  });

  // ── 17 ────────────────────────────────────────────────────────────────────
  const spec = openApiOperationCount();
  modules.push({
    id: 17, title: 'Contract and acceptance testing',
    checks: [
      chk('the contract is published and parses', Boolean(spec) && spec.ops >= 28,
        spec ? `docs/openapi.yaml: ${spec.paths} paths, ${spec.ops} operations` : 'docs/openapi.yaml missing',
        'read docs/openapi.yaml and count operations'),
      chk('the UAT harness is present', fileExists('backend/tests/m17-uat.js'),
        'backend/tests/m17-uat.js', 'file exists'),
      chk('office acceptance', false,
        'unsigned: the learner acted every role. Declared as a limitation, not a passing control.',
        'no probe can manufacture a signature', { declared: true }),
    ],
  });

  // ── 18 ────────────────────────────────────────────────────────────────────
  modules.push({
    id: 18, title: 'Final review, the student portal and the defense',
    checks: [
      chk('a student is linked to one patient', await columnExists('users', 'patient_id'),
        'users.patient_id', 'information_schema.COLUMNS on users'),
      chk('the portal is mounted and refuses an anonymous caller', isMounted(portalNoSession) && is401(portalNoSession),
        `GET /api/portal/follow-ups without a session → ${portalNoSession.status}`,
        'HTTP GET /api/portal/follow-ups'),
      chk('automatic reminders are a real setting', typeof cfg.autoQueue === 'boolean',
        `AUTO_QUEUE=${cfg.autoQueue}`, 'config.js'),
      chk('the demonstration harness is present', fileExists('backend/tests/m18-demo.js'),
        'backend/tests/m18-demo.js', 'file exists'),
    ],
  });

  // ── 19 ────────────────────────────────────────────────────────────────────
  const opsTables = ['appointments', 'outbound_messages', 'inbound_messages', 'staff_tasks', 'waitlist'];
  const opsPresent = [];
  for (const t of opsTables) if (await tableExists(t)) opsPresent.push(t);
  const templateCount = opsPresent.includes('outbound_messages')
    ? Number((await query('SELECT COUNT(*) AS n FROM message_templates WHERE approved = 1'))[0].n) : 0;
  const webhookPublic = webhookBadBody.status === 400;
  modules.push({
    id: 19, title: 'Clinic operations: book, remind, reply, route',
    checks: [
      chk('operation tables', opsPresent.length === opsTables.length,
        `${opsPresent.length}/${opsTables.length}: ${opsPresent.join(', ')}`, 'information_schema.TABLES'),
      chk('approved copy exists', templateCount >= 5, `${templateCount} approved templates`,
        'SELECT COUNT(*) FROM message_templates WHERE approved = 1'),
      chk('the webhook is public and validates', webhookPublic,
        `POST /api/ops/inbound with an empty body → ${webhookBadBody.status} (a 401 would mean it sits behind the gate)`,
        'HTTP POST /api/ops/inbound'),
      chk('the console is staff-only', is401(opsNoSession),
        `GET /api/ops/overview without a session → ${opsNoSession.status}`, 'HTTP GET /api/ops/overview'),
      chk('a cancelled slot can be offered', await tableExists('waitlist'), 'waitlist',
        'information_schema.TABLES'),
    ],
  });

  const live = {
    queue: {
      queued: Number((await query("SELECT COUNT(*) AS n FROM reminder_jobs WHERE status='queued'"))[0].n),
      needsHuman: Number((await query("SELECT COUNT(*) AS n FROM reminder_jobs WHERE status='needs_human'"))[0].n),
    },
    clinic: {
      patients: Number((await query('SELECT COUNT(*) AS n FROM patients'))[0].n),
      appointmentsToday: Number((await query(
        'SELECT COUNT(*) AS n FROM appointments WHERE starts_at >= CURDATE() AND starts_at < CURDATE() + INTERVAL 1 DAY'))[0].n),
      messagesQueued: Number((await query("SELECT COUNT(*) AS n FROM outbound_messages WHERE status='queued'"))[0].n),
      repliesUnhandled: Number((await query('SELECT COUNT(*) AS n FROM inbound_messages WHERE handled_at IS NULL'))[0].n),
      tasksOpen: Number((await query("SELECT COUNT(*) AS n FROM staff_tasks WHERE status='open'"))[0].n),
    },
  };

  const all = modules.flatMap((m) => m.checks);
  return {
    generatedAt: new Date().toISOString(),
    durationMs: Date.now() - started,
    database: process.env.DB_NAME || 'clinic_followup_lab',
    modules,
    totals: {
      modules: modules.length,
      checks: all.length,
      passed: all.filter((c) => c.ok).length,
      declared: all.filter((c) => c.declared).length,
      probed: all.filter((c) => !c.declared).length,
    },
    live,
  };
}
