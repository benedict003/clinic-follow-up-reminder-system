// docs/lab/module18/capture-screens.js
//
// Captures the interface evidence for the UAT session.
//
// Each capture corresponds to a scenario the office is being asked to accept, so
// the reviewer sees the screen the acceptance decision is about — not a gallery.
// Scenario IDs match docs/lab/module17/UAT-PLAN.md and the JSON in
// evidence/02-uat-retest/uat.json.
//
//   cd backend && node --env-file=.env server.js     # in one terminal
//   node docs/lab/module17/capture-screens.js
import { spawn, execSync } from 'node:child_process';
import { writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const repo = join(here, '..', '..', '..');
const OUT = join(here, 'screens');
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const ORIGIN = process.env.M18_ORIGIN || 'http://localhost:3400';
const APP = `${ORIGIN}/app/`;
const API = ORIGIN;
const DOCTOR = { user: 'doctor1', pass: process.env.LAB_PASSWORD || 'lab-password-2026' };
const NURSE = { user: 'nurse1', pass: DOCTOR.pass };
const STUDENT = { user: 'student1', pass: DOCTOR.pass };
const PORT = 9371;

mkdirSync(OUT, { recursive: true });
rmSync(join(OUT, '.chrome-profile'), { recursive: true, force: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let ws = null;
let nextId = 1;
let SESSION = null;
const pending = new Map();

function send(method, params = {}, sessionId) {
  const id = nextId++;
  const useSession = sessionId === undefined && !/^(Target|Browser)\./.test(method) ? SESSION : sessionId;
  const msg = { id, method, params };
  if (useSession) msg.sessionId = useSession;
  ws.send(JSON.stringify(msg));
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    setTimeout(() => { if (pending.has(id)) { pending.delete(id); reject(new Error(`timeout ${method}`)); } }, 30000);
  });
}

const evaluate = async (expression) => (await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result?.value;

async function setViewport(width, height = 800) {
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  await sleep(900);
}

const FIND_JS = (pattern, nth = 0) => `(() => {
  const re = ${pattern};
  const nodes = [...document.querySelectorAll('flt-semantics, input, textarea, [role="button"], [aria-label]')];
  const hits = [];
  for (const n of nodes) {
    const label = (n.getAttribute('aria-label') || '').trim();
    const text = (n.textContent || '').trim();
    const ph = (n.getAttribute('placeholder') || '').trim();
    if (!re.test(label) && !re.test(text) && !re.test(ph)) continue;
    const r = n.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) continue;
    hits.push({ x: r.x + r.width / 2, y: r.y + r.height / 2, w: Math.round(r.width), h: Math.round(r.height) });
  }
  hits.sort((a, b) => a.w * a.h - b.w * b.h);
  return hits[${nth}] ?? null;
})()`;

async function tap(pattern, { nth = 0, wait = 900, optional = false } = {}) {
  let hit = await evaluate(FIND_JS(pattern, nth));
  if (!hit) { await sleep(700); hit = await evaluate(FIND_JS(pattern, nth)); }
  if (!hit) {
    if (optional) return false;
    const visible = await evaluate(`[...document.querySelectorAll('flt-semantics')].map(n => (n.getAttribute('aria-label')||n.textContent||'').trim()).filter(Boolean).slice(0,30)`);
    throw new Error(`nothing matches ${pattern}. Visible: ${JSON.stringify(visible)}`);
  }
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: hit.x, y: hit.y, button: 'left' });
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: hit.x, y: hit.y, button: 'left', clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: hit.x, y: hit.y, button: 'left', clickCount: 1 });
  await sleep(wait);
  return hit;
}

const shots = [];

async function shot(file, { scenario, caption, expectText, expectAbsent } = {}) {
  if (expectText) {
    const present = await evaluate(`document.body.innerText.includes(${JSON.stringify(expectText)})`);
    if (!present) throw new Error(`${file}: expected "${expectText}" on screen, was not there`);
  }
  if (expectAbsent) {
    const present = await evaluate(`document.body.innerText.includes(${JSON.stringify(expectAbsent)})`);
    if (present) throw new Error(`${file}: "${expectAbsent}" was on screen but must not be`);
  }
  const { data } = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  const buf = Buffer.from(data, 'base64');
  writeFileSync(join(OUT, file), buf);
  shots.push({ file, scenario, caption });
  console.log(`  ✔ ${file}  (${Math.round(buf.length / 1024)} KB) — ${scenario}: ${caption}`);
  await sleep(200);
}

async function atLoginScreen() {
  return Boolean(await evaluate(`document.body.innerText.includes('Staff sign in')`));
}

async function signOut() {
  for (let i = 0; i < 4 && !(await atLoginScreen()); i += 1) {
    // A pushed route sits above the shell; More is only reachable once they are
    // all popped.
    const popped = await tap('/Back|Navigate up/i', { wait: 900, optional: true });
    if (!popped) {
      await tap('/^More$/', { wait: 1200, optional: true });
      await tap('/Sign out/i', { wait: 2500, optional: true });
    }
  }
  if (!(await atLoginScreen())) throw new Error('could not reach the sign-in screen to switch roles');
}

async function signIn(creds) {
  if (!(await atLoginScreen())) await signOut();
  await tap('/Username/i', { wait: 600 });
  await send('Input.insertText', { text: creds.user });
  await sleep(200);
  await tap('/Password/i', { wait: 600 });
  await send('Input.insertText', { text: creds.pass });
  await sleep(200);
  await tap('/^Sign in$/', { wait: 4500 });
}

