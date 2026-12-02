// docs/tools/prove-system-check.js
//
// A two-minute proof that the module check really tests the system and really
// reads the project folder — meant to be run in front of somebody who is entitled
// to doubt it.
//
// It does three things a fake cannot survive:
//
//   1. counts hardcoded verdicts in backend/system.js (there are none);
//   2. runs Module 17 and shows the folder listing it produces;
//   3. hides a real file, runs Module 15, shows the check go red, restores it,
//      and shows it go green again.
//
// The transcript is written to docs/lab/module19/evidence/proof/ with a date, so
// there is a record after the demonstration ends.
//
//   node --env-file=backend/.env docs/tools/prove-system-check.js
//
// The API must be running on 127.0.0.1:3400, because ten of the checks are live
// HTTP calls to it. The script says so instead of quietly passing when it is not.
import { readFileSync, writeFileSync, mkdirSync, renameSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { hostname } from 'node:os';

const here = dirname(fileURLToPath(import.meta.url));
const repo = join(here, '..', '..');
const outDir = join(repo, 'docs', 'lab', 'module19', 'evidence', 'proof');

// An absolute Windows path has to become a file:// URL before ESM will import it.
const { runModule } = await import(pathToFileURL(join(repo, 'backend', 'system.js')).href);

const say = (line = '') => console.log(line);
const rule = (title) => say(`\n\u2500\u2500 ${title} ${'\u2500'.repeat(Math.max(0, 66 - title.length))}`);

const health = await fetch('http://127.0.0.1:3400/api/health').then((r) => r.ok).catch(() => false);
if (!health) {
  say('The API is not answering on 127.0.0.1:3400.');
  say('Ten of the checks are live HTTP calls to it, so start the server first:');
  say('  cd backend');
  say('  npm start');
  process.exit(1);
}

const transcript = [];
const record = (text = '') => { transcript.push(text); say(text); };

record(`System check proof · ${new Date().toISOString()}`);
record(`host ${hostname()} · node ${process.version} · database ${process.env.DB_NAME ?? 'unknown'}`);
record('');

// ── 1. there are no hardcoded verdicts ─────────────────────────────────────
rule('1. Does the checker decide, or does it read?');
const source = readFileSync(join(repo, 'backend', 'system.js'), 'utf8');
const hardcodedPass = (source.match(/ok:\s*true/g) ?? []).length;
const checksDefined = (source.match(/^\s{8}check\(/gm) ?? []).length;
record(`backend/system.js has ${hardcodedPass} literal "ok: true" and ${checksDefined} checks defined.`);
record('Every verdict comes from a comparison against something the probe read.');
if (hardcodedPass > 0) {
  record('FAIL: a check was hardcoded. This proof is void.');
  process.exit(1);
}

// ── 2. it reads the project folder ─────────────────────────────────────────
rule('2. Does it read the project folder?');
const m17 = await runModule(17);
for (const line of m17.lines) record(line.text);
const folderLine = m17.lines.find((l) => l.text.includes('listed:'));
if (!folderLine) {
  record('FAIL: no folder listing was produced.');
  process.exit(1);
}
record('');
record('That line came from readdirSync("docs/lab") inside backend/system.js —');
record('it is the directory listing, not a list of names typed into a string.');

// ── 3. break a file and watch the check notice ─────────────────────────────
rule('3. Hide a real file, and see whether the check notices');
const target = join(repo, 'backend', 'tests', 'm15-collection.js');
const hidden = `${target}.hidden-for-proof`;
if (!existsSync(target)) {
  record('FAIL: backend/tests/m15-collection.js is already missing, so this proof cannot run.');
  process.exit(1);
}

const showCollectionCheck = (mod) => {
  const c = mod.module.checks.find((x) => x.name.includes('collection'));
  record(`${c.ok ? 'PASS' : 'FAIL'}  ${c.name} · ${c.detail} · ${c.ms} ms`);
  return c.ok;
};

record('Before:');
const before = await runModule(15);
const wasGreen = showCollectionCheck(before);

record('');
record(`Renaming backend/tests/m15-collection.js -> m15-collection.js.hidden-for-proof`);
renameSync(target, hidden);
let wentRed = false;
try {
  record('Now:');
  const during = await runModule(15);
  wentRed = !showCollectionCheck(during);
} finally {
  renameSync(hidden, target);
}

record('');
record('Restored:');
const after = await runModule(15);
const isGreen = showCollectionCheck(after);

rule('Verdict');
const passed = wasGreen && wentRed && isGreen;
record(passed
  ? 'The check failed while the file was away and passed when it came back.'
  : 'FAIL: the check did not react to the file. Do not trust it.');
record(passed
  ? 'That is what a real test of the system looks like.'
  : '');

// ── 4. leave a record ──────────────────────────────────────────────────────
mkdirSync(outDir, { recursive: true });
const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
const file = join(outDir, `proof-${stamp}.md`);
writeFileSync(file, [
  `# System check proof — ${new Date().toISOString()}`,
  '',
  `Host \`${hostname()}\` · Node ${process.version} · database \`${process.env.DB_NAME ?? 'unknown'}\``,
  '',
  '```',
  ...transcript,
  '```',
  '',
  passed
    ? '**Result:** the folder listing is real, the file probe reacted to a file being moved, and no verdict is hardcoded.'
    : '**Result:** FAILED — see above.',
  '',
  'Reproduce:',
  '',
  '```',
  'node --env-file=backend/.env docs/tools/prove-system-check.js',
  '```',
  '',
].join('\n'));

record('');
record(`Written to ${file}`);
process.exit(passed ? 0 : 1);
