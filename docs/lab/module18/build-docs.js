// docs/lab/module18/build-docs.js
//
// Builds the three Module 18 documents from the evidence the harness wrote:
//
//   Module18/Module18.docx                      the report
//   Module18/Module18-evidence.docx             the act record, access control and the captures
//   Module18/Module 18-operational-manual.docx  running it, verifying it, releasing it
//
//   node docs/lab/module18/build-docs.js
import { readFileSync, writeFileSync, mkdirSync, rmSync, cpSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { crc32 } from 'node:zlib';

const here = dirname(fileURLToPath(import.meta.url));
const repo = join(here, '..', '..', '..');
const TEMPLATE = join(repo, 'Module17', 'Module17.docx');
const OUT_DIR = join(repo, 'Module18');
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


// ── the evidence this module generates ────────────────────────────────────
const demo = JSON.parse(readFileSync(join(here, 'evidence', '01-defense', 'demo.json'), 'utf8'));
const caps = JSON.parse(readFileSync(join(here, 'screens', 'captures.json'), 'utf8'));
const acts = demo.acts;
const passed = demo.summary.passed;
const total = demo.summary.total;
const sweepMs = demo.summary.autoQueuedSweepMs;

const ACT_NOTE = {
  'M18-1': 'Liveness does no I/O, readiness does, and the three questions answer separately.',
  'M18-2': 'A write carrying only the cookie is refused. The token is not decoration.',
  'M18-3': 'What a clinician opens first: who is late, who is due, what needs a decision.',
  'M18-4': 'The boundary validates before the database sees it, and says which field was wrong.',
  'M18-5': 'The queue filled itself, and asking again returned the same job instead of a second one.',
  'M18-6': 'One attempt, one correlation id, one idempotency key at the gateway.',
  'M18-7': 'A fact about a person, recorded with who said it and when, not a status flipped by a click.',
  'M18-8': 'Hiding a control is not a control: the referee is the server, and it refused.',
  'M18-9': 'Minimised before sealing, delivered to a running partner, and the API holds no way to open it.',
  'M18-10a': 'A transient failure spends the budget and then stops, with one alert rather than a loop.',
  'M18-10b': 'A permanent rejection is not worth retrying, and the classifier says so on the first attempt.',
  'M18-11': 'A person decided, the reason is on the record, and the timeline keeps both halves.',
  'M18-12': 'The row-level boundary: identity from the session, never from a parameter.',
};

const actRows = () => [['Act', 'What it proves', 'Role', 'Result', 'ms'],
  ...acts.map(a => [a.id, ACT_NOTE[a.id] ?? a.title, a.role, a.pass ? 'Pass' : 'FAIL', String(a.ms ?? '')])];

function buildReport() {
  const b = [];
  b.push(p('Module 18', { size: 44, bold: true, align: 'center', spaceAfter: 40 }));
  b.push(p('Final Integration Review and Technical Defense', { size: 26, bold: true, align: 'center', spaceAfter: 40 }));
  b.push(p('Clinic Follow-Up Reminder System', { size: 22, align: 'center', spaceAfter: 20 }));
  b.push(p('PFEBSIT 002 Integrative Programming and Technologies 2 · Weeks 13–18', { size: 19, align: 'center', spaceAfter: 20 }));
  b.push(p(`Demonstration run ${pht(demo.ranAt)} · benedict003`, { size: 18, align: 'center', spaceAfter: 240 }));

  b.push(h('1. Purpose and scope'));
  b.push(p('This module closes the sequence by demonstrating the finished integration and defending the decisions behind it. It is not a new feature specification: the assessed artifact is the working system, the record of it working, and the reasoning a panel can interrogate.'));
  b.push(p('Two capabilities were added at the end, on the owner\'s instruction: a reminder that queues itself when a follow-up becomes due, and a read-only portal through which a student can see their own follow-ups. Section 3 states them and declares the scope change plainly.'));

  b.push(h('2. The sequence in one page'));
  b.push(table([
    ['Module', 'What it added', 'Still proven by'],
    ['13', 'Durable reminder queue with bounded retry, escalation and an audit of every attempt', 'M18-5, 6, 10a, 10b, 11'],
    ['14', 'A minimised record sealed for one partner, with a receipt', 'M18-9'],
    ['15', 'Integration testing and security hardening; the clinical workflow', 'M18-2, 3, 7, 8; 37 collection cases'],
    ['16', 'Performance, readiness versus liveness, compression, rollback rehearsal', 'M18-1'],
    ['17', 'UAT, the OpenAPI contract and the conditional handover', '8 scenarios, 30 operations'],
    ['18', 'Automatic reminders, the student portal, and this defense', 'M18-5, 12'],
  ], [900, 5200, 3250]));

  b.push(h('3. What changed at the end, and why'));
  b.push(p('**Automatic reminders.** Until this module a nurse had to press "Queue reminder" on each follow-up. A clinic does not work that way: the reminder happens because a date arrived. The worker now sweeps for follow-ups that are due, still scheduled, whose patient is not archived, and which have no job for their current version — then calls the same enqueue routine the HTTP route calls. The idempotency key does the rest.'));
  b.push(p('**The student portal.** The person the follow-up is about was the one party who could not see it. A student is now a user linked to exactly one patient record, with two read-only endpoints. The patient id comes from the session row; there is no parameter that could name somebody else. An account with no link is refused rather than shown an empty list.'));
  b.push(p('**The scope change is declared.** The brief warns against expanding the operational scope without review, and this expansion happened after the design was approved. It is recorded here, in the release notes and in the repository history so that an instructor can weigh it. The mitigation is that both capabilities are small, tested, and covered by the negative tests that found the one real defect of this module.'));
  b.push(p('That defect is worth naming. The first student session read the entire clinic board through /api/clinical/worklist and received 200. No earlier module was wrong: with two roles, "signed in" and "works here" were the same question, so no gate existed. A third role separated them. The staff gate, and the negative tests around it, are the most important artifact this module produced.'));

  b.push(h('4. The evidence map, condensed'));
  b.push(table([
    ['Claim', 'Proved by'],
    ['A due follow-up is queued without a human', `M18-5 — job present after ${sweepMs} ms`],
    ['Asking twice creates nothing', 'M18-5 — deduplicated, same job id'],
    ['Retries are bounded and escalate once', 'M18-10a — 3 attempts, 1 alert'],
    ['A permanent rejection is not retried', 'M18-10b — 1 attempt'],
    ['Recovery is possible and recorded', 'M18-11 — retry with reason, 4 attempts across two halves'],
    ['A record leaves and arrives', 'M18-9 — partner receipt and inbox row'],
    ['One student cannot read another', 'M18-12 — cross-student check'],
    ['A student cannot reach staff areas', 'M18-12 — 403 on the worklist'],
  ], [4200, 5150]));

  b.push(h('5. The demonstration'));
  b.push(p(`Thirteen recorded acts, run on ${pht(demo.ranAt)} against a database of its own. Each act writes its expected result before the call and the observed result beside it. Nothing was edited afterwards; the failures this module found are in the record and in the evidence portfolio.`));
  b.push(table(actRows(), [700, 4900, 1100, 1350, 1300]));
  b.push(image('18-01-board-1280.png', { maxWIn: 6.2, caption: 'The board a clinician opens. Records here were queued by the sweep, not by a person.' }));

  b.push(h('6. Results'));
  b.push(table([
    ['Measure', 'Result'],
    ['Demonstration acts', `${passed} of ${total}`],
    ['Automatic queueing', `${sweepMs} ms from due to queued, with no client call`],
    ['Transient failure', '3 attempts, needs_human, exactly 1 alert'],
    ['Permanent failure', '1 attempt, needs_human'],
    ['Recovery', 'succeeded after a doctor retry with a reason'],
    ['Disclosure', 'sealed, delivered, receipt recorded; recipient key absent from the API'],
    ['Row scoping', 'own record visible; the other student refused; staff refused'],
    ['Module 15 regression', '37 of 37'],
    ['Module 17 regression', '8 of 8 accepted, 30 of 30 documented operations exist'],
    ['Flutter tests', '22 of 22'],
    ['Captures', '9 at 1280 and 380'],
  ], [3200, 6150]));

  b.push(h('7. Failure, recovery, and what the system does on its own'));
  b.push(p('The adverse case is not an afterthought. Act 10a runs with a gateway answering 503: the job retries to its budget, stops at needs_human and raises one doctor alert. Act 10b answers 400: the same job escalates on the first attempt, because retrying a permanent rejection only delays the human decision. Act 11 restores the gateway, a doctor retries with a reason, and the timeline keeps both halves.'));
  b.push(image('18-03-recovered.png', { maxWIn: 6.2, caption: 'The recovered job. Four attempts across two halves: the failure is still on the record, which is the point of keeping it.' }));
  b.push(p('The row-level boundary is tested the same way. Act 12 signs in two students and a third account with no patient link, then checks four things: the owner sees the record, the other student does not, the unlinked account is refused with NO_PATIENT_LINK rather than an empty list, and each role is refused the other\'s area.'));
  b.push(image('18-07-portal-1280.png', { maxWIn: 6.2, caption: 'The student portal: two records, their own, and a sentence saying who can change them.' }));

  b.push(h('8. Limitations and residual risk'));
  b.push(p('One person performed every role. No nurse, doctor or student from the office has used this, and the office acceptance block in Module 17 remains unsigned. No penetration test has been run; the controls are reasoned and tested, not attacked. The portal and the sweep have not been measured under concurrency. The partner is a stand-in on loopback, so its storage and retention are unproven. Data is fictional throughout, and retention, consent and records management are outside the evidence.'));
  b.push(p('The conditional handover in Module 17 is unchanged. Nothing in this module authorises use with real patient data.'));

  b.push(h('9. Conclusion'));
  b.push(p(`The system demonstrates the full path a clinic actually needs: a record created, a reminder the clinic queued itself, a delivery, a human record of the call, a refusal the server enforced, a disclosure that arrives without the sender being able to read it, a failure that stopped where it was told to, a recovery a person authorised, and a patient who can see their own care and nobody else's. ${passed} of ${total} acts, with the regression suites for Modules 15 and 17 still green after a new role, a new router and a scheduler were added.`));
  b.push(p('What remains is not code. It is other people using it, and the review that only they can give.'));
  return b;
}

function buildEvidence() {
  const b = [];
  b.push(p('Module 18 — Evidence Portfolio', { size: 32, bold: true, spaceAfter: 60 }));
  b.push(p('Clinic Follow-Up Reminder System · benedict003', { size: 20, spaceAfter: 20 }));
  b.push(p(`Run ${pht(demo.ranAt)} · ${demo.environment.node} · ${demo.environment.platform} · database ${demo.environment.database}`, { size: 18, spaceAfter: 240 }));

  b.push(h('1. How this record was produced'));
  b.push(p('One command owns its own database, API process, gateway and partner receiver. It drops the database at the start, so a run always begins from the same state, and writes both a machine-readable record and a transcript.'));
  b.push(code(['cd backend', 'node --env-file=.env tests/m18-demo.js --label 01-defense', '# expected: 13/13 acts · normal, refused, failed, recovered']));
  b.push(p(`The run took ${Math.round((new Date(demo.finishedAt) - new Date(demo.ranAt)) / 1000)} seconds and made ${demo.summary.gatewayCalls} calls to the stub gateway.`));

  b.push(h('2. The acts, with expected and observed'));
  for (const a of acts) {
    b.push(p(`${a.id} · ${a.title}`, { size: 21, bold: true, spaceAfter: 40 }));
    b.push(p(`**Expected, written before the call.** ${a.expected}`, { size: 18 }));
    b.push(p(`**Observed.** ${JSON.stringify(a.observed)}`, { size: 18 }));
    b.push(p(`**Result.** ${a.pass ? 'Pass' : 'Fail'}${a.ms !== undefined ? ` · ${a.ms} ms` : ''} · role ${a.role}`, { size: 18, spaceAfter: 160 }));
  }

  b.push(h('3. Access control, as tested'));
  b.push(table([
    ['Caller', 'Route', 'Answer', 'Why'],
    ['nurse', 'POST /api/clinical/follow-ups/:id/close', '403 FORBIDDEN_ROLE', 'Closing is a clinical decision'],
    ['doctor', 'POST /api/clinical/follow-ups/:id/close', '200', 'The role that owns the decision'],
    ['student', 'GET /api/clinical/worklist', '403 FORBIDDEN_ROLE', 'The staff area, closed to the third role'],
    ['student', 'GET /api/portal/follow-ups', '200', 'Their own records only'],
    ['student (unlinked)', 'GET /api/portal/follow-ups', '403 NO_PATIENT_LINK', 'Not linked is not the same as nothing to show'],
    ['nurse', 'GET /api/portal/follow-ups', '403 FORBIDDEN_ROLE', 'The portal is the student\'s area'],
    ['no session', 'any', '401 UNAUTHENTICATED', 'Never 403, so a resource cannot be inferred'],
    ['any write', 'no X-CSRF-Token', '403 CSRF_INVALID', 'The token is required, not decorative'],
  ], [1500, 3400, 2000, 2450]));

  b.push(h('4. The captures'));
  b.push(p('Nine captures, taken from the release build served at localhost:3400 against the database this run left behind, at the two widths the brief asks for.'));
  for (const c of caps.captures) {
    const narrow = /380/.test(c.file);
    b.push(image(c.file, { maxWIn: narrow ? 2.35 : 6.2, maxHIn: narrow ? 4.7 : 4.0,
      caption: `${c.file.replace('.png', '')} · ${c.scenario}. ${c.caption}` }));
  }

  b.push(h('5. Regression after the change'));
  b.push(table([
    ['Suite', 'Command', 'Result'],
    ['Module 15 collection', 'tests/m15-collection.js --label 10-m18', '37 of 37 passed'],
    ['Module 17 UAT + contract', 'tests/m17-uat.js --label 10-m18', '8 of 8 accepted · 30 of 30 operations'],
    ['Flutter widget and layout tests', 'flutter test', '22 of 22'],
  ], [2300, 4200, 2850]));

  b.push(h('6. Defects found during this module'));
  b.push(table([
    ['#', 'What happened', 'Root cause', 'Fixed by'],
    ['D-01', 'A student session read the whole clinic board (200)', 'A third role split "signed in" from "works here"; no staff gate existed', 'requireStaff above the staff routers; M18-12'],
    ['D-02', '26 of 37 collection cases failed with 500', 'The harnesses rebuild from a file list that lacked schema-18.sql', 'The file added to all four harnesses'],
    ['D-03', 'The partner answered 500 about its own key', '--env-file does not override a variable already in the environment', 'The key is passed explicitly by the harness'],
    ['D-04', 'The release build was blank', 'Built without --base-href=/app/, then without --no-web-resources-cdn', 'Both flags, documented in the manual'],
  ], [600, 3000, 3200, 2550]));
  b.push(p('D-01 is the most important line in this portfolio. Four modules of automated tests could not have found it, because none of them had a student to sign in as.'));

  b.push(h('7. What the evidence does not show'));
  b.push(p('No independent user. No real gateway or partner. No concurrency measurement of the portal or the sweep. No browser other than headless Chrome, and no assistive-technology session. The sweep is per process. These are stated so that the record is not read as more than it is.'));
  return b;
}

function buildManual() {
  const b = [];
  b.push(p('Module 18 — Operational Manual', { size: 32, bold: true, spaceAfter: 60 }));
  b.push(p('Running the demonstration, verifying each claim, and releasing', { size: 20, spaceAfter: 240 }));

  b.push(h('1. Running the demonstration'));
  b.push(p('Four processes, in this order. The harness starts three of them itself; only the database must already be running.'));
  b.push(table([
    ['Process', 'Port', 'Started by', 'Ready when'],
    ['MySQL/MariaDB', '3306', 'the machine', '3306 is listening'],
    ['Stub gateway', '4798', 'the harness', 'the first act can call it'],
    ['Partner receiver', '4444', 'the harness', 'logs partner.started'],
    ['API', '3418', 'the harness', 'GET /api/health returns 200'],
  ], [2400, 900, 2300, 3750]));
  b.push(code(['cd backend', 'node --env-file=.env tests/m18-demo.js --label 01-defense', '# 13/13 acts · normal, refused, failed, recovered']));
  b.push(p('The harness drops clinic_followup_m18 at the start, so a run is always deterministic. It never touches clinic_followup_lab, and it stops every process it started.'));

  b.push(h('2. Configuration this module added'));
  b.push(table([
    ['Key', 'Default', 'What it does'],
    ['AUTO_QUEUE', 'true', 'The worker queues due follow-ups by itself. Set false to make queueing manual again.'],
    ['AUTO_QUEUE_BATCH', '25', 'The most records one sweep will queue. A thousand records coming due after a holiday must not flood the partner.'],
    ['—', '—', 'The Module 15, 16 and 17 harnesses set AUTO_QUEUE=false so their published numbers stay comparable.'],
  ], [2400, 1000, 5950]));

  b.push(h('3. Creating a student account'));
  b.push(p('A student is a user with the student role and a patient_id. The patient must exist first: the link is a foreign key.'));
  b.push(code([
    '-- 1. the patient',
    "INSERT INTO patients (id, name, category) VALUES ('2026-00021','Fictional Student U','student');",
    '-- 2. the account, linked. The hash comes from the seed script, not from SQL.',
    '--    npm run seed creates student1 and student2; for another account, reuse its pattern.',
    "UPDATE users SET patient_id='2026-00021' WHERE username='student3';",
    '-- 3. verify',
    "SELECT username, role, patient_id FROM users WHERE role='student';",
  ]));
  b.push(p('An account with role student and patient_id NULL is valid but useless: every portal call answers 403 NO_PATIENT_LINK, which is deliberate — an empty list would look like "nothing to do".'));

  b.push(h('4. Verifying the claims'));
  b.push(table([
    ['Claim', 'How to check', 'Expected'],
    ['The clinic queues by itself', 'Start the API with AUTO_QUEUE=true, insert a follow-up due today, watch the log', 'worker.auto_queued with a count'],
    ['Two queue attempts make one job', 'POST /api/reminder-jobs twice with the same followUpId', '201 then 200 deduplicated, same id'],
    ['The queue is bounded', 'Point the gateway at a 503 and create a due follow-up', 'attempts = max, then needs_human, one alert'],
    ['A student sees only their own', 'Sign in two students, compare /api/portal/follow-ups', 'disjoint sets'],
    ['A student cannot reach staff routes', 'student1 GET /api/clinical/worklist', '403 FORBIDDEN_ROLE'],
    ['The API cannot read the disclosure', 'GET /api/secure/keyinfo', 'recipientDecrypt.present = false'],
  ], [2600, 4200, 2550]));

  b.push(h('5. When something is missing'));
  b.push(p('Readiness answers 503 while liveness stays 200: that is "take me out of rotation", not "restart me". The worker never exits on a database error; it logs worker.error and retries on the next tick. A job in needs_human stays there until a doctor retries it or the follow-up is closed — that is the human-approval point, not a fault.'));
  b.push(table([
    ['Symptom', 'Cause', 'Action'],
    ['Sign-in says Cannot reach the clinic server', 'API down, or the app served from another origin', 'Check :3400; the build bakes localhost:3400'],
    ['Reminders stay queued', 'Gateway not running', 'Start scripts/mock-gateway.js'],
    ['Every request 500 after a schema change', 'A harness file list missing a schema file', 'Add it to all four harnesses'],
    ['The release build is blank', 'Built without --base-href=/app/, or without local web resources', 'Rebuild with both flags below'],
  ], [3000, 3300, 3050]));

  b.push(h('6. The build, exactly'));
  b.push(code([
    'flutter build web --release --base-href=/app/ --no-web-resources-cdn',
    'Remove-Item -Recurse -Force backend\\public\\app',
    'New-Item -ItemType Directory backend\\public\\app | Out-Null',
    'Copy-Item -Recurse -Force build\\web\\* backend\\public\\app\\',
  ]));
  b.push(p('Three things must be true at once, and each has failed at least once during this module: the base path, the local CanvasKit, and a replace rather than a merge. Serving the build from any path other than /app/ leaves it calling an origin the backend refuses, which reads to a clinician as a login failure.'));

  b.push(h('7. The release'));
  b.push(p('Branch feature/m18-final-defense; conventional commits; annotated tag module18; a GitHub release titled "Version: Module 18" with the results, the command to reproduce them, the documents list, and an explicit limitations paragraph. The same shape as the previous five releases, so that the sequence reads as one project rather than six deliveries.'));
  b.push(code([
    'git checkout -b feature/m18-final-defense',
    'git commit -m "test(m18): demonstrate the final integration in thirteen acts"',
    'git tag -a module18 -m "Version: Module 18"',
    'git push origin feature/m18-final-defense --tags',
  ]));
  b.push(p('The release notes must not describe this as production ready. It is a tested teaching system with a conditional handover, and the office acceptance block in Module 17 is still unsigned.'));
  return b;
}

build('Module18.docx', buildReport);
build('Module18-evidence.docx', buildEvidence);
build('Module 18-operational-manual.docx', buildManual);
console.log('done');
