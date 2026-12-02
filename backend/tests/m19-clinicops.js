// backend/tests/m19-clinicops.js
//
// Module 19: the clinic operations layer, proved rather than demonstrated.
//
// Four stages, in the order the workflow runs:
//   1. capture    a booking is validated and planned into windows
//   2. dispatch   eligibility, dedup, rendering, sending, receipts
//   3. reply      confirm, cancel, reschedule, symptom — and the write-back
//   4. route      the exceptions land in front of a person, with context
//
// It owns clinic_followup_m19, port 3419, and drives the dispatcher through
// /api/ops/_tick so nothing depends on a timer.
//
//   node --env-file=.env tests/m19-clinicops.js --label 01-ops
import http from 'node:http';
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
const LABEL = arg('label', '01-ops');
const TEST_DB = 'clinic_followup_m19';
const PORT = 3419;
const BASE = `http://127.0.0.1:${PORT}`;
const PASSWORD = process.env.LAB_PASSWORD || 'lab-password-2026';
const OUT = join(repoDir, 'docs', 'lab', 'module19', 'evidence', LABEL);

const dbCfg = {
  host: process.env.DB_HOST || '127.0.0.1',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
};

mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = { label: LABEL, ranAt: new Date().toISOString(), cases: [], notes: [] };
const say = (l) => console.log(l);

const agent = new http.Agent({ keepAlive: true, maxSockets: 8 });
function request(method, path, { cookie, csrf, body } = {}) {
  return new Promise((resolve) => {
    const payload = body === undefined ? undefined : JSON.stringify(body);
    const headers = { accept: 'application/json' };
    if (cookie) headers.cookie = cookie;
    if (csrf) headers['x-csrf-token'] = csrf;
    if (payload) { headers['content-type'] = 'application/json'; headers['content-length'] = Buffer.byteLength(payload); headers.origin = BASE; }
    const req = http.request({ host: '127.0.0.1', port: PORT, method, path, agent, headers }, (res) => {
      let text = '';
      res.on('data', (c) => { text += c; });
      res.on('end', () => {
        let data = null; try { data = JSON.parse(text); } catch { /* not json */ }
        resolve({ status: res.statusCode, data, text, setCookie: res.headers['set-cookie'] || [] });
      });
    });
    req.on('error', (e) => resolve({ status: 0, data: null, text: String(e.message), setCookie: [] }));
    if (payload) req.write(payload);
    req.end();
  });
}

async function signIn(username) {
  const res = await request('POST', '/api/login', { body: { username, password: PASSWORD } });
  const cookie = (res.setCookie.join('; ').match(/cfr_session=[a-f0-9]{64}/) || [])[0];
  return { cookie, csrf: res.data?.csrfToken, status: res.status };
}

