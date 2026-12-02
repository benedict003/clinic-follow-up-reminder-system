// backend/tests/m18-demo.js
//
// Module 18: the final demonstration, as one repeatable record.
//
// Eleven acts, in the order a panel would meet them: the operational questions,
// sign-in, the board, a follow-up created, a reminder the clinic queued by
// itself, delivery, the contact that was logged, a role refused, a record sealed
// and received by the partner, two kinds of failure, the recovery, and the
// student who can see only their own row.
//
// Every act writes its expected result in the source before the call, then the
// observed result beside it. A failure is kept in the record, not edited out.
//
// It owns everything it touches:
//   database   clinic_followup_m18   (dropped and rebuilt at the start)
//   API        127.0.0.1:3418
//   gateway    127.0.0.1:4798        (this process, modes ok / 503 / 400)
//   receiver   127.0.0.1:4444        (scripts/partner-receiver.js)
//
//   node --env-file=.env tests/m18-demo.js --label 01-defense
//
// Expected: 11/11 acts, evidence in docs/lab/module18/evidence/01-defense/.
import http from 'node:http';
import https from 'node:https';
import mysql from 'mysql2/promise';
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes, scryptSync } from 'node:crypto';

const here = dirname(fileURLToPath(import.meta.url));
const backendDir = join(here, '..');
const repoDir = join(backendDir, '..');

const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i > -1 ? process.argv[i + 1] : d; };
const LABEL = arg('label', '01-defense');
const TEST_DB = 'clinic_followup_m18';
const PORT = 3418;
const BASE = `http://127.0.0.1:${PORT}`;
const STUB_PORT = 4798;
const RECEIVER_PORT = 4444;
const PASSWORD = process.env.LAB_PASSWORD || 'lab-password-2026';
const OUT = join(repoDir, 'docs', 'lab', 'module18', 'evidence', LABEL);

const dbCfg = {
  host: process.env.DB_HOST || '127.0.0.1',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
};

mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = {
  label: LABEL,
  ranAt: new Date().toISOString(),
  environment: {
    node: process.version,
    platform: `${process.platform} ${process.arch}`,
    database: TEST_DB,
    ports: { api: PORT, gateway: STUB_PORT, receiver: RECEIVER_PORT },
  },
  acts: [],
  summary: {},
  transcript: [],
};

const say = (line) => { results.transcript.push(line); console.log(line); };

// ── HTTP ───────────────────────────────────────────────────────────────────
const agent = new http.Agent({ keepAlive: true, maxSockets: 8 });

function request(method, path, { cookie, csrf, body } = {}) {
  return new Promise((resolve) => {
    const payload = body === undefined || body === null ? undefined : JSON.stringify(body);
    const headers = { accept: 'application/json' };
    if (cookie) headers.cookie = cookie;
    if (csrf) headers['x-csrf-token'] = csrf;
    if (payload) {
      headers['content-type'] = 'application/json';
      headers['content-length'] = Buffer.byteLength(payload);
      headers.origin = BASE;
    }
    const t0 = process.hrtime.bigint();
    const req = http.request({ host: '127.0.0.1', port: PORT, method, path, agent, headers }, (res) => {
      let text = '';
      res.on('data', (c) => { text += c; });
      res.on('end', () => {
        let data = null;
        try { data = JSON.parse(text); } catch { /* non-JSON */ }
        resolve({
          status: res.statusCode,
          data,
          text,
          ms: Math.round(Number(process.hrtime.bigint() - t0) / 1e6),
          setCookie: res.headers['set-cookie'] || [],
        });
      });
    });
    req.on('error', (e) => resolve({ status: 0, data: null, text: String(e.message), ms: 0, setCookie: [] }));
    if (payload) req.write(payload);
    req.end();
  });
}

async function signIn(username) {
  const res = await request('POST', '/api/login', { body: { username, password: PASSWORD } });
  const cookie = (res.setCookie.join('; ').match(/cfr_session=[a-f0-9]{64}/) || [])[0];
  return { cookie, csrf: res.data?.csrfToken, status: res.status, user: res.data?.user };
}

async function waitFor(label, fn, { timeoutMs = 15000, everyMs = 200 } = {}) {
  const started = Date.now();
  let last = null;
  while (Date.now() - started < timeoutMs) {
    last = await fn();
    if (last) return { found: last, waitedMs: Date.now() - started };
    await sleep(everyMs);
  }
  return { found: null, waitedMs: Date.now() - started, last };
}

