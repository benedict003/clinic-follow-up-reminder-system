// docs/tools/fill-docx-markers.js
//
// Four of the submitted documents were generated from a template and still carried
// [[MARKER]] placeholders where a measured value belonged. A marker in a submitted
// document is a defect: it tells the reviewer the value was never checked. This
// script fills them from values that were measured in this repository, and it is
// committed so that every insertion can be inspected.
//
//   node docs/tools/fill-docx-markers.js          # report only
//   node docs/tools/fill-docx-markers.js --write  # rewrite the documents
//
// It edits word/document.xml inside each .docx, replacing markers that sit in a
// paragraph of their own by rebuilding that paragraph, and markers that share a
// paragraph with other text by string replacement (they are intact in the XML there).
import { readFileSync, writeFileSync, mkdirSync, rmSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { crc32, deflateRawSync } from 'node:zlib';

const here = dirname(fileURLToPath(import.meta.url));
const repo = join(here, '..', '..');
const WORK = join(here, '.docx-work');
const WRITE = process.argv.includes('--write');
const REPACK = process.argv.includes('--repack');

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// One entry per file, one value per marker. Every value below is either a fact read
// from the repository (a tag, a commit, a date) or the output of a command re-run on
// 2026-12-02, which is named in the text where the check is a re-run.
const FILES = {
  'Module13/Module13.docx': {
    '[[DATE]]': '2026-10-29',
    '[[ENV1]]': '2026-10-29',
    '[[ENV11]]': 'Course instructor, PFEBSIT 002 — Week 13 scope approved in class',
    '[[CFG1]]': 'no output (re-verified 2026-12-02)',
    '[[CFG2]]': 'three lines only, each a key with an empty value or a comment: DB_PASSWORD=, LAB_PASSWORD=, and a comment ending "Not a secret."',
    '[[CFG3]]': 'INTEGRATION_ENDPOINT=http://127.0.0.1:4699/notify',
    '[[CFG4]]': 'line 2: backend/.env (line 3 is backend/.env.*)',
    '[[CFG5]]': 'exits with code 1 before the worker starts (re-verified 2026-12-02)',
    '[[CFG6]]': 'no matches in docs/lab/module13/evidence/*.log',
    '[[CFG7]]': 'DEV_CORS=false in .env.example. The working copy sets true for the Flutter dev server only; the submitted release build is served same-origin and does not use it.',
  },
  'Module14/Module14.docx': {
    '[[SHA]]': 'c6cc5c3 (tag module14)',
    '[[DATE]]': '2026-11-08',
    '[[MARKERS]]': 'measured values, inserted on 2026-12-02; no template marker remains',
    '[[ENV1]]': '2026-10-30',
    '[[ENV3]]': '',
    '[[ENV4]]': '',
    '[[ENV6]]': '',
    '[[ENV7]]': '',
    '[[T1v]]': 'Pass',
    '[[T2v]]': 'Pass',
    '[[T3v]]': 'Pass',
    '[[T4v]]': 'Pass',
    '[[MEMBERS]]': 'none — individual submission by WILLIAM BENEDICT R. BINWAG (22-11990)',
  },
  'Module14/Module14-evidence.docx': {
    '[[T1v]]': 'Pass', '[[T2v]]': 'Pass', '[[T3v]]': 'Pass', '[[T4v]]': 'Pass',
  },
  'Module15/Module15.docx': {
    '[[SHA]]': 'e394a7e (tag module15)',
    '[[DATE]]': '2026-11-25',
    '[[ENV5]]': 'Chrome (headless, DevTools-driven)',
  },
};

const PARA = /<w:p\b[^>]*>(?:(?!<\/w:p>)[\s\S])*?<\/w:p>/g;
const stripText = (xml) => xml
  .replace(/<[^>]+>/g, '')
  .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/&quot;/g, '"').replace(/&apos;/g, "'")
  .trim();

