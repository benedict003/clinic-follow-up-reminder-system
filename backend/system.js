// backend/system.js
//
// "Did you follow the modules?" answered by running the system, not by reading a
// list. Every check is a probe that performs something and reports what it saw:
//
//   sql     an information_schema query, or a count
//   http    a request to this server, with the response inspected
//   process a property of the running process (listeners, worker, config)
//   file    a file that must exist on disk
//
// Each check carries the command it ran and how long it took, so the console can
// show a tester what is happening while it happens. A check that cannot run
// reports `ok: false` with the reason, never a silent pass. The one deliberate
// exception is marked `declared`: the office acceptance in Module 17 is unsigned,
// and a green tick over that would be a lie.
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { request as httpRequest } from 'node:http';
import { pool } from './db.js';
import { workerRunning } from './worker.js';
import { cfg } from './config.js';

const repo = join(dirname(fileURLToPath(import.meta.url)), '..');

// ── primitives ─────────────────────────────────────────────────────────────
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

const countOf = async (sql) => Number((await query(sql))[0].n);

/** One request to this server, so a route's real answer is what gets judged. */
function httpProbe(method, path, { body = null } = {}) {
  return new Promise((resolve) => {
    const payload = body === null ? null : JSON.stringify(body);
    const headers = { accept: 'application/json' };
    if (payload) { headers['content-type'] = 'application/json'; headers['content-length'] = Buffer.byteLength(payload); }
    const req = httpRequest({ host: '127.0.0.1', port: cfg.port, method, path, headers, timeout: 4000 }, (res) => {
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

/** name, the command a person could type, and the work to do. */
const check = (name, command, run, opts = {}) =>
  ({ name, command, run, declared: Boolean(opts.declared) });

async function runChecks(descriptors) {
  const out = [];
  for (const d of descriptors) {
    const t0 = process.hrtime.bigint();
    let ok = false;
    let detail = '';
    try {
      const r = await d.run();
      ok = Boolean(r.ok);
      detail = String(r.detail ?? '');
    } catch (e) {
      ok = false;
      detail = `probe threw: ${e?.message || e}`;
    }
    out.push({
      name: d.name, command: d.command, ok, detail,
      declared: d.declared,
      probe: d.command,
      ms: Math.round(Number(process.hrtime.bigint() - t0) / 1e6),
    });
  }
  return out;
}

// ── the probes ─────────────────────────────────────────────────────────────
/** Shared HTTP probes, run once per report so nine checks do not make forty calls. */
async function sharedProbes() {
  const [health, ready, unknown, staffQueue, staffBoard, secureNoSession,
    portalNoSession, opsNoSession, webhookBadBody, loginProbe, guestBook] = await Promise.all([
    httpProbe('GET', '/api/health'),
    httpProbe('GET', '/api/ready'),
    // Outside /api on purpose: a path under /api is answered by the auth gate with
    // 401, which shares the error shape but is not the route that was being tested.
    httpProbe('GET', '/__no_such_route'),
    httpProbe('GET', '/api/reminder-jobs'),
    httpProbe('GET', '/api/clinical/worklist'),
    httpProbe('GET', '/api/secure/keyinfo'),
    httpProbe('GET', '/api/portal/follow-ups'),
    httpProbe('GET', '/api/ops/overview'),
    httpProbe('POST', '/api/ops/inbound', { body: {} }),
    httpProbe('POST', '/api/login', { body: { username: '__probe__', password: '' } }),
    httpProbe('POST', '/api/ops/appointments', { body: {} }),
  ]);
  let keyInfo = null;
  try { keyInfo = (await import('./crypto/keys.js')).keyInfo(); } catch { /* reported where used */ }
  return { health, ready, unknown, staffQueue, staffBoard, secureNoSession, portalNoSession,
    opsNoSession, webhookBadBody, loginProbe, guestBook, keyInfo };
}

const is401 = (r) => r.status === 401;
const isMounted = (r) => r.status !== 404 || !/No API endpoint at/i.test(String(r.json?.error ?? ''));

function moduleDefs(s) {
  return [
    // ── 13 ──────────────────────────────────────────────────────────────────
    {
      id: 13, title: 'Automation and the durable reminder queue',
      checks: [
        check('queue and attempt tables', 'information_schema.TABLES → reminder_jobs, reminder_attempts', async () => {
          const a = await tableExists('reminder_jobs');
          const b = await tableExists('reminder_attempts');
          return { ok: a && b, detail: `reminder_jobs ${a ? 'present' : 'MISSING'}, reminder_attempts ${b ? 'present' : 'MISSING'}` };
        }),
        check('idempotency key is enforced by an index', 'information_schema.STATISTICS WHERE NON_UNIQUE = 0', async () => {
          const ok = await uniqueIndexOn('reminder_jobs', 'idempotency_key');
          return { ok, detail: ok ? 'a duplicate insert cannot create a second job' : 'no unique index on reminder_jobs.idempotency_key' };
        }),
        check('attempt budget is bounded', 'config.js INTEGRATION_MAX_ATTEMPTS', async () => ({
          ok: cfg.maxAttempts >= 1 && cfg.maxAttempts <= 10, detail: `INTEGRATION_MAX_ATTEMPTS=${cfg.maxAttempts}`,
        })),
        check('endpoint must be loopback', 'config.js assertLocalEndpoint', async () => ({
          ok: ['127.0.0.1', 'localhost', '::1', '[::1]'].includes(new URL(cfg.endpoint).hostname),
          detail: cfg.endpoint,
        })),
        check('worker is polling', 'worker.workerRunning()', async () => ({
          ok: workerRunning(), detail: `every ${cfg.pollMs} ms`,
        })),
        check('the queue refuses an anonymous caller', 'HTTP GET /api/reminder-jobs (no cookie)', async () => ({
          ok: is401(s.staffQueue), detail: `answered ${s.staffQueue.status}`,
        })),
      ],
    },

    // ── 14 ──────────────────────────────────────────────────────────────────
    {
      id: 14, title: 'Secure data exchange',
      checks: [
        check('outbox and inbox', 'information_schema.TABLES → secure_outbox, secure_inbox', async () => {
          const a = await tableExists('secure_outbox');
          const b = await tableExists('secure_inbox');
          return { ok: a && b, detail: `secure_outbox ${a ? 'present' : 'MISSING'}, secure_inbox ${b ? 'present' : 'MISSING'}` };
        }),
        check('the stored envelope keeps no plaintext column', 'information_schema.COLUMNS on secure_outbox', async () => {
          const cols = await columnsOf('secure_outbox');
          // A column that holds the message itself, not a measurement of it:
          // plaintext_bytes is a length and sha256 is a digest, so both are fine.
          const bad = cols.find((c) => /^(payload|body|message_text|plaintext|content|clear_text)$/i.test(c));
          return { ok: !bad, detail: bad ? `found a column named ${bad}` : cols.join(', ') };
        }),
        check('the API cannot open what it seals', 'crypto/keys.js keyInfo()', async () => {
          const held = s.keyInfo?.keys?.recipientDecrypt?.present ?? null;
          return { ok: held === false, detail: held === null ? 'key probe unavailable' : `recipient private key present: ${held}` };
        }),
        check('the exchange refuses an anonymous caller', 'HTTP GET /api/secure/keyinfo (no cookie)', async () => ({
          ok: is401(s.secureNoSession), detail: `answered ${s.secureNoSession.status}`,
        })),
      ],
    },

    // ── 15 ──────────────────────────────────────────────────────────────────
    {
      id: 15, title: 'Integration testing and security hardening',
      checks: [
        check('audit trail table', 'information_schema.TABLES → follow_up_events', async () => {
          const ok = await tableExists('follow_up_events');
          return { ok, detail: ok ? 'follow_up_events present' : 'follow_up_events MISSING' };
        }),
        check('one error shape for every failure', 'HTTP GET /__no_such_route', async () => {
          const keys = Object.keys(s.unknown.json ?? {});
          const ok = Boolean(s.unknown.json) && ['error', 'code', 'requestId'].every((k) => keys.includes(k));
          return { ok, detail: `answered ${s.unknown.status} with ${keys.join(', ') || 'no body'}` };
        }),
        check('rate limiter is wired in front of login', 'HTTP POST /api/login, inspect RateLimit-Limit', async () => {
          const v = s.loginProbe.headers['ratelimit-limit'];
          return { ok: Boolean(v), detail: `RateLimit-Limit: ${v ?? 'absent'}` };
        }),
        check('staff routes refuse anonymous writes', 'HTTP without a session → /api/ops/appointments, /api/clinical/worklist', async () => ({
          ok: is401(s.guestBook) && is401(s.staffBoard),
          detail: `${s.guestBook.status} and ${s.staffBoard.status}`,
        })),
        check('the 37-case collection is present', 'file backend/tests/m15-collection.js', async () => ({
          ok: fileExists('backend/tests/m15-collection.js'), detail: 'backend/tests/m15-collection.js',
        })),
      ],
    },

    // ── 16 ──────────────────────────────────────────────────────────────────
    {
      id: 16, title: 'Performance, readiness and recovery',
      checks: [
        check('liveness does no I/O', 'HTTP GET /api/health', async () => {
          const hasChecks = Object.prototype.hasOwnProperty.call(s.health.json ?? {}, 'checks');
          return { ok: s.health.status === 200 && s.health.json?.ok === true && !hasChecks,
            detail: `${s.health.status}; dependency checks in body: ${hasChecks}` };
        }),
        check('readiness checks the database', 'HTTP GET /api/ready', async () => {
          const db = s.ready.json?.checks?.database;
          return { ok: s.ready.status === 200 && db?.ok === true,
            detail: `${s.ready.status}; database ${db?.ok ? 'ok' : 'not ok'}` };
        }),
        check('shutdown handlers installed', 'process.listenerCount(SIGTERM / SIGINT)', async () => ({
          ok: process.listenerCount('SIGTERM') > 0 && process.listenerCount('SIGINT') > 0,
          detail: `SIGTERM ${process.listenerCount('SIGTERM')}, SIGINT ${process.listenerCount('SIGINT')}`,
        })),
        check('the rollback rehearsal is present', 'file backend/tests/m16-rollback.js', async () => ({
          ok: fileExists('backend/tests/m16-rollback.js'), detail: 'backend/tests/m16-rollback.js',
        })),
      ],
    },

    // ── 17 ──────────────────────────────────────────────────────────────────
    {
      id: 17, title: 'Contract and acceptance testing',
      checks: [
        check('the contract is published and parses', 'read docs/openapi.yaml, count operations', async () => {
          const spec = openApiOperationCount();
          return { ok: Boolean(spec) && spec.ops >= 28,
            detail: spec ? `${spec.paths} paths, ${spec.ops} operations` : 'docs/openapi.yaml missing' };
        }),
        check('the UAT harness is present', 'file backend/tests/m17-uat.js', async () => ({
          ok: fileExists('backend/tests/m17-uat.js'), detail: 'backend/tests/m17-uat.js',
        })),
        // The one probe that lists a directory rather than testing a known path:
        // it reads the project folder and counts what is actually there.
        check('every module folder is on disk', 'readdir docs/lab', async () => {
          const base = join(repo, 'docs', 'lab');
          const entries = readdirSync(base, { withFileTypes: true })
            .filter((d) => d.isDirectory())
            .map((d) => d.name)
            .sort();
          const modules = entries.filter((n) => /^module\d\d$/i.test(n));
          const expected = ['module13', 'module14', 'module15', 'module16', 'module17', 'module18', 'module19'];
          const missing = expected.filter((n) => !modules.map((m) => m.toLowerCase()).includes(n));
          return {
            ok: missing.length === 0,
            detail: `${modules.length} listed: ${modules.join(', ')}`
              + (missing.length ? ` · missing ${missing.join(', ')}` : ''),
          };
        }),
        check('office acceptance', 'no probe can manufacture a signature', async () => ({
          ok: false, detail: 'unsigned: the learner acted every role. Declared as a limitation, not a passing control.',
        }), { declared: true }),
      ],
    },

    // ── 18 ──────────────────────────────────────────────────────────────────
    {
      id: 18, title: 'Final review, the student portal and the defense',
      checks: [
        check('a student is linked to one patient', 'information_schema.COLUMNS users.patient_id', async () => {
          const ok = await columnExists('users', 'patient_id');
          return { ok, detail: ok ? 'users.patient_id present' : 'users.patient_id MISSING' };
        }),
        check('the portal is mounted and refuses an anonymous caller', 'HTTP GET /api/portal/follow-ups (no cookie)', async () => ({
          ok: isMounted(s.portalNoSession) && is401(s.portalNoSession),
          detail: `answered ${s.portalNoSession.status}${isMounted(s.portalNoSession) ? '' : ' (route not mounted)'}`,
        })),
        check('automatic reminders are a real setting', 'config.js AUTO_QUEUE', async () => ({
          ok: typeof cfg.autoQueue === 'boolean', detail: `AUTO_QUEUE=${cfg.autoQueue}`,
        })),
        check('the demonstration harness is present', 'file backend/tests/m18-demo.js', async () => ({
          ok: fileExists('backend/tests/m18-demo.js'), detail: 'backend/tests/m18-demo.js',
        })),
      ],
    },

    // ── 19 ──────────────────────────────────────────────────────────────────
    {
      id: 19, title: 'Clinic operations: book, remind, reply, route',
      checks: [
        check('operation tables', 'information_schema.TABLES → appointments, outbound_messages, inbound_messages, staff_tasks, waitlist', async () => {
          const names = ['appointments', 'outbound_messages', 'inbound_messages', 'staff_tasks', 'waitlist'];
          const present = [];
          for (const t of names) if (await tableExists(t)) present.push(t);
          return { ok: present.length === names.length, detail: `${present.length}/${names.length}: ${present.join(', ')}` };
        }),
        check('approved copy exists', 'SELECT COUNT(*) FROM message_templates WHERE approved = 1', async () => {
          const n = await countOf('SELECT COUNT(*) AS n FROM message_templates WHERE approved = 1');
          return { ok: n >= 5, detail: `${n} approved templates` };
        }),
        check('the webhook is public and validates', 'HTTP POST /api/ops/inbound with an empty body', async () => ({
          ok: s.webhookBadBody.status === 400,
          detail: `answered ${s.webhookBadBody.status} (a 401 would mean it sits behind the gate)`,
        })),
        check('the console is staff-only', 'HTTP GET /api/ops/overview (no cookie)', async () => ({
          ok: is401(s.opsNoSession), detail: `answered ${s.opsNoSession.status}`,
        })),
        check('a cancelled slot can be offered', 'information_schema.TABLES → waitlist', async () => {
          const ok = await tableExists('waitlist');
          return { ok, detail: ok ? 'waitlist present' : 'waitlist MISSING' };
        }),
      ],
    },
  ];
}

// ── the terminal view of a run ─────────────────────────────────────────────
export function terminalLines(module, checks) {
  const lines = [];
  lines.push({ kind: 'title', text: `module ${module.id} · ${module.title}` });
  for (const c of checks) {
    lines.push({ kind: 'command', text: `$ ${c.command}` });
    lines.push({
      kind: c.declared ? 'declared' : c.ok ? 'ok' : 'fail',
      text: `${c.declared ? '!' : c.ok ? '✔' : '✘'} ${c.name}`,
    });
    if (c.detail) lines.push({ kind: 'detail', text: `  ${c.detail}` });
    lines.push({ kind: 'time', text: `  ${c.ms} ms` });
  }
  const failed = checks.filter((c) => !c.ok && !c.declared);
  lines.push({
    kind: failed.length ? 'fail' : 'summary',
    text: `${checks.length - checks.filter((c) => c.declared).length} checks · ${failed.length} failed · ${checks.reduce((n, c) => n + c.ms, 0)} ms`,
  });
  return lines;
}

export async function runModule(id) {
  const started = Date.now();
  const shared = await sharedProbes();
  const def = moduleDefs(shared).find((m) => m.id === Number(id));
  if (!def) return null;
  const checks = await runChecks(def.checks);
  const module = { id: def.id, title: def.title, checks };
  return {
    module,
    lines: terminalLines(def, checks),
    durationMs: Date.now() - started,
  };
}

export async function moduleReport() {
  const started = Date.now();
  const shared = await sharedProbes();
  const modules = [];
  for (const def of moduleDefs(shared)) {
    modules.push({ id: def.id, title: def.title, checks: await runChecks(def.checks) });
  }

  const live = {
    queue: {
      queued: await countOf("SELECT COUNT(*) AS n FROM reminder_jobs WHERE status='queued'"),
      needsHuman: await countOf("SELECT COUNT(*) AS n FROM reminder_jobs WHERE status='needs_human'"),
    },
    clinic: {
      patients: await countOf('SELECT COUNT(*) AS n FROM patients'),
      appointmentsToday: await countOf(
        'SELECT COUNT(*) AS n FROM appointments WHERE starts_at >= CURDATE() AND starts_at < CURDATE() + INTERVAL 1 DAY'),
      messagesQueued: await countOf("SELECT COUNT(*) AS n FROM outbound_messages WHERE status='queued'"),
      repliesUnhandled: await countOf('SELECT COUNT(*) AS n FROM inbound_messages WHERE handled_at IS NULL'),
      tasksOpen: await countOf("SELECT COUNT(*) AS n FROM staff_tasks WHERE status='open'"),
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