// ── stub gateway ───────────────────────────────────────────────────────────
let gatewayMode = 'ok';
const gatewayCalls = [];
const stub = http.createServer((req, res) => {
  let raw = '';
  req.on('data', (c) => { raw += c; });
  req.on('end', () => {
    if (req.url === '/_/mode' && req.method === 'POST') {
      try { gatewayMode = JSON.parse(raw).mode || 'ok'; } catch { gatewayMode = 'ok'; }
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ mode: gatewayMode }));
      return;
    }
    gatewayCalls.push({ at: new Date().toISOString(), mode: gatewayMode, idempotencyKey: req.headers['idempotency-key'] ?? null });
    const reply = () => {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ ok: true, receipt: `gw-${gatewayCalls.length}` }));
    };
    if (gatewayMode === 'slow') { setTimeout(reply, 600); return; }
    if (gatewayMode === '503') {
      res.writeHead(503, { 'content-type': 'application/json', 'retry-after': '1' });
      res.end(JSON.stringify({ error: 'gateway unavailable' }));
      return;
    }
    if (gatewayMode === '400') {
      res.writeHead(400, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ error: 'gateway rejected the notification' }));
      return;
    }
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ ok: true, receipt: `gw-${gatewayCalls.length}` }));
  });
});

// ── processes ──────────────────────────────────────────────────────────────
let api = null;
const apiLog = [];
let newIds = [];