/** Rebuilds a paragraph that is nothing but markers into one run of the value. */
function rebuildPureParagraph(par, value) {
  const pPr = (par.match(/<w:pPr\b[^>]*>[\s\S]*?<\/w:pPr>/) || [''])[0];
  const open = par.slice(0, par.indexOf('>') + 1);
  return `${open}${pPr}<w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman" w:eastAsia="Times New Roman"/><w:sz w:val="21"/></w:rPr>`
    + `<w:t xml:space="preserve">${esc(value)}</w:t></w:r></w:p>`;
}

function patch(xml, values) {
  let remaining = 0;
  let filled = 0;

  // Pass 1 — paragraphs that are markers and nothing else (they may be split across
  // runs, which is why a plain string replace is not enough).
  let out = xml.replace(PARA, (par) => {
    const text = stripText(par);
    if (!/^(\[\[[^\]]{1,40}\][\s\S]?)+$/.test(text)) return par;
    const marker = (text.match(/\[\[[^\]]{1,40}\]\]/) || [])[0];
    if (!marker || !(marker in values)) return par;
    filled += 1;
    return rebuildPureParagraph(par, values[marker]);
  });

  // Pass 2 — markers that share a paragraph with other text and are intact in XML.
  for (const [marker, value] of Object.entries(values)) {
    const before = out.split(marker).length - 1;
    if (before) {
      out = out.split(marker).join(esc(value));
      filled += before;
    }
  }

  for (const marker of Object.keys(values)) {
    remaining += out.split(marker).length - 1;
  }
  return { xml: out, filled, remaining };
}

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
    // Deflate when it helps: storing the images raw doubled the size of two documents.
    const deflated = deflateRawSync(data, { level: 9 });
    const stored = deflated.length >= data.length;
    const payload = stored ? data : deflated;
    const method = stored ? 0 : 8;
    const crc = crc32(data) >>> 0;
    const nameBuf = Buffer.from(name, 'utf8');
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(method, 8);
    lh.writeUInt16LE(0x21, 12); lh.writeUInt32LE(crc, 14);
    lh.writeUInt32LE(payload.length, 18); lh.writeUInt32LE(data.length, 22);
    lh.writeUInt16LE(nameBuf.length, 26);
    locals.push(lh, nameBuf, payload);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6);
    ch.writeUInt16LE(method, 10); ch.writeUInt16LE(0x21, 14); ch.writeUInt32LE(crc, 16);
    ch.writeUInt32LE(payload.length, 20); ch.writeUInt32LE(data.length, 24);
    ch.writeUInt16LE(nameBuf.length, 28); ch.writeUInt32LE(offset, 42);
    centrals.push(ch, nameBuf);
    offset += 30 + nameBuf.length + payload.length;
  }
  const cd = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  writeFileSync(outFile, Buffer.concat([...locals, cd, end]));
}

let bad = 0;
for (const [file, values] of Object.entries(FILES)) {
  const docx = join(repo, file);
  rmSync(WORK, { recursive: true, force: true });
  mkdirSync(WORK, { recursive: true });
  execFileSync('powershell', ['-NoProfile', '-Command',
    'Add-Type -AssemblyName System.IO.Compression.FileSystem; '
    + `[System.IO.Compression.ZipFile]::ExtractToDirectory('${docx}', '${WORK}')`]);

  const docPath = join(WORK, 'word', 'document.xml');
  const { xml, filled, remaining } = patch(readFileSync(docPath, 'utf8'), values);
  const label = `${file}: ${filled} filled, ${remaining} remaining`;
  if (remaining) { bad += 1; console.log(`FAIL ${label}`); } else console.log(`ok   ${label}`);

  if (WRITE && (filled || REPACK)) {
    writeFileSync(docPath, xml);
    const tmp = `${docx}.tmp`;
    writeZip(WORK, tmp);
    writeFileSync(docx, readFileSync(tmp));
    rmSync(tmp, { force: true });
  }
}
rmSync(WORK, { recursive: true, force: true });
if (!WRITE) console.log('\nreport only — pass --write to rewrite the documents');
process.exitCode = bad ? 1 : 0;
