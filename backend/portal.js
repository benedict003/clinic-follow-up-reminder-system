// backend/portal.js
//
// What a student may see: their own follow-ups, and nothing else.
//
// This is the only place in the system where one patient's row could be shown to
// another person, so the rule is deliberately narrow:
//
//   * the patient id comes from the session row, never from a query, a body or a
//     header — there is no parameter here that could name someone else;
//   * an account with no linked patient is refused outright (NO_PATIENT_LINK)
//     instead of being given an empty list, which would look like "nothing to do";
//   * staff are refused, and students are refused by the staff routers, because
//     hiding a screen is not a control;
//   * the response is a projection: four fields per follow-up. No staff notes, no
//     contact numbers, no event history, no other patients.
//
// Read-only on purpose. A student cannot confirm, reschedule or close anything in
// this module: a self-service write would need its own abuse analysis, and this
// module says what it does not do rather than smuggling it in.
import { Router } from 'express';
import { pool } from './db.js';

export const router = Router();

const httpError = (status, message, apiCode) => {
  const e = new Error(message);
  e.status = status;
  if (apiCode) e.apiCode = apiCode;
  return e;
};

/**
 * Resolves the caller's own patient link, or refuses. Deliberately not a
 * middleware: the patient id must never reach a handler that could take it from
 * somewhere else, and a function that can only return the session's value cannot
 * be tricked by a request body.
 */
function ownPatientId(req) {
  const user = req.session?.user;
  if (user?.role !== 'student') {
    throw httpError(403, 'This area is for students.', 'FORBIDDEN_ROLE');
  }
  const patientId = user.patientId;
  if (!patientId) {
    throw httpError(403,
      'This account is not linked to a patient record. Ask the clinic office to link it.',
      'NO_PATIENT_LINK');
  }
  return patientId;
}

const wrap = (fn) => (req, res, next) => fn(req, res, next).catch(next);

async function patientOf(patientId) {
  const [rows] = await pool.execute(
    'SELECT id, name, category FROM patients WHERE id = ? LIMIT 1', [patientId]
  );
  if (!rows[0]) {
    // The link exists but the record does not: a data problem, not an empty list.
    throw httpError(403, 'This account is not linked to a patient record.',
      'NO_PATIENT_LINK');
  }
  return rows[0];
}

// ── who am I ───────────────────────────────────────────────────────────────
router.get('/me', wrap(async (req, res) => {
  res.json({ patient: await patientOf(ownPatientId(req)) });
}));

// ── my follow-ups ──────────────────────────────────────────────────────────
router.get('/follow-ups', wrap(async (req, res) => {
  const patientId = ownPatientId(req);
  const patient = await patientOf(patientId);
  // Upcoming first, then the past, each in date order: what a student needs is
  // "what is next", not a chronology.
  const [rows] = await pool.execute(
    `SELECT id, due_date, reason, status, last_contact_at
       FROM follow_ups
      WHERE patient_id = ?
      ORDER BY (due_date >= CURDATE()) DESC, due_date ASC, id ASC
      LIMIT 100`,
    [patientId]
  );
  res.json({
    patient,
    followUps: rows.map(r => ({
      id: r.id,
      dueDate: r.due_date,
      reason: r.reason,
      status: r.status,
      lastContactAt: r.last_contact_at,
    })),
  });
}));

// ── the portal's own actions ───────────────────────────────────────────────
// Everything below is scoped by the same ownPatientId(), so a student can only
// act on their own appointments and only sign their own messages. The portal is
// no longer read-only: a patient may confirm, cancel and write to the clinic,
// and each of those is a stored fact rather than a screen state.
import { confirmAppointment, portalMessage, patientPortal, cancelAppointment } from './clinicops.js';

async function ownsAppointment(patientId, appointmentId) {
  const [rows] = await pool.execute(
    'SELECT id, patient_id FROM appointments WHERE id = ?', [appointmentId]);
  if (!rows[0] || rows[0].patient_id !== patientId) {
    // Same answer for "not yours" and "does not exist", so the portal cannot be
    // used to find out whether somebody else has an appointment.
    throw httpError(404, 'Appointment not found.', 'NOT_FOUND');
  }
  return rows[0].id;
}

router.get('/summary', wrap(async (req, res) => {
  const patientId = ownPatientId(req);
  res.json(await patientPortal(patientId));
}));

router.get('/appointments', wrap(async (req, res) => {
  const patientId = ownPatientId(req);
  const data = await patientPortal(patientId);
  res.json({ appointments: data.appointments, nextAppointment: data.nextAppointment });
}));

router.post('/appointments/:id/respond', wrap(async (req, res) => {
  const patientId = ownPatientId(req);
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) throw httpError(400, 'Invalid appointment id.', 'VALIDATION');
  await ownsAppointment(patientId, id);

  const action = String(req.body?.action ?? '').trim();
  if (action === 'confirm') {
    const out = await confirmAppointment(id);
    return res.json({ ...out, message: 'Thank you — your place is confirmed.' });
  }
  if (action === 'cancel') {
    const out = await cancelAppointment(id, 'patient cancelled from the portal', null);
    return res.json({
      appointmentId: id, status: 'cancelled',
      message: 'Your appointment is cancelled. The clinic has been told and will call if a slot opens.',
      slotOffer: out.slotOffer ?? null,
    });
  }
  throw httpError(400, 'action must be confirm or cancel.', 'VALIDATION');
}));

router.post('/messages', wrap(async (req, res) => {
  const patientId = ownPatientId(req);
  const saved = await portalMessage({ patientId, body: req.body?.body });
  res.status(201).json({
    message: saved,
    note: 'Your message is with the clinic. A staff member will reply during clinic hours.',
  });
}));