let chrome = null;

async function main() {
  chrome = spawn(CHROME, [
    '--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${join(OUT, '.chrome-profile')}`,
    '--no-first-run', '--no-default-browser-check', '--disable-gpu', '--enable-unsafe-swiftshader',
    '--hide-scrollbars', '--force-device-scale-factor=1', '--window-size=1280,800', 'about:blank',
  ], { stdio: 'ignore' });

  let wsUrl = null;
  for (let i = 0; i < 80 && !wsUrl; i++) {
    await sleep(250);
    try { wsUrl = (await (await fetch(`http://127.0.0.1:${PORT}/json/version`)).json()).webSocketDebuggerUrl; } catch { /* starting */ }
  }
  if (!wsUrl) throw new Error('Chrome did not open a debugging port');

  ws = new WebSocket(wsUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) {
      const { resolve, reject } = pending.get(m.id);
      pending.delete(m.id);
      if (m.error) reject(new Error(m.error.message)); else resolve(m.result);
    }
  };

  const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  SESSION = sessionId;
  await send('Page.enable');
  await send('Runtime.enable');
  await setViewport(1280, 800);
  await send('Page.navigate', { url: APP });
  await sleep(7000);
  await evaluate(`(() => { const p = document.querySelector('flt-semantics-placeholder'); if (p) p.click(); })()`);
  await sleep(1800);

  // ── the board a clinician opens ──────────────────────────────────────────
  console.log('M18-3 board');
  await signIn(DOCTOR);
  await shot('18-01-board-1280.png', {
    scenario: 'M18-3', caption: 'the worklist a clinician lands on, naming who is late and who is due',
    expectText: 'Clinic follow-up worklist',
  });

  // ── the queue: one delivered, one that needs a decision ──────────────────
  console.log('M18-5 / M18-10a reminders');
  await tap('/^Reminders/', { wait: 2500 });
  await shot('18-02-reminders.png', {
    scenario: 'M18-5', caption: 'the queue after the run: reminders the clinic queued itself, with attempt counts',
    expectText: 'Job #',
  });

  // ── the recovered job, then the one that stopped ───────────────────────
  console.log('M18-11 recovered, M18-10b permanent');
  await tap('/Job #2/', { wait: 2200, optional: true });
  await shot('18-03-recovered.png', {
    scenario: 'M18-11', caption: 'the recovered job: four attempts across two halves, the last one delivered',
    expectText: 'Attempt timeline',
  });
  await tap('/Needs Human/i', { wait: 1500, optional: true });
  await tap('/Job #3/', { wait: 2200, optional: true });
  await shot('18-04-permanent-failure.png', {
    scenario: 'M18-10b', caption: 'a permanent rejection: one attempt, one alert, and the reason in words an operator can act on',
    expectText: 'Attempt timeline',
  });

  // ── the sealed disclosure ───────────────────────────────────────────────
  console.log('M18-9 disclosure');
  await tap('/^More$/', { wait: 1500 });
  await tap('/Server & session/i', { wait: 2000 });
  await tap('/Secure exchange/i', { wait: 3500 });
  await shot('18-05-disclosure.png', {
    scenario: 'M18-9', caption: 'the disclosure screen: the withheld fields and the key fingerprints this process holds',
    expectText: 'This process holds',
  });

  // ── the same queue as a nurse: no retry control ─────────────────────────
  console.log('M18-8 nurse boundary');
  await signIn(NURSE);
  await tap('/^Reminders/', { wait: 2500 });
  await tap('/^Job #/', { wait: 2000, optional: true });
  await shot('18-06-nurse-boundary.png', {
    scenario: 'M18-8', caption: 'the nurse view of the same job: the retry control is absent and says why',
    expectText: 'Only a doctor can retry or acknowledge this job.',
  });

  // ── the board at 380 ────────────────────────────────────────────────────
  console.log('board at 380');
  await signIn(DOCTOR);
  await tap('/^Follow-ups/', { wait: 2500 });
  await setViewport(380, 800);
  await shot('18-09-board-380.png', {
    scenario: 'M18-3', caption: 'the board at 380: the narrow-width check the brief asks for',
    expectText: 'records',
  });

  // ── the student portal, both widths ─────────────────────────────────────
  console.log('M18-12 student portal');
  await setViewport(1280, 800);
  await signIn(STUDENT);
  await shot('18-07-portal-1280.png', {
    scenario: 'M18-12', caption: 'the student portal: their own follow-ups and nothing else',
    expectText: 'My follow-ups',
  });
  await setViewport(380, 800);
  await shot('18-08-portal-380.png', {
    scenario: 'M18-12', caption: 'the same student view at 380',
    expectText: 'My follow-ups',
  });

  writeFileSync(join(OUT, 'captures.json'), JSON.stringify({
    capturedAt: new Date().toISOString(),
    app: APP,
    database: process.env.M18_DB || 'clinic_followup_m18',
    note: 'One capture per act that has a distinct screen. Acts 1, 2, 4, 6, 7, 11 are API-level decisions; their evidence is demo.json.',
    captures: shots,
  }, null, 2));
  console.log(`\n${shots.length} captures written`);
}

main()
  .then(() => { if (chrome) chrome.kill(); process.exit(0); })
  .catch((e) => { console.error('capture failed:', e.message); if (chrome) chrome.kill(); process.exit(1); });
