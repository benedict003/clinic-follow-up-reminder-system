// docs/tools/build-reviewer-docx.js
//
// Builds the reviewer for the panel: a Laravel refresher and a capstone review in one
// document, written to docs/reviewer/.
//
//   node docs/tools/build-reviewer-docx.js
import { readFileSync, writeFileSync, mkdirSync, rmSync, cpSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { crc32 } from 'node:zlib';

const here = dirname(fileURLToPath(import.meta.url));
const repo = join(here, '..', '..');   // docs/tools -> repo root
const TEMPLATE = join(repo, 'Module17', 'Module17.docx');
const OUT_DIR = join(repo, 'docs', 'reviewer');
const WORK = join(here, '.docx-build');



const pht = (iso) => new Date(new Date(iso).getTime() + 8 * 3600 * 1000).toISOString().replace('T', ' ').slice(0, 19);
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function runs(text, { size = 21, bold = false, mono = false } = {}) {
  const parts = String(text).split(/(\*\*[^*]+\*\*|`[^`]+`)/g).filter(Boolean);
  return parts.map((part) => {
    let t = part, b = bold, m = mono;
    if (part.startsWith('**') && part.endsWith('**')) { t = part.slice(2, -2); b = true; }
    else if (part.startsWith('`') && part.endsWith('`')) { t = part.slice(1, -1); m = true; }
    const font = m ? 'Consolas' : 'Times New Roman';
    return `<w:r><w:rPr><w:rFonts w:ascii="${font}" w:hAnsi="${font}" w:cs="${font}" w:eastAsia="${font}"/>`
      + `${b ? '<w:b/>' : ''}<w:sz w:val="${m ? size - 3 : size}"/></w:rPr>`
      + `<w:t xml:space="preserve">${esc(t)}</w:t></w:r>`;
  }).join('');
}

const p = (text = '', { size = 21, bold = false, spaceAfter = 110, align } = {}) =>
  `<w:p><w:pPr><w:spacing w:after="${spaceAfter}"/>${align ? `<w:jc w:val="${align}"/>` : ''}</w:pPr>${runs(text, { size, bold })}</w:p>`;

const h = (text, level = 1) => {
  const style = level === 1 ? 'Heading1' : level === 2 ? 'Heading2' : 'Heading3';
  return `<w:p><w:pPr><w:pStyle w:val="${style}"/><w:spacing w:before="${level === 1 ? 340 : 250}" w:after="110"/></w:pPr>`
    + runs(text, { size: level === 1 ? 27 : 24, bold: true }) + '</w:p>';
};

function table(rows, widths, { size = 16 } = {}) {
  const grid = widths.map((w) => `<w:gridCol w:w="${w}"/>`).join('');
  const body = rows.map((row, r) => {
    const cells = row.map((cell, i) => {
      const head = r === 0;
      const shade = head ? '<w:shd w:val="clear" w:color="auto" w:fill="E8EDEA"/>' : '';
      return `<w:tc><w:tcPr><w:tcW w:w="${widths[i]}" w:type="dxa"/>${shade}</w:tcPr>`
        + `<w:p><w:pPr><w:spacing w:after="16" w:before="16"/></w:pPr>${runs(cell, { size, bold: head })}</w:p></w:tc>`;
    }).join('');
    return `<w:tr>${r === 0 ? '<w:trPr><w:tblHeader/></w:trPr>' : ''}${cells}</w:tr>`;
  }).join('');
  return '<w:tbl><w:tblPr><w:tblStyle w:val="Table1"/><w:tblW w:w="9350" w:type="dxa"/>'
    + '<w:tblBorders><w:top w:color="000000" w:space="0" w:sz="4" w:val="single"/><w:left w:color="000000" w:space="0" w:sz="4" w:val="single"/>'
    + '<w:bottom w:color="000000" w:space="0" w:sz="4" w:val="single"/><w:right w:color="000000" w:space="0" w:sz="4" w:val="single"/>'
    + '<w:insideH w:color="000000" w:space="0" w:sz="4" w:val="single"/><w:insideV w:color="000000" w:space="0" w:sz="4" w:val="single"/></w:tblBorders>'
    + '<w:tblLayout w:type="fixed"/><w:tblLook w:val="0400"/></w:tblPr>'
    + `<w:tblGrid>${grid}</w:tblGrid>${body}</w:tbl>`;
}

const code = (lines) => lines.map((line) =>
  `<w:p><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/><w:shd w:val="clear" w:color="auto" w:fill="F2F4F3"/><w:ind w:left="100"/></w:pPr>`
  + `<w:r><w:rPr><w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:cs="Consolas"/><w:sz w:val="16"/></w:rPr>`
  + `<w:t xml:space="preserve">${esc(line) || ' '}</w:t></w:r></w:p>`).join('');

const EMU = 914400;
const MEDIA = [];
let imgSeq = 1200;
function image(file, { maxWIn = 6.2, maxHIn = 4.0, caption } = {}) {
  const abs = join(here, 'screens', file);
  const buf = readFileSync(abs);
  const w = buf.readUInt32BE(16), hh = buf.readUInt32BE(20);
  const scale = Math.min((maxWIn * EMU) / w, (maxHIn * EMU) / hh);
  const cx = Math.round(w * scale), cy = Math.round(hh * scale);
  const id = imgSeq++;
  const rid = `rIdM17_${MEDIA.length + 1}`;
  MEDIA.push({ rid, path: abs, name: `m17-${MEDIA.length + 1}.png` });
  const drawing = '<w:p><w:pPr><w:jc w:val="center"/><w:spacing w:before="60" w:after="40"/></w:pPr>'
    + '<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0">'
    + `<wp:extent cx="${cx}" cy="${cy}"/><wp:effectExtent l="0" t="0" r="0" b="0"/>`
    + `<wp:docPr id="${id}" name="${esc(file)}" descr="${esc(file)}"/>`
    + '<wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect="1"/></wp:cNvGraphicFramePr>'
    + '<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">'
    + '<pic:pic>'
    + `<pic:nvPicPr><pic:cNvPr id="${id}" name="${esc(file)}"/><pic:cNvPicPr/></pic:nvPicPr>`
    + `<pic:blipFill><a:blip r:embed="${rid}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>`
    + `<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr>`
    + '</pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>';
  return drawing + (caption ? p(caption, { size: 15, align: 'center', spaceAfter: 160 }) : '');
}

const titleBlock = (title, lines) =>
  `<w:p><w:pPr><w:pStyle w:val="Title"/><w:spacing w:after="60"/></w:pPr>${runs(title, { size: 42, bold: true })}</w:p>`
  + lines.map((l, i) => p(l, { size: i === 0 ? 26 : 22, spaceAfter: 20 })).join('');

const metaTable = () => table([
  ['Field', 'Value'],
  ['Learner', 'WILLIAM BENEDICT R. BINWAG'],
  ['Student number', '22-11990'],
  ['Course outcome alignment', 'CLO5, CLO6'],
  ['System under test', 'Clinic Follow-Up Reminder System — backend/ and lib/, tag `module17`'],
  ['UAT harness', 'backend/tests/m17-uat.js — 8 scenarios, 2 roles, plus OpenAPI conformance'],
  ['Runs recorded', `01-uat (${pht(run1.ranAt)} PHT), 02-uat-retest (${pht(run2.ranAt)} PHT)`],
  ['UAT database', 'clinic_followup_m17 — fictional patients only, created per run'],
  ['Decision authority', 'The assigned university office. The acceptance block in the results is unsigned'],
], [2350, 7000]);

// ── 1. report ──────────────────────────────────────────────────────────────
function writeZip(dir, outFile) {
  const files = [];
  const walk = (d) => {
    for (const n of readdirSync(d)) {
      const full = join(d, n);
      if (statSync(full).isDirectory()) walk(full); else files.push(full);
    }
  };
  walk(dir);
  const locals = [], centrals = [];
  let offset = 0;
  for (const full of files) {
    const name = relative(dir, full).split('\\').join('/');
    const data = readFileSync(full);
    const crc = crc32(data) >>> 0;
    const nameBuf = Buffer.from(name, 'utf8');
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(0, 8);
    lh.writeUInt16LE(0x21, 12); lh.writeUInt32LE(crc, 14);
    lh.writeUInt32LE(data.length, 18); lh.writeUInt32LE(data.length, 22);
    lh.writeUInt16LE(nameBuf.length, 26);
    locals.push(lh, nameBuf, data);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6);
    ch.writeUInt16LE(0x21, 14); ch.writeUInt32LE(crc, 16);
    ch.writeUInt32LE(data.length, 20); ch.writeUInt32LE(data.length, 24);
    ch.writeUInt16LE(nameBuf.length, 28); ch.writeUInt32LE(offset, 42);
    centrals.push(ch, nameBuf);
    offset += 30 + nameBuf.length + data.length;
  }
  const cd = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  writeFileSync(outFile, Buffer.concat([...locals, cd, end]));
}

const DOC_HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
  + '<w:document xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" '
  + 'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" '
  + 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" '
  + 'xmlns:w14="http://schemas.microsoft.com/office/word/2010/wordml" '
  + 'xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" '
  + 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" '
  + 'xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture" mc:Ignorable="w14">';

const SECT = '<w:sectPr><w:pgSz w:h="15840" w:w="12240" w:orient="portrait"/>'
  + '<w:pgMar w:bottom="1440" w:top="1440" w:left="1440" w:right="1440" w:header="720" w:footer="720"/>'
  + '<w:pgNumType w:start="1"/></w:sectPr>';

function build(file, makeBody) {
  MEDIA.length = 0;
  const body = makeBody();
  rmSync(WORK, { recursive: true, force: true });
  mkdirSync(WORK, { recursive: true });
  cpSync(TEMPLATE, join(WORK, 'template.docx'));
  execFileSync('powershell', ['-NoProfile', '-Command',
    'Add-Type -AssemblyName System.IO.Compression.FileSystem; '
    + `[System.IO.Compression.ZipFile]::ExtractToDirectory('${join(WORK, 'template.docx')}', '${join(WORK, 'x')}')`]);

  rmSync(join(WORK, 'x', 'word', 'media'), { recursive: true, force: true });
  const relsPath = join(WORK, 'x', 'word', '_rels', 'document.xml.rels');
  let rels = readFileSync(relsPath, 'utf8').replace(/<Relationship [^>]*relationships\/image"[^>]*\/>/g, '');

  writeFileSync(join(WORK, 'x', 'word', 'document.xml'),
    DOC_HEAD + `<w:body>${body.join('')}${SECT}</w:body></w:document>`);

  if (MEDIA.length) {
    mkdirSync(join(WORK, 'x', 'word', 'media'), { recursive: true });
    const extra = MEDIA.map((m) => {
      cpSync(m.path, join(WORK, 'x', 'word', 'media', m.name));
      return `<Relationship Id="${m.rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/${m.name}"/>`;
    }).join('');
    rels = rels.replace('</Relationships>', extra + '</Relationships>');
  }
  writeFileSync(relsPath, rels);

  const ctPath = join(WORK, 'x', '[Content_Types].xml');
  let ct = readFileSync(ctPath, 'utf8');
  if (!ct.includes('Extension="png"')) {
    ct = ct.replace('</Types>', '<Default Extension="png" ContentType="image/png"/></Types>');
    writeFileSync(ctPath, ct);
  }

  mkdirSync(OUT_DIR, { recursive: true });
  const out = join(OUT_DIR, file);
  rmSync(out, { force: true });
  writeZip(join(WORK, 'x'), out);
  console.log(`wrote ${file}`);
}



// ── the reviewer ───────────────────────────────────────────────────────────
function buildReviewer() {
  const b = [];

  b.push(p('Capstone Reviewer', { size: 40, bold: true, align: 'center', spaceAfter: 30 }));
  b.push(p('Laravel refresher · panel defence notes', { size: 22, align: 'center', spaceAfter: 20 }));
  b.push(p('Clinic Follow-Up Reminder System', { size: 20, align: 'center', spaceAfter: 20 }));
  b.push(p('WILLIAM BENEDICT R. BINWAG · 22-11990', { size: 18, align: 'center', spaceAfter: 20 }));
  b.push(p('PFEBSIT 002 · First Semester, A.Y. 2026–2027 · University of La Salette, Inc.', { size: 17, align: 'center', spaceAfter: 220 }));

  // ── Part 1 ───────────────────────────────────────────────────────────────
  b.push(h('Part 1 — Laravel, the short version'));
  b.push(p('Enough to answer a panel without notes. Each row is the question behind the question.'));

  b.push(h('1.1 The request lifecycle', 2));
  b.push(p('**1.** The web server sends every request to `public/index.php`. **2.** Composer boots the framework; the HTTP kernel is resolved. **3.** The request passes through global middleware. **4.** The router matches a route and collects its middleware. **5.** Route middleware runs (auth, throttle, bindings). **6.** The controller method or closure handles it, usually through a form request for validation. **7.** A response travels back out through the middleware in reverse. **8.** The kernel sends it and terminates: queued listeners, session write, cleanup.'));
  b.push(p('Say the important part out loud: **a request never reaches your controller until validation and authorisation have already been decided.**'));

  b.push(h('1.2 The pieces, and what each is for', 2));
  b.push(table([
    ['Piece', 'What it does', 'Where it lives'],
    ['Route', 'Maps a method and URI to an action', 'routes/web.php, routes/api.php'],
    ['Middleware', 'Runs before or after a request: auth, throttle, CORS, CSRF', 'app/Http/Middleware'],
    ['Controller', 'One class per resource; thin, delegates to services or models', 'app/Http/Controllers'],
    ['Form request', 'Validation plus authorisation for one request', 'app/Http/Requests'],
    ['Eloquent model', 'A table as an object, with relationships and scopes', 'app/Models'],
    ['Migration', 'Versioned schema change, run with artisan migrate', 'database/migrations'],
    ['Seeder / factory', 'Fictional data for demos and tests', 'database/seeders, factories'],
    ['Blade view', 'Server-rendered template with layouts and components', 'resources/views'],
    ['Config + .env', 'Environment values; .env is never committed', 'config/, .env'],
    ['Job + queue', 'Work that must not block the request', 'app/Jobs, queue worker'],
    ['Scheduler', 'Time-based tasks, one cron entry', 'routes/console.php, schedule:run'],
  ], [1900, 5000, 2450]));

  b.push(h('1.3 Eloquent, and the one mistake everybody makes', 2));
  b.push(p('A model is a table. `$post->comments` is a relationship. `Post::with(\'comments\')->get()` loads them in two queries; a loop over `Post::all()` that touches `$post->comments` runs one query per row — the **N+1 problem**. Every panel asks this. The fix is eager loading, and the proof is the query count, not an opinion.'));

  b.push(h('1.4 Auth and security, in four lines', 2));
  b.push(p('**Guards** decide who is logged in; **policies and gates** decide whether they may do this particular thing. **Sanctum** issues API tokens or SPA cookies. Writes carry a **CSRF token**; forms are protected by Blade\'s `@csrf`. Passwords go through `Hash::make`, never md5. Mass assignment is bounded by `$fillable`. Rate limiting is `throttle:` on the route, not a hidden button.'));

  b.push(h('1.5 Twelve questions a panel actually asks', 2));
  b.push(table([
    ['Question', 'Answer in one breath'],
    ['Difference between route and controller middleware?', 'Route middleware is attached to one route or group; controller middleware is declared inside the controller. Both run after global middleware.'],
    ['Why form requests instead of `$request->validate()`?', 'One class owns validation and authorisation for one request, so the controller stays readable and the rules are testable on their own.'],
    ['What is route model binding?', 'Laravel resolves `Post $post` from the URI segment and answers 404 itself, so the controller never queries by hand.'],
    ['What is a service container?', 'The dependency-injection registry: classes ask for what they need in the constructor and the container builds them.'],
    ['Eloquent or query builder?', 'Eloquent for model behaviour and relationships, the query builder for reports where the shape matters more than the model.'],
    ['What is a migration for?', 'Schema as version control: every change is a file that can be reviewed, rerun and rolled back.'],
    ['How do you stop N+1?', 'Eager load with `with()`, and check the query count in a test.'],
    ['Where do secrets live?', 'In `.env`, which is gitignored; `config/*` reads it and `config:cache` freezes it for production.'],
    ['What is middleware for authorisation?', 'Nothing — authorisation belongs in policies. Middleware admits or refuses the request as a whole.'],
    ['How does Laravel defend against SQL injection?', 'Bindings: Eloquent and the query builder parameterise values; raw SQL must bind too.'],
    ['Why queue a job?', 'A slow or flaky dependency must not hold a user\'s request open; the queue retries with backoff and records failure.'],
    ['How do you test it?', 'Feature tests through the HTTP layer with `RefreshDatabase`, asserting status, database state and the response a person reads.'],
  ], [3300, 6050]));

  // ── Part 2 ───────────────────────────────────────────────────────────────
  b.push(h('Part 2 — The capstone'));
  b.push(h('2.1 What the system is', 2));
  b.push(p('A clinic follow-up register for a university clinic. Staff book a visit, the system plans and sends reminders on the patient\'s channel, records delivery, takes the patient\'s reply, and puts anything that needs a person in front of one. A student signs in to a portal, sees their own next visit, confirms or cancels it, and can write to the clinic.'));
  b.push(p('**Stack:** Node.js 26 + Express 5 (ESM), MySQL/MariaDB, Flutter Web. Loopback only, fictional data, no provider credentials.'));

  b.push(h('2.2 Architecture', 2));
  b.push(code([
    'browser (Flutter Web, /app/)  ·  staff console  ·  student portal',
    '        │  session cookie, CSRF on every write',
    '        ▼',
    'Express API 127.0.0.1:3400  ────  MySQL/MariaDB 127.0.0.1:3306',
    '   ├── /api/clinical      board, records, contact, close',
    '   ├── /api/ops           appointments, outbox, replies, tasks, waitlist',
    '   ├── /api/portal        the student\'s own visits and messages',
    '   ├── /api/secure        minimised disclosure, sealed to one partner',
    '   ├── /api/system        live module probes (behind consent)',
    '   └── worker             reminder sweep, dispatch, receipts, escalation',
    '        │',
    '        ▼',
    'partner receiver (TLS, pinned) · channel simulator (one swappable file)',
  ]));

  b.push(h('2.3 What each module delivered', 2));
  b.push(table([
    ['Module', 'Delivered', 'Proof'],
    ['13', 'Durable reminder queue: bounded retry, escalation, audited attempts', '37-case collection; 13/13 demonstration'],
    ['14', 'Minimised record sealed for one partner; the API cannot open it', 'keyinfo shows no recipient key'],
    ['15', 'Integration testing and hardening; the clinical workflow', '37/37 after the changes'],
    ['16', 'Readiness vs liveness, compression, rollback rehearsal', 'rollback in 179 ms on 400 rows'],
    ['17', 'UAT, the OpenAPI contract (30 operations), handover', '8/8 accepted, 30/30 operations'],
    ['18', 'Automatic reminders, the student portal, the defence', '13 acts, 26/26 ops cases'],
    ['19', 'Clinic console: book, remind, reply, route, waitlist', '26/26 cases; live module probes'],
  ], [900, 5600, 2850]));

  b.push(h('2.4 Data model', 2));
  b.push(p('**Register:** users, sessions, patients, follow_ups, reminder_jobs, reminder_attempts, reminder_alerts, follow_up_events. **Exchange:** secure_outbox, secure_inbox. **Operations:** appointments, outbound_messages, inbound_messages, staff_tasks, waitlist, message_templates. Sixteen tables; `users.patient_id` is the link that makes a student a patient.'));

  b.push(h('2.5 The controls a panel will probe', 2));
  b.push(table([
    ['Control', 'How it works'],
    ['Roles', 'nurse, doctor, student. Enforced on the server; hiding a button is not a control.'],
    ['Session', 'HttpOnly, SameSite=Lax cookie; every write also needs X-CSRF-Token.'],
    ['Patient scoping', 'The portal reads the patient id from the session row — no parameter can name another patient.'],
    ['Rate limits', 'Per user and per username on login, so one noisy client cannot lock out a clinic behind one NAT.'],
    ['Minimised disclosure', 'Four fields leave; five are withheld by construction, and the API holds no recipient private key.'],
    ['Consent gate', 'The system check runs nothing until a named person allows it; 403 CONSENT_REQUIRED otherwise.'],
    ['Bounded automation', 'Attempt budget, backoff with jitter, terminal needs_human with one alert; no unbounded retry.'],
  ], [2300, 7050]));

  b.push(h('2.6 Evidence, and how to reproduce it', 2));
  b.push(table([
    ['Suite', 'Command', 'Expected'],
    ['Integration collection', 'node --env-file=.env tests/m15-collection.js', '37/37'],
    ['UAT + contract', 'node --env-file=.env tests/m17-uat.js', '8/8 · 30/30 operations'],
    ['Final demonstration', 'node --env-file=.env tests/m18-demo.js', '13/13 acts'],
    ['Clinic operations', 'node --env-file=.env tests/m19-clinicops.js', '26/26 cases'],
    ['Flutter', 'flutter test', '35/35'],
    ['Prove the checks are real', 'node --env-file=.env docs/tools/prove-system-check.js', 'file probe flips red and back'],
  ], [2300, 4700, 2350]));

  b.push(h('2.7 Seven-minute demonstration', 2));
  b.push(p('**1.** Sign in as `nurse1`, book a visit for `2026-00003` (Today → Book). Say: the reminders are planned from the event. **2.** Open Messages: the queued reminder, then delivered. **3.** Sign in as `student3`, portal → *I will be there*; back in the console the visit is Confirmed and the remaining nudges are cancelled. **4.** As `student2`, write a message; as `nurse1`, show the task it raised. **5.** More → Modules & system check → allow → Run all: the terminal prints each probe. **6.** Prove it: `prove-system-check.js` renames a file and the check goes red. **7.** Sign in as `student6`: nothing booked — the empty state is shown, not hidden.'));

  b.push(h('2.8 Questions the panel will ask', 2));
  b.push(table([
    ['Question', 'Answer'],
    ['Why not Laravel?', 'The course allowed an approved backend. Express was chosen for a small, dependency-light service whose tests run in Node without a framework boot. Every Laravel concept has an equivalent here — routing in server.js, middleware in security.js and auth.js, migrations in schema-*.sql with migrate-*.js, validation at each route, and the ORM replaced by explicit SQL.'],
    ['Where is the database schema?', 'backend/schema.sql, schema-14, schema-clinic, schema-18, schema-19, each idempotent, applied in that order.'],
    ['How do you prevent duplicate reminders?', 'A unique index on sha256(appointment|template|window); the second insert loses by design.'],
    ['What happens if the provider is down?', 'Transient failure retries to the budget then needs_human with one alert; permanent failure escalates on the first attempt.'],
    ['How do you know a student cannot see another?', 'The patient id comes from the session; act S24 signs in two students and asserts 404 for the other.'],
    ['What is not finished?', 'One person acted every role, no real provider, no penetration test, no concurrency measurement of the portal and the sweep.'],
  ], [3000, 6350]));

  b.push(h('2.9 Limitations, stated plainly', 2));
  b.push(p('Fictional data only; loopback only. The channel is a deterministic simulator behind one file, not a provider. The office acceptance block is deliberately unsigned because the learner acted every role. Nothing here authorises use with real patient data.'));

  // ── Part 3 ───────────────────────────────────────────────────────────────
  b.push(h('Part 3 — The morning of the defence'));
  b.push(table([
    ['Before', 'Do'],
    ['Software', 'Start MySQL; `npm start` in backend; open http://localhost:3400/app/; Ctrl+Shift+R'],
    ['Data', 'Log in once as each of the six students and note what they see'],
    ['Evidence', 'Have demo.json, the four suites and the module check open in tabs'],
    ['Failure', 'If the live demo dies: run the harness, show the recorded run, and say that it is recorded'],
  ], [1800, 7550]));
  b.push(p('**Three sentences to have ready.** What it is: a follow-up register that reminds, hears back, and routes what needs a person. What it proves: 26 operations tested, 26 clinic cases, 13 demonstration acts, 35 widget tests, all rerunnable. What it does not claim: real patients, a real provider, or a finished office acceptance.'));

  return b;
}

build('Capstone-Reviewer.docx', buildReviewer);
console.log('done');