function startReceiver() {
  const child = spawn(process.execPath, ['--env-file=.env.receiver', 'scripts/partner-receiver.js'], {
    cwd: backendDir,
    env: {
      ...process.env,
      SECURE_PARTNER_PORT: String(RECEIVER_PORT),
      DB_NAME: TEST_DB,
      // --env-file does not override a variable that is already set, and the
      // parent process got SECURE_RECIPIENT_PRIVATE_KEY='' from .env. Without
      // this line the receiver starts keyless and answers 500, which reads in the
      // API as an unreachable partner. Found by act 9 on the first run.
      SECURE_RECIPIENT_PRIVATE_KEY: 'keys/recipient-private.pem',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.ready = false;
  const onData = (b) => {
    for (const l of b.toString().split('\n')) {
      if (l.includes('"partner.started"')) child.ready = true;
    }
  };
  child.stdout.on('data', onData);
  child.stderr.on('data', onData);
  return child;
}

function startApi() {
  const child = spawn(process.execPath, ['--env-file=.env', 'server.js'], {
    cwd: backendDir,
    env: {
      ...process.env,
      DB_NAME: TEST_DB,
      PORT: String(PORT),
      INTEGRATION_ENDPOINT: `http://127.0.0.1:${STUB_PORT}/notify`,
      INTEGRATION_POLL_MS: '250',
      INTEGRATION_TIMEOUT_MS: '1500',
      INTEGRATION_MAX_ATTEMPTS: '3',
      INTEGRATION_BACKOFF_MS: '100',
      INTEGRATION_MAX_BACKOFF_MS: '300',
      // The only suite that runs with the clinic reminding by itself.
      AUTO_QUEUE: 'true',
      AUTO_QUEUE_BATCH: '10',
      SECURE_PARTNER_URL: `https://localhost:${RECEIVER_PORT}/receive`,
      SECURE_PARTNER_CA: 'tls/partner.pem',
      SECURE_PARTNER_CERT: 'tls/partner.pem',
      SECURE_PARTNER_CERT_KEY: 'tls/partner-key.pem',
      SECURE_PARTNER_PORT: String(RECEIVER_PORT),
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const onData = (b) => { for (const l of b.toString().split('\n')) if (l.trim()) apiLog.push(l.trim()); };
  child.stdout.on('data', onData);
  child.stderr.on('data', onData);
  return child;
}

async function waitForHealth() {
  for (let i = 0; i < 80; i++) {
    try { if ((await fetch(`${BASE}/api/health`)).ok) return; } catch { /* starting */ }
    await sleep(250);
  }
  throw new Error('API did not start');
}

// ── database ───────────────────────────────────────────────────────────────
const hashPassword = (p) => {
  const salt = randomBytes(16).toString('hex');
  return `${salt}:${scryptSync(p, salt, 64).toString('hex')}`;
};

function statementsOf(text) {
  return text.split(';').map(s => s.trim()).filter(Boolean).filter((s) => {
    const first = s.split('\n').map(l => l.trim()).filter(l => l && !l.startsWith('--'))[0] || '';
    return !/^(CREATE\s+DATABASE|USE\s)/i.test(first);
  });
}

const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const shift = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return ymd(d); };

async function prepare() {
  const admin = await mysql.createConnection(dbCfg);
  await admin.query(`DROP DATABASE IF EXISTS \`${TEST_DB}\``);
  await admin.query(`CREATE DATABASE \`${TEST_DB}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
  await admin.end();

  const db = await mysql.createConnection({ ...dbCfg, database: TEST_DB });
  for (const f of ['schema.sql', 'schema-14.sql', 'schema-clinic.sql', 'schema-18.sql']) {
    for (const stmt of statementsOf(readFileSync(join(backendDir, f), 'utf8'))) await db.query(stmt);
  }

  const now = new Date().toISOString();
  // Patients first: users.patient_id is a foreign key into this table, and the
  // constraint is the point — an account cannot point at a record that is not there.
  await db.query(
    `INSERT INTO patients (id, name, category, contact_number) VALUES
       ('P1','Fictional Demo Student A','student','+63 900 200 0001'),
       ('P2','Fictional Demo Student B','student','+63 900 200 0002'),
       ('P3','Fictional Demo Employee C','employee','+63 900 200 0003')`
  );

  await db.query(
    `INSERT INTO users (username, name, role, patient_id, password_hash) VALUES
       ('doctor1','Fictional Doctor','doctor',NULL,?),
       ('nurse1','Fictional Nurse','nurse',NULL,?),
       ('student1','Fictional Demo Student A','student','P1',?),
       ('student2','Fictional Demo Student B','student','P2',?),
       ('student3','Fictional Unlinked Student','student',NULL,?)`,
    [hashPassword(PASSWORD), hashPassword(PASSWORD), hashPassword(PASSWORD),
      hashPassword(PASSWORD), hashPassword(PASSWORD)]
  );

  // Two records deliberately dated ahead: the sweep only claims what is due, so
  // these stay `scheduled` and can be closed and disclosed on their own terms.
  await db.query(
    `INSERT INTO follow_ups (patient_id, due_date, reason, created_by, created_at) VALUES
       ('P2', ?, 'Demo: physiotherapy progress check', 1, ?),
       ('P3', ?, 'Demo: annual wellness follow-up', 1, ?)`,
    [shift(7), now, shift(10), now]
  );

  const [rows] = await db.query('SELECT id FROM follow_ups ORDER BY id');
  await db.end();
  return rows.map(r => Number(r.id));
}

// ── act recording ──────────────────────────────────────────────────────────
function record(act) {
  results.acts.push(act);
  const mark = act.pass ? 'PASS' : 'FAIL';
  say(`${mark}  ${act.id.padEnd(4)} ${act.title}${act.ms !== undefined ? `  (${act.ms} ms)` : ''}`);
  if (!act.pass) say(`      observed: ${JSON.stringify(act.observed).slice(0, 500)}`);
}

async function run() {
  // 1 ─ the three operational questions
  {
    const health = await request('GET', '/api/health');
    const ready = await request('GET', '/api/ready');
    const metrics = await request('GET', '/api/metrics');
    const pass = health.status === 200 && health.data?.ok === true
      && ready.status === 200 && ready.data?.ready === true
      && metrics.status === 200 && typeof metrics.data?.requests === 'number';
    record({
      id: 'M18-1', title: 'Liveness, readiness and metrics answer separately',
      role: 'none',
      expected: 'All three 200; liveness names the service; readiness reports its dependencies; metrics reports counters.',
      observed: { health: health.status, ready: { status: ready.status, ok: ready.data?.ok, checks: ready.data?.checks },
        metrics: { status: metrics.status, requests: metrics.data?.requests, worker: metrics.data?.worker } },
      pass, ms: health.ms + ready.ms + metrics.ms,
    });
  }

  const doctor = await signIn('doctor1');
  const nurse = await signIn('nurse1');

  // 2 ─ sign-in and the CSRF rule
  {
    const noCsrf = await request('POST', '/api/follow-ups',
      { cookie: nurse.cookie, body: { patientId: 'P1', dueDate: shift(0), reason: 'no token' } });
    const pass = doctor.status === 200 && nurse.status === 200
      && doctor.user?.role === 'doctor' && nurse.user?.role === 'nurse'
      && noCsrf.status === 403 && noCsrf.data?.code === 'CSRF_INVALID';
    record({
      id: 'M18-2', title: 'Sign in works and a write without the CSRF token is refused',
      role: 'nurse',
      expected: 'Both sign-ins 200; a POST carrying only the cookie answers 403 CSRF_INVALID.',
      observed: { doctor: doctor.status, nurse: nurse.status, withoutToken: noCsrf.status, code: noCsrf.data?.code },
      pass, ms: 0,
    });
  }

  // 3 ─ the board on arrival
  {
    const board = await request('GET', '/api/clinical/worklist', { cookie: doctor.cookie });
    const c = board.data?.counts ?? {};
    const pass = board.status === 200 && Array.isArray(board.data?.overdue)
      && Array.isArray(board.data?.dueToday) && Number(c.overdue) >= 0;
    record({
      id: 'M18-3', title: 'The board names who is late and who is due today',
      role: 'doctor', expected: '200 with counts and the lists a clinician reads first.',
      observed: { status: board.status, counts: c }, pass, ms: board.ms,
    });
  }

  // 4 ─ a follow-up created, and a bad one refused
  // The partner is slow for the next three acts on purpose: it keeps the job in
  // flight while act 5 asks for the same reminder again, which is the only way to
  // show idempotency without changing the product's timing.
  gatewayMode = 'slow';
  const created = await request('POST', '/api/follow-ups', {
    cookie: nurse.cookie, csrf: nurse.csrf,
    body: { patientId: 'P1', dueDate: shift(0), reason: 'Demo: follow-up after a sprained ankle' },
  });
  const newId = created.data?.followUp?.id;
  let invalid;
  {
    invalid = await request('POST', '/api/follow-ups', {
      cookie: nurse.cookie, csrf: nurse.csrf,
      body: { patientId: 'P1', dueDate: '31-12-2026', reason: 'bad date' },
    });
    const pass = created.status === 201 && Number.isInteger(newId)
      && invalid.status === 400
      && created.data?.followUp?.status === 'scheduled';
    record({
      id: 'M18-4', title: 'A follow-up is created; an invalid date is refused before it reaches the database',
      role: 'nurse',
      expected: '201 scheduled for a valid record; 400 for a malformed date.',
      observed: { created: created.status, id: newId, invalid: invalid.status, error: invalid.data?.error },
      pass, ms: created.ms + invalid.ms,
    });
  }

  // 5 ─ the clinic queues the reminder by itself
  let jobId = null, autoWaited = 0, manual = null;
  {
    const swept = await waitFor('auto-queued', async () => {
      const list = await request('GET', '/api/reminder-jobs?limit=100', { cookie: nurse.cookie });
      return (list.data?.jobs ?? []).find(j => Number(j.followUpId) === Number(newId)) ?? null;
    }, { timeoutMs: 10000 });
    jobId = swept.found?.id ?? null;
    autoWaited = swept.waitedMs;
    // Only after the sweep produced a job does the manual call run: this is what
    // proves the queue filled without a person, and that asking again is safe.
    manual = await request('POST', '/api/reminder-jobs',
      { cookie: nurse.cookie, csrf: nurse.csrf, body: { followUpId: newId } });
    const pass = Number.isInteger(jobId) && manual.status === 200
      && manual.data?.deduplicated === true
      && Number(manual.data?.job?.id) === Number(jobId);
    record({
      id: 'M18-5', title: 'The reminder queues itself, and asking again returns the same job',
      role: 'system / nurse',
      expected: 'A job appears within one sweep with no human action; the manual POST answers 200 deduplicated with the same id.',
      observed: { jobId, waitedMs: autoWaited, manualStatus: manual.status,
        deduplicated: manual.data?.deduplicated, manualJobId: manual.data?.job?.id },
      pass, ms: autoWaited + manual.ms,
    });
  }

  // 6 ─ the gateway delivers it
  let delivered = null;
  {
    const wait = await waitFor('delivered', async () => {
      const det = await request('GET', `/api/reminder-jobs/${jobId}`, { cookie: nurse.cookie });
      return det.data?.job?.status === 'succeeded' ? det.data : null;
    }, { timeoutMs: 15000 });
    delivered = wait.found;
    const pass = delivered?.job?.status === 'succeeded'
      && Number(delivered?.attempts?.length) === 1
      && gatewayCalls.some(c => c.idempotencyKey);
    record({
      id: 'M18-6', title: 'The reminder is delivered and the attempt is recorded',
      role: 'system',
      expected: 'Job reaches succeeded on the first attempt, with one attempt row and an idempotency key at the gateway.',
      observed: { status: delivered?.job?.status, attempts: delivered?.attempts?.length,
        lastError: delivered?.job?.lastErrorCode, gatewayCalls: gatewayCalls.length },
      pass, ms: wait.waitedMs,
    });
  }

  // 7 ─ the contact that was logged
  gatewayMode = 'ok';
  {
    const contact = await request('POST', `/api/clinical/follow-ups/${newId}/contact`, {
      cookie: nurse.cookie, csrf: nurse.csrf,
      body: { outcome: 'reached', note: 'Demo: spoke to the student and confirmed the date.' },
    });
    const detail = await request('GET', `/api/clinical/follow-ups/${newId}`, { cookie: nurse.cookie });
    const ev = (detail.data?.events ?? []).find(e => e.kind === 'contacted');
    const pass = contact.status === 200 && ev?.outcome === 'reached'
      && contact.data?.followUp?.status === 'reminded';
    record({
      id: 'M18-7', title: 'The call is recorded, with who recorded it',
      role: 'nurse',
      expected: 'The follow-up stays reminded and an audit event records the outcome, the actor and the time.',
      observed: { status: contact.status, followUpStatus: contact.data?.followUp?.status,
        event: ev ? { kind: ev.kind, outcome: ev.outcome, actor: ev.actorName ?? ev.actor } : null },
      pass, ms: contact.ms + detail.ms,
    });
  }

  // 8 ─ a nurse may not close; a doctor may
  {
    const refused = await request('POST', `/api/clinical/follow-ups/${newIds[0]}/close`,
      { cookie: nurse.cookie, csrf: nurse.csrf, body: { outcome: 'attended', note: 'demo' } });
    const allowed = await request('POST', `/api/clinical/follow-ups/${newIds[0]}/close`,
      { cookie: doctor.cookie, csrf: doctor.csrf, body: { outcome: 'attended', note: 'Demo: attended and discharged.' } });
    const pass = refused.status === 403 && refused.data?.code === 'FORBIDDEN_ROLE'
      && allowed.status === 200 && allowed.data?.followUp?.status === 'closed';
    record({
      id: 'M18-8', title: 'Closing is refused to a nurse and allowed to a doctor',
      role: 'nurse / doctor',
      expected: '403 FORBIDDEN_ROLE for the nurse; 200 and status closed for the doctor.',
      observed: { refused: refused.status, code: refused.data?.code,
        allowed: allowed.status, status: allowed.data?.followUp?.status },
      pass, ms: refused.ms + allowed.ms,
    });
  }

  // 9 ─ the sealed record reaches the partner
  {
    const keyinfo = await request('GET', '/api/secure/keyinfo', { cookie: doctor.cookie });
    const send = await request('POST', `/api/secure/send/${newIds[1]}`,
      { cookie: doctor.cookie, csrf: doctor.csrf, body: {} });
    const history = await request('GET', '/api/secure/messages?limit=10', { cookie: doctor.cookie });
    const escaped = JSON.stringify(send.data?.record ?? {});
    const pass = send.status === 200 && send.data?.ok === true
      && Boolean(send.data?.receipt)
      && keyinfo.data?.keys?.recipientDecrypt?.present === false
      && !/Fictional Demo Student|sprained|physiotherapy|wellness/i.test(escaped)
      && (history.data?.messages ?? []).length >= 1;
    record({
      id: 'M18-9', title: 'A minimised record is sealed and received by the partner',
      role: 'doctor',
      expected: '200 with a partner receipt; the API holds no recipient decryption key; the returned record carries no plaintext identity.',
      observed: { status: send.status, ok: send.data?.ok, receipt: send.data?.receipt ?? null,
        recipientKeyPresent: keyinfo.data?.keys?.recipientDecrypt?.present,
        outbox: (history.data?.messages ?? []).length, error: send.data?.error ?? null,
        recordFields: Object.keys(send.data?.record ?? {}) },
      pass, ms: send.ms + history.ms,
    });
  }

  // 10a ─ a transient failure exhausts the budget
  let failureJobId = null;
  {
    gatewayMode = '503';
    const made = await request('POST', '/api/follow-ups', {
      cookie: nurse.cookie, csrf: nurse.csrf,
      body: { patientId: 'P2', dueDate: shift(0), reason: 'Demo: reminder while the gateway is down' },
    });
    const fuId = made.data?.followUp?.id;
    const wait = await waitFor('needs_human', async () => {
      const list = await request('GET', '/api/reminder-jobs?limit=100', { cookie: doctor.cookie });
      const job = (list.data?.jobs ?? []).find(j => Number(j.followUpId) === Number(fuId));
      return job?.status === 'needs_human' ? job : null;
    }, { timeoutMs: 20000 });
    failureJobId = wait.found?.id ?? null;
    const det = failureJobId
      ? await request('GET', `/api/reminder-jobs/${failureJobId}`, { cookie: doctor.cookie })
      : { data: null };
    const attempts = det.data?.attempts?.length ?? 0;
    const alerts = det.data?.alerts?.length ?? 0;
    // Not re-queued despite still being `scheduled`: its key belongs to a job.
    await sleep(800);
    const after = await request('GET', '/api/reminder-jobs?limit=100', { cookie: doctor.cookie });
    const jobsForRecord = (after.data?.jobs ?? []).filter(j => Number(j.followUpId) === Number(fuId)).length;
    const pass = made.status === 201 && failureJobId
      && det.data?.job?.status === 'needs_human' && attempts === 3
      && alerts === 1 && jobsForRecord === 1;
    record({
      id: 'M18-10a', title: 'A transient failure stops at the budget, with one alert',
      role: 'system / doctor',
      expected: 'After exactly 3 attempts the job is needs_human, exactly one doctor alert exists, and the sweep does not queue it again.',
      observed: { created: made.status, jobId: failureJobId, status: det.data?.job?.status,
        attempts, alerts, jobsForRecord, lastError: det.data?.job?.lastErrorCode },
      pass, ms: wait.waitedMs,
    });
  }

  // 10b ─ a permanent rejection escalates at once
  {
    gatewayMode = '400';
    const made = await request('POST', '/api/follow-ups', {
      cookie: nurse.cookie, csrf: nurse.csrf,
      body: { patientId: 'P1', dueDate: shift(0), reason: 'Demo: the gateway rejects this one outright' },
    });
    const fuId = made.data?.followUp?.id;
    const wait = await waitFor('escalated', async () => {
      const list = await request('GET', '/api/reminder-jobs?limit=100', { cookie: doctor.cookie });
      const job = (list.data?.jobs ?? []).find(j => Number(j.followUpId) === Number(fuId));
      return job?.status === 'needs_human' ? job : null;
    }, { timeoutMs: 15000 });
    const det = wait.found
      ? await request('GET', `/api/reminder-jobs/${wait.found.id}`, { cookie: doctor.cookie })
      : { data: null };
    const pass = made.status === 201 && det.data?.job?.status === 'needs_human'
      && Number(det.data?.attempts?.length) === 1;
    record({
      id: 'M18-10b', title: 'A permanent rejection escalates on the first attempt',
      role: 'system',
      expected: '400 is classified permanent: one attempt, then needs_human. No retry budget is spent.',
      observed: { created: made.status, status: det.data?.job?.status,
        attempts: det.data?.attempts?.length, lastError: det.data?.job?.lastErrorCode },
      pass, ms: wait.waitedMs,
    });
  }

  // 11 ─ the recovery
  {
    gatewayMode = 'ok';
    const retry = await request('POST', `/api/reminder-jobs/${failureJobId}/retry`, {
      cookie: doctor.cookie, csrf: doctor.csrf,
      body: { reason: 'Gateway restored; retrying the deferred reminder.' },
    });
    const wait = await waitFor('recovered', async () => {
      const det = await request('GET', `/api/reminder-jobs/${failureJobId}`, { cookie: doctor.cookie });
      return det.data?.job?.status === 'succeeded' ? det.data : null;
    }, { timeoutMs: 15000 });
    const again = await request('GET', '/api/clinical/worklist', { cookie: doctor.cookie });
    const pass = retry.status === 200 && wait.found?.job?.status === 'succeeded'
      && Number(wait.found?.attempts?.length) >= 2
      && again.status === 200;
    record({
      id: 'M18-11', title: 'A doctor retries with a reason and the reminder is delivered; the board still answers',
      role: 'doctor',
      expected: 'The retry succeeds, the timeline keeps both halves, and the read path still answers afterwards.',
      observed: { retry: retry.status, status: wait.found?.job?.status,
        attempts: wait.found?.attempts?.length, boardAfter: again.status },
      pass, ms: retry.ms + wait.waitedMs,
    });
  }

  // 12 ─ the student sees only their own row
  {
    const student1 = await signIn('student1');
    const student2 = await signIn('student2');
    const student3 = await signIn('student3');
    const mine = await request('GET', '/api/portal/follow-ups', { cookie: student1.cookie });
    const theirs = await request('GET', '/api/portal/follow-ups', { cookie: student2.cookie });
    const unlinked = await request('GET', '/api/portal/follow-ups', { cookie: student3.cookie });
    const staffRoute = await request('GET', '/api/clinical/worklist', { cookie: student1.cookie });
    const staffPortal = await request('GET', '/api/portal/follow-ups', { cookie: nurse.cookie });

    const mineIds = (mine.data?.followUps ?? []).map(f => Number(f.id));
    const theirsIds = (theirs.data?.followUps ?? []).map(f => Number(f.id));
    const pass = mine.status === 200 && mineIds.includes(Number(newId))
      && !theirsIds.includes(Number(newId))
      && unlinked.status === 403 && unlinked.data?.code === 'NO_PATIENT_LINK'
      && staffRoute.status === 403 && staffPortal.status === 403;
    record({
      id: 'M18-12', title: 'A student sees only their own follow-ups, and neither role crosses over',
      role: 'student / nurse',
      expected: 'student1 sees their record; student2 does not; an unlinked account is refused, not given an empty list; staff routes refuse the student and the portal refuses staff.',
      observed: { student1: mine.status, student1Count: mineIds.length,
        student2: theirs.status, student2HasIt: theirsIds.includes(Number(newId)),
        unlinked: { status: unlinked.status, code: unlinked.data?.code },
        studentOnStaffRoute: staffRoute.status, nurseOnPortal: staffPortal.status },
      pass, ms: mine.ms + theirs.ms,
    });
  }
}

// ── main ───────────────────────────────────────────────────────────────────
let receiver = null;
let exitCode = 0;
// Assigned once the database is built; used by the acts that close and disclose.
newIds = [];
try {
  say(`Module 18 final demonstration · ${LABEL}`);
  say(`node ${process.version} · ${process.platform} · database ${TEST_DB}`);
  say('');

  newIds = await prepare();
  say(`prepared: 3 patients, 5 accounts, 2 future-dated records; evidence → ${OUT}`);

  await new Promise((resolve) => stub.listen(STUB_PORT, '127.0.0.1', resolve));
  receiver = startReceiver();
  for (let i = 0; i < 60 && !receiver.ready; i++) await sleep(200);
  if (!receiver.ready) throw new Error('partner receiver did not start');
  say(`partner receiver listening on ${RECEIVER_PORT}`);

  api = startApi();
  await waitForHealth();
  say(`API listening on ${PORT} with AUTO_QUEUE=true`);
  say('');

  await run();

  const passed = results.acts.filter(a => a.pass).length;
  results.summary = {
    passed,
    total: results.acts.length,
    failed: results.acts.filter(a => !a.pass).map(a => a.id),
    autoQueuedSweepMs: results.acts.find(a => a.id === 'M18-5')?.observed?.waitedMs ?? null,
    gatewayCalls: gatewayCalls.length,
  };
  say('');
  say(`${passed}/${results.acts.length} acts · normal, refused, failed, recovered`);
  if (passed !== results.acts.length) {
    exitCode = 1;
    say(`failed: ${results.summary.failed.join(', ')}`);
  }
} catch (e) {
  exitCode = 1;
  results.error = String(e?.stack || e);
  say(`HARNESS ERROR: ${e?.message || e}`);
} finally {
  results.finishedAt = new Date().toISOString();
  results.apiLog = apiLog.slice(-200);
  results.gateway = gatewayCalls;
  writeFileSync(join(OUT, 'demo.json'), `${JSON.stringify(results, null, 2)}\n`);
  writeFileSync(join(OUT, 'transcript.txt'),
    `${results.transcript.join('\n')}\n\n`
    + `Reproduce:\n  cd backend\n  node --env-file=.env tests/m18-demo.js --label ${LABEL}\n`);
  if (api) api.kill();
  if (receiver) receiver.kill();
  stub.close();
  agent.destroy();
  say(`evidence: ${join('docs', 'lab', 'module18', 'evidence', LABEL)}`);
  process.exit(exitCode);
}
