// backend/clinicops.js
//
// The clinic operations layer: book, remind, hear back, route the exceptions.
//
// Four stages, and the code is organised in that order:
//
//   1. capture      createAppointment() validates the booking and, if it is a
//                   follow-up, links the register row.
//   2. schedule     planFor() decides which windows apply; enqueueFor() applies
//                   eligibility (active, not opted out, address on file) and
//                   dedup (one row per appointment/template/window) and renders
//                   the approved copy.
//   3. respond      parseReply() classifies what the patient sent; applyReply()
//                   writes back — confirm cancels redundant nudges, cancel frees
//                   the slot and offers it to the waitlist.
//   4. escalate     the dispatcher's receipts and a threshold check create tasks
//                   for front desk, and clinical replies become a handoff task
//                   with the patient's own words attached. Nothing here triages.
import { createHash } from 'node:crypto';
import { pool, withTx } from './db.js';
import { send as channelSend, addressFor, RECEIPT_DELAY_MS } from './channels/index.js';

const CLINIC = () => process.env.CLINIC_NAME || 'Salette University Clinic';

const pad = (n) => String(n).padStart(2, '0');
const stamp = (d = new Date()) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
const dateTime = (d) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:00`;

export const httpError = (status, message, apiCode) => {
  const e = new Error(message);
  e.status = status;
  if (apiCode) e.apiCode = apiCode;
  return e;
};

// ── 2a. windows ────────────────────────────────────────────────────────────
// Relative to the event, in minutes. Pre-visit reminders count backwards; a
// post-visit instruction is the same day and a check-in is a few days later.
export const WINDOWS = Object.freeze({
  visit: [
    { key: 'd-7', offsetMin: -7 * 1440, template: 'visit_reminder_7d' },
    { key: 'd-3', offsetMin: -3 * 1440, template: 'visit_reminder_3d' },
    { key: 'h-24', offsetMin: -24 * 60, template: 'visit_reminder_24h' },
  ],
  recall: [
    { key: 'd-7', offsetMin: -7 * 1440, template: 'visit_reminder_7d' },
    { key: 'd-3', offsetMin: -3 * 1440, template: 'visit_reminder_3d' },
    { key: 'h-24', offsetMin: -24 * 60, template: 'visit_reminder_24h' },
  ],
  post_visit: [
    { key: 'd0', offsetMin: 0, template: 'post_visit_care' },
    { key: 'd+3', offsetMin: 3 * 1440, template: 'check_in_3d' },
  ],
});

export function planFor(appointment) {
  const windows = WINDOWS[appointment.kind] ?? WINDOWS.visit;
  return windows.map((w) => ({
    ...w,
    dueAt: new Date(new Date(appointment.starts_at).getTime() + w.offsetMin * 60_000),
  }));
}

// ── 2b. templates ──────────────────────────────────────────────────────────
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function render(body, vars) {
  return String(body).replace(/\{\{(\w+)\}\}/g, (m, key) =>
    (vars[key] === undefined || vars[key] === null ? m : String(vars[key])));
}

export function templateVars(patient, appointment) {
  const when = new Date(appointment.starts_at);
  return {
    // The register stores a display name, not a given name. Guessing which word is
    // the given name produced 'Hello One' for 'Fictional Ops Patient One', so the
    // greeting uses the whole name and says so rather than inventing one.
    name: patient?.name || 'there',
    first_name: String(patient?.name || 'there').split(' ')[0],
    full_name: patient?.name ?? '',
    clinic: CLINIC(),
    provider: appointment.provider,
    when: `${DAYS[when.getDay()]} ${when.getDate()} ${MONTHS[when.getMonth()]} ${when.getFullYear()}`,
    time: `${pad(when.getHours())}:${pad(when.getMinutes())}`,
    location: appointment.location ?? CLINIC(),
  };
}

export const dedupKeyOf = (appointmentId, template, windowKey) =>
  createHash('sha256').update(`clinicops|${appointmentId}|${template}|${windowKey}`).digest('hex');

// ── 1. capture ─────────────────────────────────────────────────────────────
export async function createAppointment(input, actor) {
  const patientId = String(input?.patientId ?? '').trim();
  const startsAt = String(input?.startsAt ?? '').trim();
  const provider = String(input?.provider ?? '').trim();
  const kind = String(input?.kind ?? 'visit');
  const channel = String(input?.channel ?? 'sms');

  if (!patientId) throw httpError(400, 'A patient id is required.', 'VALIDATION');
  if (!/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}/.test(startsAt)) {
    throw httpError(400, 'startsAt must be YYYY-MM-DD HH:MM.', 'VALIDATION');
  }
  if (!provider) throw httpError(400, 'A provider is required.', 'VALIDATION');
  if (!Object.hasOwn(WINDOWS, kind)) {
    throw httpError(400, `kind must be one of: ${Object.keys(WINDOWS).join(', ')}.`, 'VALIDATION');
  }
  if (!['sms', 'whatsapp', 'email', 'voice'].includes(channel)) {
    throw httpError(400, 'channel must be sms, whatsapp, email or voice.', 'VALIDATION');
  }

  const [p] = await pool.execute('SELECT id, name FROM patients WHERE id = ?', [patientId]);
  if (!p[0]) throw httpError(404, 'Patient not found.', 'NOT_FOUND');

  const when = new Date(startsAt.replace(' ', 'T'));
  if (Number.isNaN(when.getTime())) throw httpError(400, 'startsAt is not a real date.', 'VALIDATION');

  const now = stamp();
  const [res] = await pool.execute(
    `INSERT INTO appointments
       (patient_id, follow_up_id, kind, starts_at, provider, location, channel,
        status, created_by, created_at, updated_at)
     VALUES (?,?,?,?,?,?,?,'booked',?,?,?)`,
    [patientId, input?.followUpId ?? null, kind, dateTime(when), provider,
      input?.location ?? null, channel, actor?.id ?? null, now, now]
  );
  const id = res.insertId;
  const queued = await enqueueFor(id, actor);
  return { appointment: await findAppointment(id), queued };
}

export async function findAppointment(id) {
  const [rows] = await pool.execute(
    `SELECT a.*, p.name AS patient_name, p.preferred_channel, p.opt_out
       FROM appointments a JOIN patients p ON p.id = a.patient_id WHERE a.id = ?`, [id]);
  if (!rows[0]) throw httpError(404, 'Appointment not found.', 'NOT_FOUND');
  return rowToAppointment(rows[0]);
}

export function rowToAppointment(r) {
  return {
    id: r.id, patientId: r.patient_id, patientName: r.patient_name,
    followUpId: r.follow_up_id, kind: r.kind, startsAt: r.starts_at,
    durationMin: Number(r.duration_min), provider: r.provider, location: r.location,
    channel: r.channel, status: r.status, cancelledAt: r.cancelled_at,
    cancelReason: r.cancel_reason, version: Number(r.version),
    optOut: Boolean(r.opt_out),
  };
}

export async function listAppointments({ from = null, to = null, status = null, patientId = null } = {}) {
  const where = [];
  const args = [];
  if (from) { where.push('a.starts_at >= ?'); args.push(from); }
  if (to) { where.push('a.starts_at < ?'); args.push(to); }
  if (status) { where.push('a.status = ?'); args.push(status); }
  if (patientId) { where.push('a.patient_id = ?'); args.push(patientId); }
  const [rows] = await pool.execute(
    `SELECT a.*, p.name AS patient_name, p.preferred_channel, p.opt_out
       FROM appointments a JOIN patients p ON p.id = a.patient_id
      ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
      ORDER BY a.starts_at ASC LIMIT 200`, args);
  return rows.map(rowToAppointment);
}

// ── 2c. enqueue with eligibility and dedup ─────────────────────────────────
export async function enqueueFor(appointmentId, actor = null) {
  const [rows] = await pool.execute(
    `SELECT a.*, p.name AS patient_name, p.contact_number, p.email, p.preferred_channel,
            p.opt_out
       FROM appointments a JOIN patients p ON p.id = a.patient_id WHERE a.id = ?`,
    [appointmentId]);
  const appt = rows[0];
  if (!appt) throw httpError(404, 'Appointment not found.', 'NOT_FOUND');

  // Eligibility, decided once, here — not scattered through the dispatcher.
  if (!['booked', 'confirmed'].includes(appt.status)) return { created: 0, skipped: 'inactive' };
  if (Number(appt.opt_out) === 1) return { created: 0, skipped: 'opted_out' };

  const channel = appt.channel || appt.preferred_channel || 'sms';
  const address = addressFor(appt, channel);
  if (!address) return { created: 0, skipped: 'no_address' };

  const templates = new Map();
  const [allTpl] = await pool.execute('SELECT * FROM message_templates WHERE approved = 1');
  for (const t of allTpl) templates.set(t.template_key, t);

  const plan = planFor(appt);
  const vars = templateVars({ name: appt.patient_name }, appt);
  let created = 0;
  const now = stamp();

  for (const w of plan) {
    const tpl = templates.get(w.template);
    if (!tpl) continue;
    const dedup = dedupKeyOf(appt.id, tpl.template_key, w.key);
    const body = render(tpl.body, vars);
    try {
      await pool.execute(
        `INSERT INTO outbound_messages
           (appointment_id, patient_id, channel, template_key, window_key, dedup_key,
            rendered_body, status, due_at, created_at, updated_at)
         VALUES (?,?,?,?,?,?,?,'queued',?,?,?)`,
        [appt.id, appt.patient_id, channel, tpl.template_key, w.key, dedup, body,
          dateTime(w.dueAt), now, now]);
      created += 1;
    } catch (e) {
      if (e?.code !== 'ER_DUP_ENTRY') throw e;   // the same window, already planned
    }
  }
  return { created, skipped: null, channel };
}

// ── 2d. dispatch ───────────────────────────────────────────────────────────
/**
 * Sends everything due, then advances receipts. One pass is bounded, so a
 * thousand messages coming due cannot occupy the worker for a minute.
 */
export async function dispatchDue({ limit = 25 } = {}) {
  const now = stamp();
  const [due] = await pool.execute(
    `SELECT m.*, p.contact_number, p.email
       FROM outbound_messages m JOIN patients p ON p.id = m.patient_id
      WHERE m.status = 'queued' AND m.due_at <= ?
      ORDER BY m.due_at ASC LIMIT ${Number(limit)}`, [now]);

  const sent = [];
  for (const m of due) {
    const address = addressFor(m, m.channel);
    if (!address) {
      await pool.execute(
        `UPDATE outbound_messages SET status='failed', error_code='NO_ADDRESS', updated_at=? WHERE id=?`,
        [stamp(), m.id]);
      await taskFor({ kind: 'delivery_failure', appointmentId: m.appointment_id, patientId: m.patient_id,
        title: `No ${m.channel} address for ${m.patient_id}`,
        detail: 'The reminder was queued, then found no address on file. Update the patient record and resend.' });
      continue;
    }
    let accepted;
    try {
      accepted = channelSend({ channel: m.channel, to: address, body: m.rendered_body });
    } catch (e) {
      await pool.execute(
        `UPDATE outbound_messages SET status='failed', error_code=?, updated_at=? WHERE id=?`,
        [String(e?.code || 'SEND_FAILED').slice(0, 40), stamp(), m.id]);
      await taskFor({ kind: 'delivery_failure', appointmentId: m.appointment_id, patientId: m.patient_id,
        title: `Could not send to ${m.patient_id}`,
        detail: `The provider refused the message: ${e?.message || e}.` });
      continue;
    }
    const receiptAt = new Date(Date.now() + RECEIPT_DELAY_MS);
    await pool.execute(
      `UPDATE outbound_messages
          SET status='sent', provider_message_id=?, receipt_due_at=?, sent_at=?, updated_at=?
        WHERE id=?`,
      [accepted.providerMessageId, stamp(receiptAt), stamp(), stamp(), m.id]);
    sent.push({ id: m.id, providerMessageId: accepted.providerMessageId });
  }
  const receipts = await advanceReceipts();
  return { sent: sent.length, receipts };
}

/** Turns provider receipts into delivered or bounced, and routes a bounce. */
export async function advanceReceipts({ limit = 50 } = {}) {
  const now = stamp();
  const [waiting] = await pool.execute(
    `SELECT * FROM outbound_messages
      WHERE status='sent' AND receipt_due_at IS NOT NULL AND receipt_due_at <= ?
      ORDER BY receipt_due_at ASC LIMIT ${Number(limit)}`, [now]);

  let delivered = 0, bounced = 0;
  for (const m of waiting) {
    const outcome = await import('./channels/index.js').then(c => c.simulatedOutcome(m.provider_message_id));
    if (outcome === 'delivered') {
      await pool.execute(
        `UPDATE outbound_messages SET status='delivered', delivered_at=?, updated_at=? WHERE id=?`,
        [stamp(), stamp(), m.id]);
      delivered += 1;
      continue;
    }
    await pool.execute(
      `UPDATE outbound_messages SET status='bounced', error_code='BOUNCED', updated_at=? WHERE id=?`,
      [stamp(), m.id]);
    bounced += 1;
    await taskFor({ kind: 'delivery_failure', appointmentId: m.appointment_id, patientId: m.patient_id,
      title: `Message bounced for ${m.patient_id}`,
      detail: `The provider accepted message ${m.provider_message_id} and then reported a bounce. ` +
        'The patient may be unreachable on this channel; try another one or call them.' });
  }
  return { delivered, bounced, checked: waiting.length };
}

// ── 3. inbound replies ─────────────────────────────────────────────────────
const REPLY_RULES = [
  { action: 'confirm', re: /^\s*(c|y|yes|confirm|confirmed|ok|okay|sige|oo)\b/i },
  { action: 'cancel', re: /^\s*(x|n|no|cancel|cancelled|hindi)\b/i },
  { action: 'reschedule', re: /^\s*(r|reschedule|move|change|ibang araw|palit)\b/i },
  { action: 'symptom', re: /\b(pain|fever|dizzy|bleeding|rash|vomit|swelling|masakit|lagnat|nahihilo)\b/i },
  { action: 'question', re: /\b(what|when|where|how|question|ask|tanong|pwede|bakit)\b/i },
];

export function parseReply(body) {
  const text = String(body ?? '').trim();
  for (const rule of REPLY_RULES) if (rule.re.test(text)) return rule.action;
  return 'unknown';
}

/**
 * The webhook a real provider would call. It is deliberately unauthenticated in
 * the lab and reachable only on loopback; a deployment puts provider signature
 * verification in front of it (see DEFENSE.md, residual risk).
 */
export async function receiveInbound({ channel, from, body, appointmentId = null }) {
  const text = String(body ?? '').slice(0, 1000);
  if (!text) throw httpError(400, 'A reply body is required.', 'VALIDATION');

  let patientId = null;
  if (from) {
    const [p] = await pool.execute(
      'SELECT id FROM patients WHERE contact_number = ? OR email = ? LIMIT 1', [from, from]);
    patientId = p[0]?.id ?? null;
  }
  if (!patientId && appointmentId) {
    const [a] = await pool.execute('SELECT patient_id FROM appointments WHERE id = ?', [appointmentId]);
    patientId = a[0]?.patient_id ?? null;
  }

  // The most recent open appointment for this patient, so a bare "C" resolves.
  let appt = null;
  if (appointmentId) {
    const [a] = await pool.execute('SELECT * FROM appointments WHERE id = ?', [appointmentId]);
    appt = a[0] ?? null;
  } else if (patientId) {
    const [a] = await pool.execute(
      `SELECT * FROM appointments WHERE patient_id = ? AND status IN ('booked','confirmed')
        AND starts_at >= NOW() ORDER BY starts_at ASC LIMIT 1`, [patientId]);
    appt = a[0] ?? null;
  }

  const action = parseReply(text);
  const now = stamp();
  const [res] = await pool.execute(
    `INSERT INTO inbound_messages (patient_id, appointment_id, channel, from_address, body, action, created_at)
     VALUES (?,?,?,?,?,?,?)`,
    [patientId, appt?.id ?? null, channel, from ?? null, text, action, now]);
  const inboundId = res.insertId;

  const applied = await applyReply({ inboundId, action, patientId, appt, text, channel });
  return { inboundId, action, appointmentId: appt?.id ?? null, ...applied };
}

async function applyReply({ inboundId, action, patientId, appt, text, channel }) {
  if (!patientId) {
    await taskFor({ kind: 'other', role: 'front_desk', patientId: null,
      title: `Reply from an unknown number (${channel})`, detail: text });
    return { applied: 'unknown_sender' };
  }

  if (action === 'confirm' && appt) {
    await pool.execute(
      `UPDATE appointments SET status='confirmed', version=version+1, updated_at=? WHERE id=?`,
      [stamp(), appt.id]);
    // A confirmed visit needs no further nudging: cancel what has not gone out.
    const [c] = await pool.execute(
      `UPDATE outbound_messages
          SET status='cancelled', error_code='CONFIRMED', updated_at=?
        WHERE appointment_id=? AND status='queued'`, [stamp(), appt.id]);
    await pool.execute('UPDATE inbound_messages SET handled_at=? WHERE id=?', [stamp(), inboundId]);
    return { applied: 'confirmed', cancelledMessages: c.affectedRows };
  }

  if (action === 'cancel' && appt) {
    await pool.execute(
      `UPDATE appointments SET status='cancelled', cancelled_at=?, cancel_reason='patient replied',
        version=version+1, updated_at=? WHERE id=?`, [stamp(), stamp(), appt.id]);
    await pool.execute(
      `UPDATE outbound_messages SET status='cancelled', error_code='APPOINTMENT_CANCELLED', updated_at=?
        WHERE appointment_id=? AND status IN ('queued','sent')`, [stamp(), appt.id]);
    const offer = await offerSlot(appt);
    await pool.execute('UPDATE inbound_messages SET handled_at=? WHERE id=?', [stamp(), inboundId]);
    return { applied: 'cancelled', slotOffer: offer };
  }

  if (action === 'reschedule' && appt) {
    await taskFor({ kind: 'other', role: 'front_desk', appointmentId: appt.id, patientId,
      inboundId, title: `Reschedule requested by ${patientId}`,
      detail: `The patient asked to move ${appt.provider} on ${appt.starts_at}. Their words: ${text}` });
    return { applied: 'reschedule_task' };
  }

  if (action === 'symptom' || action === 'question') {
    // Clinical handoff. No interpretation, no advice, no automated triage: the
    // patient's own words go to a person with the context they need.
    await taskFor({ kind: 'clinical_handoff', role: 'nurse', appointmentId: appt?.id ?? null,
      patientId, inboundId,
      title: `${action === 'symptom' ? 'Symptom' : 'Question'} reported by ${patientId}`,
      detail: `Reply on ${channel}: "${text}". Appointment: ${appt ? `${appt.provider}, ${appt.starts_at}` : 'none open'}. ` +
        'A person must respond; the automated reminder does not give clinical advice.' });
    return { applied: 'clinical_handoff' };
  }

  await taskFor({ kind: 'other', role: 'front_desk', appointmentId: appt?.id ?? null, patientId,
    inboundId, title: `Unrecognised reply from ${patientId}`, detail: text });
  return { applied: 'unknown_reply' };
}

// ── slot release and waitlist ──────────────────────────────────────────────
export async function offerSlot(appt) {
  const [waiting] = await pool.execute(
    `SELECT w.*, p.name AS patient_name, p.contact_number, p.email
       FROM waitlist w JOIN patients p ON p.id = w.patient_id
      WHERE w.provider = ? AND w.notified_at IS NULL AND w.booked_appointment_id IS NULL
      ORDER BY w.created_at ASC LIMIT 1`, [appt.provider]);
  const next = waiting[0];
  if (!next) {
    await taskFor({ kind: 'waitlist', role: 'front_desk', appointmentId: appt.id,
      patientId: appt.patient_id, title: `Slot released with nobody waiting`,
      detail: `${appt.provider} at ${appt.starts_at} is now free. No waitlist entry matched.` });
    return { offered: null };
  }
  await pool.execute('UPDATE waitlist SET notified_at=? WHERE id=?', [stamp(), next.id]);
  await taskFor({ kind: 'waitlist', role: 'front_desk', appointmentId: appt.id,
    patientId: next.patient_id, title: `Offer the released slot to ${next.patient_name}`,
    detail: `${appt.provider} at ${appt.starts_at} was released. ${next.patient_name} (${next.patient_id}) ` +
      'is next on the waitlist; call them before offering it to anyone else.' });
  return { offered: next.patient_id, appointmentId: appt.id, startsAt: appt.starts_at };
}

export async function addToWaitlist({ patientId, provider, preferredFrom = null, preferredTo = null }) {
  if (!patientId || !provider) throw httpError(400, 'patientId and provider are required.', 'VALIDATION');
  const [p] = await pool.execute('SELECT id FROM patients WHERE id = ?', [patientId]);
  if (!p[0]) throw httpError(404, 'Patient not found.', 'NOT_FOUND');
  const [res] = await pool.execute(
    `INSERT INTO waitlist (patient_id, provider, preferred_from, preferred_to, created_at)
     VALUES (?,?,?,?,?)`,
    [patientId, provider, preferredFrom ? dateTime(new Date(preferredFrom.replace(' ', 'T'))) : null,
      preferredTo ? dateTime(new Date(preferredTo.replace(' ', 'T'))) : null, stamp()]);
  return { id: res.insertId, patientId, provider };
}

// ── 4. escalation and tasks ────────────────────────────────────────────────
export async function taskFor({ kind, role = 'front_desk', appointmentId = null, patientId = null,
  inboundId = null, title, detail = null }) {
  const [dup] = await pool.execute(
    `SELECT id FROM staff_tasks WHERE status='open' AND kind=? AND title=? LIMIT 1`, [kind, title]);
  if (dup[0]) return dup[0].id;
  const [res] = await pool.execute(
    `INSERT INTO staff_tasks (kind, role, appointment_id, patient_id, inbound_id, title, detail, status, created_at)
     VALUES (?,?,?,?,?,?,?,'open',?)`,
    [kind, role, appointmentId, patientId, inboundId, title, detail, stamp()]);
  return res.insertId;
}

/** An appointment still unconfirmed inside the threshold becomes a front-desk task. */
export async function escalateUnconfirmed({ thresholdHours = 24 } = {}) {
  const [rows] = await pool.execute(
    `SELECT a.*, p.name AS patient_name FROM appointments a JOIN patients p ON p.id = a.patient_id
      WHERE a.status='booked' AND a.starts_at > NOW()
        AND a.starts_at <= DATE_ADD(NOW(), INTERVAL ? HOUR)
      ORDER BY a.starts_at ASC LIMIT 25`, [Number(thresholdHours)]);
  let created = 0;
  for (const a of rows) {
    const id = await taskFor({ kind: 'unconfirmed', role: 'front_desk', appointmentId: a.id,
      patientId: a.patient_id,
      title: `Unconfirmed: ${a.patient_name} with ${a.provider}`,
      detail: `Still booked and unconfirmed ${thresholdHours} hours before ${a.starts_at}. Call the patient, or release the slot.` });
    if (id) created += 1;
  }
  return { considered: rows.length, tasks: created };
}

export async function listTasks({ status = 'open', role = null }) {
  const args = [status];
  let sql = `SELECT t.*, p.name AS patient_name, a.starts_at, a.provider
               FROM staff_tasks t
               LEFT JOIN patients p ON p.id = t.patient_id
               LEFT JOIN appointments a ON a.id = t.appointment_id
              WHERE t.status = ?`;
  if (role) { sql += ' AND t.role = ?'; args.push(role); }
  sql += ' ORDER BY t.created_at DESC LIMIT 100';
  const [rows] = await pool.execute(sql, args);
  return rows.map((r) => ({
    id: r.id, kind: r.kind, role: r.role, title: r.title, detail: r.detail,
    status: r.status, patientId: r.patient_id, patientName: r.patient_name,
    appointmentId: r.appointment_id, startsAt: r.starts_at, provider: r.provider,
    createdAt: r.created_at,
  }));
}

export async function resolveTask(id, actor, note = null) {
  const [rows] = await pool.execute('SELECT * FROM staff_tasks WHERE id = ?', [id]);
  if (!rows[0]) throw httpError(404, 'Task not found.', 'NOT_FOUND');
  if (rows[0].status === 'done') throw httpError(409, 'That task is already closed.', 'CONFLICT');
  await pool.execute(
    `UPDATE staff_tasks SET status='done', resolved_at=?, resolved_by=?,
       detail = CONCAT(COALESCE(detail,''), ?) WHERE id=?`,
    [stamp(), actor?.id ?? null, note ? `\nResolved: ${note}` : '', id]);
  return { id, status: 'done' };
}

// ── the counters the console opens on ──────────────────────────────────────
export async function clinicOverview() {
  const [a] = await pool.execute(
    `SELECT
       SUM(starts_at >= CURDATE() AND starts_at < CURDATE() + INTERVAL 1 DAY) AS today,
       SUM(status='booked' AND starts_at >= NOW()) AS unconfirmed,
       SUM(status='confirmed' AND starts_at >= NOW()) AS confirmed,
       SUM(status='cancelled' AND cancelled_at >= CURDATE()) AS cancelled_today
     FROM appointments`);
  const [m] = await pool.execute(
    `SELECT
       SUM(status='queued') AS queued,
       SUM(status='sent') AS sent,
       SUM(status='delivered' AND delivered_at >= CURDATE()) AS delivered_today,
       SUM(status='bounced') AS bounced
     FROM outbound_messages`);
  const [t] = await pool.execute(
    `SELECT SUM(status='open') AS open,
            SUM(status='open' AND kind='clinical_handoff') AS clinical
       FROM staff_tasks`);
  const [r] = await pool.execute(
    `SELECT COUNT(*) AS unhandled FROM inbound_messages WHERE handled_at IS NULL`);
  return {
    today: Number(a[0].today ?? 0),
    unconfirmed: Number(a[0].unconfirmed ?? 0),
    confirmed: Number(a[0].confirmed ?? 0),
    cancelledToday: Number(a[0].cancelled_today ?? 0),
    queued: Number(m[0].queued ?? 0),
    sent: Number(m[0].sent ?? 0),
    deliveredToday: Number(m[0].delivered_today ?? 0),
    bounced: Number(m[0].bounced ?? 0),
    openTasks: Number(t[0].open ?? 0),
    clinicalTasks: Number(t[0].clinical ?? 0),
    unhandledReplies: Number(r[0].unhandled ?? 0),
  };
}

export async function listMessages({ status = null, limit = 100 } = {}) {
  const args = [];
  let sql = `SELECT m.*, p.name AS patient_name FROM outbound_messages m
               JOIN patients p ON p.id = m.patient_id`;
  if (status) { sql += ' WHERE m.status = ?'; args.push(status); }
  sql += ' ORDER BY m.due_at DESC LIMIT ' + Number(limit);
  const [rows] = await pool.execute(sql, args);
  return rows.map((r) => ({
    id: r.id, appointmentId: r.appointment_id, patientId: r.patient_id, patientName: r.patient_name,
    channel: r.channel, templateKey: r.template_key, windowKey: r.window_key,
    body: r.rendered_body, status: r.status, dueAt: r.due_at, sentAt: r.sent_at,
    deliveredAt: r.delivered_at, providerMessageId: r.provider_message_id, errorCode: r.error_code,
  }));
}

export async function listInbound({ limit = 100 } = {}) {
  const [rows] = await pool.execute(
    `SELECT i.*, p.name AS patient_name FROM inbound_messages i
       LEFT JOIN patients p ON p.id = i.patient_id
      ORDER BY i.created_at DESC LIMIT ${Number(limit)}`);
  return rows.map((r) => ({
    id: r.id, patientId: r.patient_id, patientName: r.patient_name, channel: r.channel,
    body: r.body, action: r.action, appointmentId: r.appointment_id,
    handled: Boolean(r.handled_at), createdAt: r.created_at,
  }));
}

export async function cancelAppointment(id, reason, actor) {
  const appt = await findAppointment(id);
  if (['cancelled', 'completed'].includes(appt.status)) {
    throw httpError(409, `That appointment is already ${appt.status}.`, 'CONFLICT');
  }
  await pool.execute(
    `UPDATE appointments SET status='cancelled', cancelled_at=?, cancel_reason=?, version=version+1,
       updated_at=? WHERE id=?`, [stamp(), String(reason ?? '').slice(0, 200) || 'staff', stamp(), id]);
  await pool.execute(
    `UPDATE outbound_messages SET status='cancelled', error_code='APPOINTMENT_CANCELLED', updated_at=?
      WHERE appointment_id=? AND status IN ('queued','sent')`, [stamp(), id]);
  const offer = await offerSlot({ ...appt, starts_at: appt.startsAt });
  return { appointment: await findAppointment(id), slotOffer: offer };
}

/** Runs after every dispatch pass, from the worker. */
export async function tickClinic() {
  const dispatched = await dispatchDue();
  const escalated = await escalateUnconfirmed();
  return { ...dispatched, ...escalated };
}

// ── portal: what a patient may do for themselves ───────────────────────────
/**
 * Confirm from the portal. Same write-back as the SMS path: the appointment is
 * confirmed and the nudges that have not gone out are cancelled, because a
 * confirmed visit needs no further reminding.
 */
export async function confirmAppointment(id) {
  const [rows] = await pool.execute('SELECT * FROM appointments WHERE id = ?', [id]);
  const appt = rows[0];
  if (!appt) throw httpError(404, 'Appointment not found.', 'NOT_FOUND');
  if (!['booked', 'confirmed'].includes(appt.status)) {
    throw httpError(409, `That appointment is already ${appt.status}.`, 'CONFLICT');
  }
  await pool.execute(
    `UPDATE appointments SET status='confirmed', version=version+1, updated_at=? WHERE id=?`,
    [stamp(), id]);
  const [c] = await pool.execute(
    `UPDATE outbound_messages SET status='cancelled', error_code='CONFIRMED', updated_at=?
      WHERE appointment_id=? AND status='queued'`, [stamp(), id]);
  return { appointmentId: id, status: 'confirmed', cancelledMessages: c.affectedRows };
}

/**
 * A message typed in the portal. It is stored in the same inbox as an SMS reply,
 * so the clinic has one queue, and it always raises a task: a patient who wrote
 * something is waiting for a person, not for an automation.
 */
export async function portalMessage({ patientId, body }) {
  const text = String(body ?? '').trim().slice(0, 1000);
  if (!text) throw httpError(400, 'Write a message first.', 'VALIDATION');

  const [pts] = await pool.execute('SELECT id, name FROM patients WHERE id = ?', [patientId]);
  const patient = pts[0];
  if (!patient) throw httpError(404, 'Patient not found.', 'NOT_FOUND');

  const [apptRows] = await pool.execute(
    `SELECT * FROM appointments WHERE patient_id = ? AND status IN ('booked','confirmed')
      AND starts_at >= NOW() ORDER BY starts_at ASC LIMIT 1`, [patientId]);
  const appt = apptRows[0] ?? null;

  const action = parseReply(text);
  const now = stamp();
  const [res] = await pool.execute(
    `INSERT INTO inbound_messages (patient_id, appointment_id, channel, from_address, body, action, created_at)
     VALUES (?,?,'portal',?,?,?,?)`,
    [patientId, appt?.id ?? null, `portal:${patientId}`, text, action, now]);
  const inboundId = res.insertId;

  const clinical = action === 'symptom' || action === 'question';
  await taskFor({
    kind: clinical ? 'clinical_handoff' : 'other',
    role: clinical ? 'nurse' : 'front_desk',
    appointmentId: appt?.id ?? null,
    patientId,
    inboundId,
    title: `${clinical ? (action === 'symptom' ? 'Symptom' : 'Question') : 'Message'} from ${patient.name} (portal)`,
    detail: `"${text}". ${appt ? `Next appointment: ${appt.provider}, ${appt.starts_at}. ` : ''}`
      + 'Sent from the patient portal, so it needs a reply from a person.',
  });

  return {
    id: inboundId, patientId, body: text, action,
    appointmentId: appt?.id ?? null, createdAt: now, handled: false,
  };
}

/** Everything the portal shows in one call: who they are, what is next, what was said. */
export async function patientPortal(patientId) {
  const [[patient]] = await pool.execute(
    'SELECT id, name, category, preferred_channel, opt_out, contact_number, email FROM patients WHERE id = ?',
    [patientId]);
  const [appointments] = await pool.execute(
    `SELECT id, kind, starts_at, provider, location, channel, status
       FROM appointments WHERE patient_id = ? ORDER BY starts_at DESC LIMIT 40`, [patientId]);
  const [outbound] = await pool.execute(
    `SELECT id, rendered_body AS body, status, sent_at, delivered_at, template_key, channel, created_at
       FROM outbound_messages
      WHERE patient_id = ? AND status IN ('sent','delivered')
      ORDER BY created_at DESC LIMIT 40`, [patientId]);
  const [inbound] = await pool.execute(
    `SELECT id, body, action, channel, created_at, handled_at
       FROM inbound_messages WHERE patient_id = ? ORDER BY created_at DESC LIMIT 40`, [patientId]);
  const [followUps] = await pool.execute(
    `SELECT id, due_date, reason, status FROM follow_ups
      WHERE patient_id = ? ORDER BY due_date DESC LIMIT 40`, [patientId]);

  const timeline = [
    ...outbound.map((m) => ({
      id: `out-${m.id}`, direction: 'clinic', body: m.body, at: m.sent_at ?? m.created_at,
      status: m.status, channel: m.channel, templateKey: m.template_key,
    })),
    ...inbound.map((m) => ({
      id: `in-${m.id}`, direction: 'me', body: m.body, at: m.created_at,
      status: m.handled_at ? 'answered' : 'waiting', channel: m.channel, action: m.action,
    })),
  // Chronological, oldest first: a conversation reads downward, and the newest
  // line belongs at the bottom, next to the box the patient writes in. The LIMIT
  // above still keeps the most recent forty of each side, so this sorts a window,
  // not the whole history.
  ].sort((a, b) => String(a.at).localeCompare(String(b.at)));

  const next = appointments
    .filter((a) => ['booked', 'confirmed'].includes(a.status) && new Date(a.starts_at) >= new Date())
    .sort((a, b) => String(a.starts_at).localeCompare(String(b.starts_at)))[0] ?? null;

  return {
    patient: {
      id: patient.id, name: patient.name, category: patient.category,
      preferredChannel: patient.preferred_channel, optOut: Boolean(patient.opt_out),
      hasNumber: Boolean(patient.contact_number), hasEmail: Boolean(patient.email),
    },
    nextAppointment: next ? rowToAppointment({ ...next, patient_name: patient.name }) : null,
    appointments: appointments.map((a) => rowToAppointment({ ...a, patient_name: patient.name })),
    followUps: followUps.map((f) => ({
      id: f.id, dueDate: f.due_date, reason: f.reason, status: f.status,
    })),
    timeline,
  };
}
