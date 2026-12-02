// docs/lab/module19/capture-screens.js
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
const PORT = 9372;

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

  console.log('Today');
  await signIn(DOCTOR);
  await shot('19-01-today-1280.png', {
    scenario: 'M19 / stage 1-2', caption: 'the console: today, what is confirmed, what the automation is doing',
  });

  console.log('Messages');
  await tap('/^Messages/', { wait: 2500 });
  await shot('19-02-messages.png', {
    scenario: 'M19 / stage 2', caption: 'the outbox: what was queued, sent, delivered or bounced, with provider ids',
    expectText: 'Outbox',
  });

  console.log('Replies');
  await tap('/^Replies/', { wait: 1800, optional: true });
  await shot('19-03-replies.png', {
    scenario: 'M19 / stage 3', caption: 'what patients sent back, parsed into an action',
    expectText: 'Replies',
  });

  console.log('Tasks');
  await tap('/^Tasks/', { wait: 2500 });
  await shot('19-04-tasks.png', {
    scenario: 'M19 / stage 4', caption: 'the queue a person works: front desk and clinical, kept apart',
    expectText: 'Tasks',
  });

  console.log('Module check');
  await tap('/^More$/', { wait: 1500 });
  await shot('19-09-more.png', {
    scenario: 'navigation', caption: 'More: clinic work, protected exchange and review, each carrying the module it belongs to',
    expectText: 'CLINIC WORK',
  });
  await tap('/Modules & system check/', { wait: 3500 });
  await shot('19-05-permission.png', {
    scenario: 'consent', caption: 'the check asks before it looks: what it reads, what it never reads, and for how long',
    expectText: 'Allow the system check',
  });
  await tap('/Allow for/', { wait: 3500 });
  await tap('/Permission granted/', { wait: 2000, optional: true });
  await shot('19-05b-permission-granted.png', {
    scenario: 'consent', caption: 'the same permission afterwards: who allowed it, on what basis, and when it lapses',
  });
  await tap('/Close/', { wait: 1200, optional: true });
  await tap('/^Run$/', { wait: 4000, optional: true });
  await shot('19-05-system-check.png', {
    scenario: 'Modules 13-19', caption: 'the approved run: probes executing against the running server, typed as they finish',
    expectText: 'controls passing',
  });

  console.log('Today at 380');
  await setViewport(380, 800);
  await tap('/Navigate up|Back/i', { wait: 1500, optional: true });
  await tap('/^Today/', { wait: 2500 });
  await shot('19-06-today-380.png', {
    scenario: 'M19 / responsive', caption: 'the console at 380',
  });

  console.log('Patients and registration');
  await setViewport(1280, 800);
  await tap('/Navigate up|Back/i', { wait: 1500, optional: true });
  await tap('/^More$/', { wait: 1500 });
  await tap('/^Patients$/', { wait: 3000 });
  await shot('19-07-patients.png', {
    scenario: 'registration', caption: 'the register: every patient with their channel and reachability, and a Register action',
    expectText: 'Register',
  });
  await tap('/^Messages/', { wait: 2200, optional: true });
  await shot('19-11-portal-messages.png', {
    scenario: 'portal', caption: 'the conversation: reminders the clinic sent, and a message the patient wrote',
    expectText: 'CONVERSATION WITH THE CLINIC',
  });

  await tap('/Register/', { wait: 2000, optional: true });
  await shot('19-08-register-sheet.png', {
    scenario: 'registration', caption: 'registering by hand: id, name, category, channel, number, mailbox, opt-out',
  });

  console.log('Student portal');
  await signIn(STUDENT);
  await shot('19-10-portal-care.png', {
    scenario: 'portal', caption: 'what a patient sees: their next visit, a way to confirm it, and what is being followed up',
    expectText: 'Your next visit',
  });
  writeFileSync(join(OUT, 'captures.json'), JSON.stringify({
    capturedAt: new Date().toISOString(), app: APP, captures: shots,
  }, null, 2));
  console.log(`\n${shots.length} captures written`);
}

main()
  .then(() => { if (chrome) chrome.kill(); process.exit(0); })
  .catch((e) => { console.error('capture failed:', e.message); if (chrome) chrome.kill(); process.exit(1); });
