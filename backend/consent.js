// backend/consent.js
//
// The system check reads things: table names, which files exist, process state,
// and it calls this server. That is enough to be worth asking about, so nothing
// in /api/system runs until a named person allowed it, and the allowance expires.
//
// Two ways to allow it:
//
//   in-app   POST /api/system/consent from a signed-in account. Ten minutes,
//            tied to that account, revocable.
//   desktop  docs/tools/approve-system-check.ps1 shows a Windows dialog on the
//            machine that hosts the server and writes backend/.system-consent.json.
//            Useful when the person at the keyboard is not the person signed in.
//
// What this is and is not: it is a real gate on the API — a request without it
// answers 403 and runs nothing — but it is not a security boundary against a
// local administrator, who can edit this file. The probes are read-only, and the
// honest claim is "nobody runs the check by accident", not "nobody can".
import { readFileSync, existsSync, writeFileSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { hostname, userInfo } from 'node:os';

const here = dirname(fileURLToPath(import.meta.url));
export const DESKTOP_FILE = join(here, '.system-consent.json');

export const TTL_MS = 10 * 60 * 1000;

/** What the check touches, in the words the dialog uses. */
export const SCOPES = Object.freeze({
  'schema:read': 'table and column names from the clinic database — never patient rows',
  'files:read': 'which files exist in the project folder, and the operation list in docs/openapi.yaml',
  'http:probe': 'requests to this server on 127.0.0.1, to confirm that anonymous calls are refused',
  'process:read': 'worker state, shutdown handlers and configuration already in memory',
});

export const SCOPE_KEYS = Object.freeze(Object.keys(SCOPES));

/** actor id → { scopes, grantedAt, expiresAt, by, note } */
const granted = new Map();

const keyOf = (actor) => (actor?.id != null ? `user:${actor.id}` : `anon:${userInfo().username}`);

function desktopApproval() {
  try {
    if (!existsSync(DESKTOP_FILE)) return null;
    const raw = JSON.parse(readFileSync(DESKTOP_FILE, 'utf8'));
    const expiresAt = Number(new Date(raw.expiresAt));
    if (!Number.isFinite(expiresAt) || expiresAt <= Date.now()) return null;
    if (raw.machine && raw.machine !== hostname()) return null;
    return {
      scopes: Array.isArray(raw.scopes) ? raw.scopes : SCOPE_KEYS,
      grantedAt: raw.at ?? null,
      expiresAt,
      by: `desktop:${raw.approvedBy ?? 'unknown'}`,
      source: 'desktop',
      note: raw.note ?? null,
    };
  } catch {
    return null;
  }
}

/** The approval in force for this caller, or null. */
export function current(actor) {
  const key = keyOf(actor);
  const mem = granted.get(key);
  if (mem && mem.expiresAt > Date.now()) return { ...mem, source: 'session' };
  if (mem) granted.delete(key);
  const desk = desktopApproval();
  if (desk) return desk;
  return null;
}

export function grant(actor, { note = null } = {}) {
  const now = Date.now();
  const rec = {
    scopes: SCOPE_KEYS,
    grantedAt: new Date(now).toISOString(),
    expiresAt: now + TTL_MS,
    by: actor?.username ?? userInfo().username,
    note: note ? String(note).slice(0, 200) : null,
  };
  granted.set(keyOf(actor), rec);
  return { ...rec, source: 'session' };
}

export function revoke(actor) {
  const key = keyOf(actor);
  const had = granted.delete(key);
  let desk = false;
  try { if (existsSync(DESKTOP_FILE)) { rmSync(DESKTOP_FILE); desk = true; } } catch { /* nothing to remove */ }
  return { revoked: had || desk };
}

/** The state the console renders: what is allowed, for how long, by whom. */
export function status(actor) {
  const c = current(actor);
  return {
    allowed: Boolean(c),
    // Wire shape: the console formats a date, so expiresAt is ISO and the calling
    // code does not have to know whether it came from memory or the desktop file.
    consent: c ? {
      by: c.by,
      source: c.source,
      note: c.note ?? null,
      grantedAt: c.grantedAt,
      expiresAt: new Date(c.expiresAt).toISOString(),
      expiresInMs: Math.max(0, c.expiresAt - Date.now()),
      scopes: c.scopes,
    } : null,
    scopes: SCOPES,
    ttlMs: TTL_MS,
    desktopFile: DESKTOP_FILE,
    host: hostname(),
    user: userInfo().username,
  };
}

/** Express middleware: refuse an unapproved request before it probes anything. */
export function requireConsent(req, _res, next) {
  const c = current(req.session?.user);
  if (!c) {
    const e = new Error(
      'The system check needs permission before it looks at anything. Allow it for ten minutes, ' +
      'or run docs\\tools\\approve-system-check.ps1 on the machine hosting the server.');
    e.status = 403;
    e.apiCode = 'CONSENT_REQUIRED';
    return next(e);
  }
  req.consent = c;
  next();
}

/** Used by the desktop script's counterpart, and by tests. */
export function writeDesktopApproval({ approvedBy, scopes = SCOPE_KEYS, note = null, minutes = 10 } = {}) {
  const expiresAt = new Date(Date.now() + Math.max(1, Math.min(60, minutes)) * 60_000);
  const body = {
    approvedBy: approvedBy || userInfo().username,
    machine: hostname(),
    at: new Date().toISOString(),
    expiresAt: expiresAt.toISOString(),
    scopes,
    note,
  };
  writeFileSync(DESKTOP_FILE, `${JSON.stringify(body, null, 2)}\n`);
  return body;
}