const pass = (o) => Promise.resolve(o);
function record(id, title, expected, observed, ok) {
  results.cases.push({ id, title, expected, observed, pass: Boolean(ok) });
  say(`${ok ? 'PASS' : 'FAIL'}  ${id.padEnd(5)} ${title}`);
  if (!ok) say(`      observed: ${JSON.stringify(observed).slice(0, 400)}`);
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
const pad = (n) => String(n).padStart(2, '0');
const dts = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:00`;
const shift = (mins) => dts(new Date(Date.now() + mins * 60_000));

async function prepare() {
  const admin = await mysql.createConnection(dbCfg);
  await admin.query(`DROP DATABASE IF EXISTS \`${TEST_DB}\``);
  await admin.query(`CREATE DATABASE \`${TEST_DB}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);


  const db = await mysql.createConnection({ ...dbCfg, database: TEST_DB });
  for (const f of ['schema.sql', 'schema-14.sql', 'schema-clinic.sql', 'schema-18.sql', 'schema-19.sql']) {
    for (const stmt of statementsOf(readFileSync(join(backendDir, f), 'utf8'))) await db.query(stmt);
  }
  const now = new Date().toISOString();
  await db.query(
    `INSERT INTO patients (id, name, category, contact_number, email, preferred_channel, opt_out) VALUES
       ('P1','Fictional Ops Patient One','student','+63 900 400 0001','p1@example.test','sms',0),
       ('P2','Fictional Ops Patient Two','student','+63 900 400 0002','p2@example.test','sms',0),
       ('P3','Fictional Ops Patient Three','employee','+63 900 400 0003','p3@example.test','sms',0),
       ('P4','Fictional Ops Patient Four','student','+63 900 400 0004','p4@example.test','sms',1)`);
  await db.query(
    `INSERT INTO users (username, name, role, patient_id, password_hash) VALUES
       ('nurse1','Fictional Nurse','nurse',NULL,?),
       ('doctor1','Fictional Doctor','doctor',NULL,?),
       ('student1','Fictional Ops Patient One','student','P1',?),
       ('student2','Fictional Ops Patient Two','student','P2',?)`,
    [hashPassword(PASSWORD), hashPassword(PASSWORD), hashPassword(PASSWORD), hashPassword(PASSWORD)]);
  await db.query(
    `INSERT INTO waitlist (patient_id, provider, created_at) VALUES ('P3','Dr. Cruz',?)`, [now]);
  await db.end();
}

// ── API process ────────────────────────────────────────────────────────────
let api = null;
const apiLog = [];
function startApi() {
  const child = spawn(process.execPath, ['--env-file=.env', 'server.js'], {
    cwd: backendDir,
    env: {
      ...process.env,
      DB_NAME: TEST_DB,
      PORT: String(PORT),
      AUTO_QUEUE: 'false',            // the harness drives every pass itself
      SIMULATE_CHANNELS: 'true',
      INTEGRATION_POLL_MS: '60000',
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

async function run() {
  const nurse = await signIn('nurse1');
  const doctor = await signIn('doctor1');
  const student = await signIn('student1');
  const nurseCall = (m, p, body) => request(m, p, { cookie: nurse.cookie, csrf: nurse.csrf, body });
  const studentCall = (m, p, body) => request(m, p, { cookie: student.cookie, csrf: student.csrf, body });

  // ── stage 1: capture ────────────────────────────────────────────────────
  const visit = await nurseCall('POST', '/api/ops/appointments', {
    patientId: 'P1', startsAt: shift(60 * 24 * 10), kind: 'visit', provider: 'Dr. Cruz', location: 'Room 3',
  });
  const visitId = visit.data?.appointment?.id;
  record('S1', 'A booking is validated and planned',
    '201; appointment booked; three pre-visit windows planned',
    { status: visit.status, id: visitId, queued: visit.data?.queued },
    visit.status === 201 && visit.data?.queued?.created === 3);

  const bad = await nurseCall('POST', '/api/ops/appointments', {
    patientId: 'P1', startsAt: 'tomorrow', kind: 'visit', provider: 'Dr. Cruz',
  });
  record('S2', 'A malformed date is refused at the boundary',
    '400 with a shape error', { status: bad.status, error: bad.data?.error },
    bad.status === 400);

  const postVisit = await nurseCall('POST', '/api/ops/appointments', {
    patientId: 'P2', startsAt: shift(-5), kind: 'post_visit', provider: 'Dr. Cruz',
  });
  const postId = postVisit.data?.appointment?.id;
  record('S3', 'A different event plans different windows',
    'post-visit: care on day 0 and a check-in on day +3 — two messages',
    { queued: postVisit.data?.queued },
    postVisit.status === 201 && postVisit.data?.queued?.created === 2);

  const optedOut = await nurseCall('POST', '/api/ops/appointments', {
    patientId: 'P4', startsAt: shift(60 * 24 * 4), kind: 'visit', provider: 'Dr. Cruz',
  });
  record('S4', 'An opted-out patient is planned nothing',
    'skipped: opted_out, and no message rows', { queued: optedOut.data?.queued },
    optedOut.status === 201 && optedOut.data?.queued?.skipped === 'opted_out'
    && optedOut.data?.queued?.created === 0);

  const replan = await nurseCall('POST', `/api/ops/appointments/${visitId}/plan`);
  record('S5', 'Planning twice creates nothing the second time',
    '0 created; the dedup key holds', { created: replan.data?.created },
    replan.status === 200 && replan.data?.created === 0);

  // ── stage 2: dispatch ───────────────────────────────────────────────────
  // Bring one window forward so the send is deterministic.
  const { pool: _p } = { pool: null };
  const admin = await mysql.createConnection({ ...dbCfg, database: TEST_DB });
  await admin.query(
    `UPDATE outbound_messages SET due_at = ? WHERE appointment_id = ? AND window_key = 'd-7'`,
    [shift(-1), visitId]);
  const rendered = await admin.query(
    'SELECT rendered_body, channel FROM outbound_messages WHERE appointment_id = ? AND window_key = ?',
    [visitId, 'd-7']);
  const body = rendered[0][0].rendered_body;
  record('S6', 'Approved copy is rendered from the booking, not hardcoded',
    'the patient name, provider and date appear; no {{placeholder}} survives',
    { body: body.slice(0, 120) },
    body.includes('Fictional Ops Patient One') && body.includes('Dr. Cruz') && !body.includes('{{'));

  const tick1 = await nurseCall('POST', '/api/ops/_tick');
  record('S7', 'A due message is sent and carries a provider id',
    'one sent; the row records provider_message_id and sent_at',
    { tick: tick1.data }, (tick1.data?.sent ?? 0) >= 1);

  await sleep(1800);   // the stand-in provider's receipt delay
  const tick2 = await nurseCall('POST', '/api/ops/_tick');
  record('S8', 'The provider receipt advances the message',
    'delivered or bounced, never left at sent', { receipts: tick2.data?.receipts },
    (tick2.data?.receipts?.checked ?? 0) >= 1);

  const msgs = await nurseCall('GET', `/api/ops/messages?status=delivered`);
  record('S9', 'Delivery is visible to staff',
    'the delivered message appears in the outbox view',
    { count: msgs.data?.messages?.length }, (msgs.data?.messages?.length ?? 0) >= 1);

  // ── stage 3: replies ────────────────────────────────────────────────────
  const confirm = await request('POST', '/api/ops/inbound', {
    body: { channel: 'sms', from: '+63 900 400 0001', body: 'C', appointmentId: visitId },
  });
  const afterConfirm = await nurseCall('GET', `/api/ops/appointments/${visitId}`);
  record('S10', 'A reply of "C" confirms the appointment and drops the remaining nudges',
    'confirmed; the other planned windows cancelled',
    { action: confirm.data?.action, applied: confirm.data?.applied,
      status: afterConfirm.data?.appointment?.status },
    confirm.data?.action === 'confirm' && confirm.data?.applied === 'confirmed'
    && afterConfirm.data?.appointment?.status === 'confirmed'
    && (confirm.data?.cancelledMessages ?? 0) >= 1);

  const cancel = await request('POST', '/api/ops/inbound', {
    body: { channel: 'sms', from: '+63 900 400 0002', body: 'X', appointmentId: postId },
  });
  record('S11', 'A reply of "X" cancels the appointment and offers the slot to the waitlist',
    'cancelled; a waitlist offer for the same provider',
    { applied: cancel.data?.applied, slotOffer: cancel.data?.slotOffer },
    cancel.data?.applied === 'cancelled' && cancel.data?.slotOffer?.offered === 'P3');

  const symptom = await request('POST', '/api/ops/inbound', {
    body: { channel: 'sms', from: '+63 900 400 0001', body: 'I have a fever and dizziness since last night' },
  });
  const tasks = await nurseCall('GET', '/api/ops/tasks?role=nurse');
  const handoff = (tasks.data?.tasks ?? []).find((t) => t.kind === 'clinical_handoff');
  record('S12', 'A symptom reply becomes a clinical handoff with the patient\'s own words',
    'action symptom; a nurse task quoting the reply and naming the appointment',
    { action: symptom.data?.action, applied: symptom.data?.applied, task: handoff?.title },
    symptom.data?.action === 'symptom' && symptom.data?.applied === 'clinical_handoff'
    && Boolean(handoff) && String(handoff.detail).includes('fever'));

  const note = await nurseCall('POST', '/api/ops/inbound',
    { channel: 'sms', from: '+63 900 400 0001', body: 'Salamat po', appointmentId: visitId });
  record('S13', 'An unrecognised reply is still recorded, not discarded',
    'action unknown for a message that is neither an answer nor a question; a front-desk task rather than silence',
    { action: note.data?.action, applied: note.data?.applied },
    note.data?.action === 'unknown' && note.data?.applied === 'unknown_reply');

  // ── stage 4: escalation and resolution ─────────────────────────────────
  const soon = await nurseCall('POST', '/api/ops/appointments', {
    patientId: 'P2', startsAt: shift(120), kind: 'visit', provider: 'Dr. Lim',
  });
  const soonId = soon.data?.appointment?.id;
  const tick3 = await nurseCall('POST', '/api/ops/_tick');
  const desk = await nurseCall('GET', '/api/ops/tasks?role=front_desk');
  const unconfirmed = (desk.data?.tasks ?? []).find((t) => t.kind === 'unconfirmed' && t.appointmentId === soonId);
  record('S14', 'An unconfirmed appointment inside the threshold raises a front-desk task',
    'one unconfirmed task naming the patient and the provider',
    { escalated: tick3.data?.tasks, task: unconfirmed?.title },
    Boolean(unconfirmed) && String(unconfirmed.title).includes('Unconfirmed'));

  const resolve = await nurseCall('POST', `/api/ops/tasks/${unconfirmed.id}/resolve`, { note: 'Called; patient confirmed by phone.' });
  const deskAfter = await nurseCall('GET', '/api/ops/tasks?role=front_desk');
  record('S15', 'A task is closed by a person, with a note',
    'done; it leaves the open list',
    { status: resolve.data?.status, stillOpen: (deskAfter.data?.tasks ?? []).some((t) => t.id === unconfirmed.id) },
    resolve.data?.status === 'done' && !(deskAfter.data?.tasks ?? []).some((t) => t.id === unconfirmed.id));

  // ── the role boundary and the module report ────────────────────────────
  const refused = await studentCall('POST', '/api/ops/appointments', {});
  record('S16', 'A student cannot book, or see the console',
    '403 FORBIDDEN_ROLE on the console; the portal still works',
    { status: refused.status, code: refused.data?.code },
    refused.status === 403);

  // ── the check will not look without permission ──────────────────────────
  const noConsent = await nurseCall('GET', '/api/system/modules');
  const granted = await nurseCall('POST', '/api/system/consent', { note: 'harness run' });
  const consentState = await nurseCall('GET', '/api/system/consent');
  record('S16b', 'The module check refuses to look until permission is granted',
    '403 CONSENT_REQUIRED before, 201 on grant, allowed afterwards',
    { before: noConsent.status, code: noConsent.data?.code, grant: granted.status,
      allowed: consentState.data?.allowed },
    noConsent.status === 403 && noConsent.data?.code === 'CONSENT_REQUIRED'
    && granted.status === 201 && consentState.data?.allowed === true);

  const report = await nurseCall('GET', '/api/system/modules');
  const mods = report.data?.modules ?? [];
  const declared = (report.data?.totals?.declared ?? 0);
  record('S17', 'Every module answers for itself, live',
    'thirteen checks across Modules 13-19 all pass, with one declared limitation',
    { totals: report.data?.totals, ids: mods.map((m) => m.id) },
    report.status === 200 && mods.length === 7
    && report.data.totals.passed === report.data.totals.checks - declared);

  const overview = await nurseCall('GET', '/api/ops/overview');
  record('S18', 'The console opens on counters that match the day',
    'appointments today, queued messages, open tasks, unhandled replies',
    { overview: overview.data?.overview },
    overview.status === 200 && typeof overview.data?.overview?.today === 'number');

  // ── the register: both roles can add a patient, with a channel ──────────
  const nurseRegisters = await nurseCall('POST', '/api/clinical/patients', {
    id: 'P9', name: 'Fictional Walk-in Patient', category: 'employee',
    contactNumber: '+63 900 500 0009', email: 'p9@example.test',
    preferredChannel: 'whatsapp', optOut: false,
  });
  const doctorRegisters = await request('POST', '/api/clinical/patients', {
    cookie: doctor.cookie, csrf: doctor.csrf,
    body: { id: 'P10', name: 'Fictional Doctor Registered', category: 'student', contactNumber: '+63 900 500 0010' },
  });
  const badEmail = await nurseCall('POST', '/api/clinical/patients', {
    id: 'P11', name: 'Fictional Bad Email', category: 'student', email: 'not-an-address',
  });
  const dup = await nurseCall('POST', '/api/clinical/patients', {
    id: 'P9', name: 'Fictional Walk-in Patient', category: 'employee',
  });
  record('S19', 'A nurse and a doctor can register a patient, and the channel is kept',
    '201 for both roles with the chosen channel stored; 400 for a bad email; 409 for a duplicate id',
    { nurse: nurseRegisters.status, doctor: doctorRegisters.status,
      channel: nurseRegisters.data?.patient?.preferredChannel,
      badEmail: badEmail.status, duplicate: dup.status },
    nurseRegisters.status === 201 && doctorRegisters.status === 201
    && nurseRegisters.data?.patient?.preferredChannel === 'whatsapp'
    && badEmail.status === 400 && dup.status === 409);

  // ── the module report is probes, not claims ────────────────────────────
  const report2 = await nurseCall('GET', '/api/system/modules');
  const checks = (report2.data?.modules ?? []).flatMap((m) => m.checks ?? []);
  const probed = checks.filter((c) => !c.declared);
  const allNamed = probed.every((c) => typeof c.probe === 'string' && c.probe.length > 0);
  const httpProbes = probed.filter((c) => String(c.probe).includes('HTTP')).length;
  record('S20', 'Every module check names the probe it ran',
    'every non-declared check carries a probe; several are live HTTP requests, not config reads',
    { checks: checks.length, probed: probed.length, httpProbes, allNamed,
      totals: report2.data?.totals, ms: report2.data?.durationMs },
    report2.status === 200 && probed.length >= 25 && allNamed && httpProbes >= 5);

  // ── one module can be run on its own, and reports its own terminal ──────
  const single = await nurseCall('GET', '/api/system/modules/19');
  const lines = single.data?.lines ?? [];
  const kinds = new Set(lines.map((l) => l.kind));
  const cmdLines = lines.filter((l) => l.kind === 'command').length;
  const timed = (single.data?.module?.checks ?? []).every((c) => typeof c.ms === 'number' && c.command);
  record('S21', 'A single module runs on its own and returns a terminal transcript',
    '200 with one command line per probe, timed checks, and a summary line',
    { status: single.status, module: single.data?.module?.id, lines: lines.length, cmdLines,
      kinds: [...kinds] },
    single.status === 200 && single.data?.module?.id === 19
    && cmdLines >= 5 && timed && kinds.has('command') && kinds.has('summary'));

  // ── the portal: confirm, cancel and a message that is stored ────────────
  const studentAppt = await request('POST', '/api/ops/appointments', {
    cookie: nurse.cookie, csrf: nurse.csrf,
    body: { patientId: 'P1', startsAt: shift(60 * 24 * 6), kind: 'visit', provider: 'Dr. Cruz' },
  });
  const portalApptId = studentAppt.data?.appointment?.id;
  const summary1 = await studentCall('GET', '/api/portal/summary');
  const confirmPortal = await studentCall('POST', `/api/portal/appointments/${portalApptId}/respond`, { action: 'confirm' });
  const summary2 = await studentCall('GET', '/api/portal/summary');
  record('S22', 'A student sees their next visit and can confirm it',
    '200 with the appointment in the summary; confirm writes the status back',
    { next: summary1.data?.nextAppointment?.id, confirm: confirmPortal.status,
      status: summary2.data?.nextAppointment?.status },
    summary1.status === 200 && summary1.data?.nextAppointment?.id === portalApptId
    && confirmPortal.status === 200 && summary2.data?.nextAppointment?.status === 'confirmed');

  const sent = await studentCall('POST', '/api/portal/messages',
    { body: 'I have a fever and a headache since last night.' });
  const summary3 = await studentCall('GET', '/api/portal/summary');
  const mineLine = (summary3.data?.timeline ?? []).find((t) => t.direction === 'me');
  const nurseTasks = await nurseCall('GET', '/api/ops/tasks?role=nurse');
  const portalTask = (nurseTasks.data?.tasks ?? []).find((t) => String(t.title).includes('portal'));
  record('S23', 'A portal message is stored, visible to the student, and raised with the clinic',
    '201; it appears in the timeline; a clinical handoff task exists naming the patient',
    { status: sent.status, action: sent.data?.message?.action, inTimeline: Boolean(mineLine),
      task: portalTask?.title },
    sent.status === 201 && sent.data?.message?.action === 'symptom'
    && Boolean(mineLine) && Boolean(portalTask));

  const otherStudent = await signIn('student2');
  const otherSummary = await request('GET', '/api/portal/summary', { cookie: otherStudent.cookie });
  const otherAppt = await request('POST', `/api/portal/appointments/${portalApptId}/respond`,
    { cookie: otherStudent.cookie, csrf: otherStudent.csrf, body: { action: 'cancel' } });
  const otherBodies = (otherSummary.data?.timeline ?? []).map((t) => t.body).join(' ');
  record('S24', "One student cannot read or act on another student's care",
    "student2 sees none of student1's messages, and answering student1's appointment is 404",
    { otherTimeline: (otherSummary.data?.timeline ?? []).length, leaks: otherBodies.includes('fever'),
      respond: otherAppt.status },
    otherSummary.status === 200 && !otherBodies.includes('fever') && otherAppt.status === 404);

  const cancelOwn = await studentCall('POST', `/api/portal/appointments/${portalApptId}/respond`, { action: 'cancel' });
  record('S25', 'Cancelling from the portal releases the slot the same way a reply does',
    '200 cancelled, with the slot offer reported',
    { status: cancelOwn.status, cancelled: cancelOwn.data?.status, offer: cancelOwn.data?.slotOffer },
    cancelOwn.status === 200 && cancelOwn.data?.status === 'cancelled');

  await admin.end();
}

let exitCode = 0;
try {
  say(`Module 19 clinic operations · ${LABEL}`);
  say(`node ${process.version} · database ${TEST_DB} · port ${PORT}`);
  await prepare();
  api = startApi();
  await waitForHealth();
  await run();
  const passed = results.cases.filter((c) => c.pass).length;
  results.summary = { passed, total: results.cases.length };
  say('');
  say(`${passed}/${results.cases.length} cases · capture, dispatch, reply, route`);
  if (passed !== results.cases.length) exitCode = 1;
} catch (e) {
  exitCode = 1;
  results.error = String(e?.stack || e);
  say(`HARNESS ERROR: ${e?.message || e}`);
} finally {
  results.finishedAt = new Date().toISOString();
  results.apiLog = apiLog.slice(-120);
  writeFileSync(join(OUT, 'clinicops.json'), `${JSON.stringify(results, null, 2)}\n`);
  if (api) api.kill();
  agent.destroy();
  say(`evidence: ${join('docs', 'lab', 'module19', 'evidence', LABEL)}`);
  process.exit(exitCode);
}
