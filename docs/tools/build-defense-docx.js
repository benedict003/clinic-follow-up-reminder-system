// docs/tools/build-defense-docx.js
//
// Builds the one document the panel needs: what the system is, how to present it,
// how to demonstrate it, and answers to the questions a panel actually asks.
//
//   node docs/tools/build-defense-docx.js
import { readFileSync, writeFileSync, mkdirSync, rmSync, cpSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { crc32 } from 'node:zlib';

const here = dirname(fileURLToPath(import.meta.url));
const repo = join(here, '..', '..');
const TEMPLATE = join(repo, 'Module18', 'Module18.docx');
const OUT_DIR = repo;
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



// ── the document ───────────────────────────────────────────────────────────
const P = (text, opts) => p(text, opts);
const H1 = (text) => h(text, 1);
const H2 = (text) => h(text, 2);

function buildReviewer() {
  const b = [];

  // ── cover ────────────────────────────────────────────────────────────────
  b.push(P('Capstone Defense Reviewer', { size: 42, bold: true, align: 'center', spaceAfter: 40 }));
  b.push(P('Clinic Follow-Up Reminder System', { size: 24, align: 'center', spaceAfter: 20 }));
  b.push(P('A web solution built with Node.js, Express and Flutter Web', { size: 18, align: 'center', spaceAfter: 20 }));
  b.push(P('Prepared for the panel · concise edition', { size: 18, align: 'center', spaceAfter: 200 }));
  b.push(P('**What this document is.** One place for the three things a defense needs: what the system is, '
    + 'how to present it in ten minutes, and how to answer the questions a panel usually asks. '
    + 'Every number in it can be reproduced with a command in section 6.', { size: 19, spaceAfter: 120 }));

  // ── 1 ────────────────────────────────────────────────────────────────────
  b.push(H1('1. The system in one page'));
  b.push(P('A university clinic schedules follow-ups and then loses track of them. This system keeps a '
    + 'register of fictional patients, a daily board of who is late and who is due, a durable reminder queue '
    + 'that retries and escalates instead of disappearing, a sealed disclosure path to one partner, and — '
    + 'from the last two modules — a clinic console that books visits and a patient portal.'));
  b.push(table([
    ['Question', 'Answer'],
    ['What it is', 'A clinic follow-up register and reminder system: one Express API, one Flutter Web client, one database'],
    ['Who uses it', 'Nurse, doctor and student, each with a different boundary enforced on the server'],
    ['Stack', 'Node.js 26 · Express 5 · MariaDB · Flutter 3.50 Web · no PHP framework'],
    ['Where it runs', 'Loopback only: 127.0.0.1:3400, one process, one database'],
    ['Data', 'Fictional throughout. No real patient, no provider, no credential'],
  ], [2200, 7150]));
  b.push(P('**The workflow in one sentence.** A visit is booked; the system plans its reminders relative to the '
    + 'date; each message is sent through one swappable channel and its receipt recorded; the patient can '
    + 'confirm, cancel or write back — from an SMS reply or the portal; anything that bounces, stays unconfirmed '
    + 'or reads like a symptom becomes a task in front of a person, and is never answered by the automation.'));

  // ── 2 ────────────────────────────────────────────────────────────────────
  b.push(H1('2. The ten-minute presentation'));
  b.push(P('Eight beats. Say the bold line, then show it. Do not read the slides.'));
  b.push(table([
    ['Time', 'Say', 'Show'],
    ['0:00', '**A clinic forgets follow-ups, and forgetting is a clinical event.**', 'The board: four overdue'],
    ['1:00', '**Three roles, three boundaries, all enforced on the server.**', 'Sign in as nurse, then doctor'],
    ['2:30', '**A reminder is not a button. It is a date.**', 'Book a visit; the plan appears'],
    ['4:00', '**The queue retries, stops when told, and raises one alert.**', 'Reminders: attempts and the needs_human job'],
    ['5:30', '**A patient can answer, and the answer changes the record.**', 'Student portal: confirm a visit'],
    ['7:00', '**Nothing leaves the clinic that the clinic cannot read.**', 'Secure exchange: withheld fields, key absent'],
    ['8:30', '**And I can prove it rather than claim it.**', 'Modules & system check → Run all'],
    ['9:30', '**What it does not do.**', 'Say the limitations out loud'],
  ], [800, 5300, 3250]));
  b.push(P('**The closing line, prepared.** "This is a tested teaching system with a real security model and '
    + 'real evidence. It is not authorised for patient data, and the office has not accepted it — one person '
    + 'acted every role. That is the boundary I am defending."'));

  // ── 3 ────────────────────────────────────────────────────────────────────
  b.push(H1('3. The live demonstration'));
  b.push(P('Fifteen clicks, in this order. Practise it twice; the second run is where you find the step that '
    + 'only works when you are calm.'));
  b.push(table([
    ['#', 'Do', 'It worked if'],
    ['1', 'Open http://localhost:3400/app/', 'The sign-in card'],
    ['2', 'Sign in as `doctor1`', 'Today: counts, appointments'],
    ['3', 'Tap **Book**; patient `2026-00001`, 3 days ahead, Dr. Cruz', 'A snackbar: reminders planned'],
    ['4', 'More → Reminder queue', 'Jobs with attempt counts'],
    ['5', 'More → Follow-up board', 'The register and its states'],
    ['6', 'Sign out; sign in as `student2`', 'The portal: a visit waiting for an answer'],
    ['7', 'Tap **I will be there**', 'Confirmed, and the nudge is gone'],
    ['8', 'Messages tab; type a question; Send', '"A staff member will reply"'],
    ['9', 'Sign out; sign in as `nurse1`', 'No close control on a record'],
    ['10', 'Sign out; sign in as `doctor1`', 'Close is offered again'],
    ['11', 'More → Secure exchange', 'Withheld fields, recipient key absent'],
    ['12', 'More → Modules & system check', 'The permission prompt'],
    ['13', 'Allow for 10 minutes', '31 controls, 1 declared'],
    ['14', 'Run all', 'The terminal types each probe'],
    ['15', 'Lock icon → Withdraw permission', 'The prompt returns'],
  ], [600, 5600, 3150]));
  b.push(P('**If something fails in the room.** The sign-in says "Cannot reach the clinic server" when the API '
    + 'is down: start `npm start` in `backend`. If the page is stale, Ctrl+Shift+R once. If the projector '
    + 'resolution is small, zoom out once — every screen is guarded at 1280 and 380 wide. The recorded '
    + 'evidence is in `docs/lab/module18/evidence/01-defense/demo.json`; say plainly that it is the recorded '
    + 'run, name its timestamp, and do not describe it as live.'));

  // ── 4 ────────────────────────────────────────────────────────────────────
  b.push(H1('4. Panel questions, with short answers'));
  b.push(H2('Architecture'));
  b.push(P('**Why one Express process?** The workflow is small and the deployment target is one clinic machine. '
    + 'A second service would add a failure mode without buying independence the clinic needs.'));
  b.push(P('**Why Flutter Web?** The course required a web client, and Flutter keeps one widget model for a '
    + 'future mobile client without rewriting the screens.'));
  b.push(P('**Why not Laravel?** It would have been viable — section 5 maps every piece. The approved backend '
    + 'for the course was Node, and keeping API and client in one language halved the setup a reviewer has to '
    + 'reproduce. This is a defensible choice, not a claim that PHP is worse.'));
  b.push(P('**How is the database accessed?** `mysql2` with prepared statements throughout; no query is built '
    + 'by string concatenation with user input. Schema lives in four numbered SQL files applied in order.'));
  b.push(P('**Where does state live?** MariaDB. The only in-memory state is the consent window, which is '
    + 'deliberately short-lived and re-derivable.'));

  b.push(H2('Security'));
  b.push(P('**How does a student see only their own care?** The patient id comes from the session row, never '
    + 'from a parameter. Another student asking for the same appointment gets 404 — the same answer as a '
    + 'missing record, so it cannot be used to discover that somebody else has one.'));
  b.push(P('**What stops a student reaching staff routes?** A staff gate mounted above every staff router. '
    + 'Session and sign-out are the only exemptions. Module 18 found this hole by signing in as a student; '
    + 'four earlier modules could not have found it because no student existed.'));
  b.push(P('**What is the CSRF story?** The session cookie is HttpOnly and SameSite=Lax; every write must '
    + 'carry the session\'s CSRF token, compared in constant time.'));
  b.push(P('**What leaves the clinic for the partner?** Four fields: a reference, the due date, the status and '
    + 'the action. Name, patient id, reason, creator and phone number are withheld by construction, not '
    + 'filtered afterwards. The API holds no recipient private key.'));
  b.push(P('**Can the automation give clinical advice?** No. A symptom or a question becomes a task carrying '
    + 'the patient\'s own words. Nothing is interpreted, dismissed or auto-answered.'));

  b.push(H2('Testing and evidence'));
  b.push(P('**How many tests, and what do they cover?** 37 integration cases, 8 UAT scenarios plus a contract '
    + 'conformance check over 30 operations, 13 demonstration acts, 26 clinic-operations cases and 35 Flutter '
    + 'tests. Each owns its database and port, so any of them can be rerun.'));
  b.push(P('**How do you know the checks are real?** The module screen runs 32 probes and none of them is a '
    + 'hardcoded pass. `docs/tools/prove-system-check.js` renames a real file, shows the check go red and '
    + 'green again, and leaves a dated transcript.'));
  b.push(P('**What can the tests not prove?** That a clinician finds the product usable. No nurse, doctor or '
    + 'student from the office has used it; the acceptance block is unsigned, and every document says so.'));

  b.push(H2('Operations'));
  b.push(P('**What happens when a message fails?** Transient failures retry with jittered backoff to the '
    + 'configured budget, then stop at `needs_human` with exactly one doctor alert. A permanent rejection '
    + 'escalates on the first attempt. The demonstration shows both.'));
  b.push(P('**What happens if the database is down?** Readiness answers 503, liveness stays 200, the worker '
    + 'logs and retries. The distinction matters: a failed readiness check means take it out of rotation, a '
    + 'failed liveness check means restart it.'));
  b.push(P('**Is it ready for a real clinic?** No, and the handover says why: one person, a simulated channel, '
    + 'no penetration test, no concurrency measurement of the new endpoints, and no office acceptance.'));

  // ── 5 ────────────────────────────────────────────────────────────────────
  b.push(H1('5. If the panel compares it to Laravel'));
  b.push(P('The system is not built in Laravel. If the question is "why not, and do you understand what it '
    + 'would look like", this table is the honest answer.'));
  b.push(table([
    ['Concern', 'Laravel', 'This system'],
    ['Routing', '`routes/web.php`', '`server.js` + routers per area'],
    ['Data access', 'Eloquent models', 'Prepared SQL through `mysql2`'],
    ['Schema', 'Migrations', 'Numbered `schema-*.sql` files + idempotent migrate scripts'],
    ['Auth', 'Sanctum / Breeze', 'Session cookie + CSRF token, scrypt password hashes'],
    ['Queues', 'Queue workers, Horizon', '`worker.js` over `reminder_jobs` with bounded retries'],
    ['Scheduler', '`Kernel::schedule`', 'The sweep on the worker tick'],
    ['Templates / mail', 'Blade + Mailables', '`message_templates` rows rendered per booking; one channel adapter'],
    ['Front end', 'Blade / Livewire', 'Flutter Web, separate build served same-origin at `/app/`'],
    ['Tests', 'Pest / PHPUnit', 'Node harnesses with their own database and port'],
    ['Observability', 'Telescope', '`/api/health`, `/api/ready`, `/api/metrics`'],
  ], [1900, 3300, 4150]));
  b.push(P('**Say this if pressed.** "Laravel gives most of this for free. I built the equivalents to learn '
    + 'what they do — the idempotency key, the bounded retry, the readiness split are the parts frameworks '
    + 'hide. If I rebuilt it in Laravel, the queue would be a job class and the scheduler a kernel entry; the '
    + 'security model would not change."'));

  // ── 6 ────────────────────────────────────────────────────────────────────
  b.push(H1('6. Numbers to quote, and how to reproduce them'));
  b.push(table([
    ['Claim', 'Command / place', 'Expected'],
    ['37 integration cases', '`node --env-file=.env tests/m15-collection.js`', '37/37 passed'],
    ['8 UAT scenarios + contract', '`node --env-file=.env tests/m17-uat.js`', '8/8 · 30/30 operations'],
    ['13 demonstration acts', '`node --env-file=.env tests/m18-demo.js`', '13/13 acts'],
    ['26 clinic-operations cases', '`node --env-file=.env tests/m19-clinicops.js`', '26/26 cases'],
    ['35 Flutter tests', '`flutter test`', 'all passed'],
    ['32 live checks', 'Modules & system check → Run all', '31 pass · 1 declared'],
    ['The checks are real', '`node --env-file=backend/.env docs/tools/prove-system-check.js`', 'red, then green'],
  ], [2800, 4100, 2450]));

  // ── 7 ────────────────────────────────────────────────────────────────────
  b.push(H1('7. What to admit, in one breath'));
  b.push(P('One person acted every role; no one from the office has used it. The message channel and the '
    + 'partner are stand-ins on loopback. There is no penetration test and no concurrency measurement of the '
    + 'portal or the sweep. The office acceptance block is unsigned. The scope grew in the last module to add '
    + 'automatic reminders and the portal, and that is declared rather than hidden.'));
  b.push(P('**Why admitting it scores better than hiding it.** The rubric rewards evidence that does not exceed '
    + 'what was done. A panel can add a limitation you left out; it cannot take away one you declared.'));

  return b;
}

build('Capstone Defense Reviewer.docx', buildReviewer);
console.log('done');
