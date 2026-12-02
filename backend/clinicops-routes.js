// backend/clinicops-routes.js
//
// The HTTP surface of the clinic console. Everything here is staff-only except
// the inbound webhook, which is exported separately because a provider calls it,
// not a person — and it is mounted above the staff gate in server.js for exactly
// that reason.
import { Router } from 'express';
import {
  addToWaitlist, cancelAppointment, clinicOverview, createAppointment,
  enqueueFor, findAppointment, listAppointments, listInbound, listMessages, listTasks,
  receiveInbound, resolveTask, tickClinic, httpError,
} from './clinicops.js';

export const router = Router();
export const publicRouter = Router();

const wrap = (fn) => (req, res, next) => fn(req, res, next).catch(next);

// ── the console opens here ─────────────────────────────────────────────────
router.get('/overview', wrap(async (_req, res) => res.json({ overview: await clinicOverview() })));

router.get('/appointments', wrap(async (req, res) => {
  const { from, to, status, patient } = req.query;
  res.json({ appointments: await listAppointments({
    from: from ? String(from) : null,
    to: to ? String(to) : null,
    status: status ? String(status) : null,
    patientId: patient ? String(patient) : null,
  }) });
}));

router.post('/appointments', wrap(async (req, res) => {
  if (req.session.user.role === 'student') throw httpError(403, 'This area is for clinic staff.', 'FORBIDDEN_ROLE');
  res.status(201).json(await createAppointment(req.body, req.session.user));
}));

router.get('/appointments/:id', wrap(async (req, res) =>
  res.json({ appointment: await findAppointment(Number(req.params.id)) })));

router.post('/appointments/:id/cancel', wrap(async (req, res) => {
  res.json(await cancelAppointment(Number(req.params.id), req.body?.reason, req.session.user));
}));

/** Re-plan the windows for an appointment, e.g. after a channel correction. */
router.post('/appointments/:id/plan', wrap(async (req, res) =>
  res.json(await enqueueFor(Number(req.params.id), req.session.user))));

// ── the outbox ─────────────────────────────────────────────────────────────
router.get('/messages', wrap(async (req, res) =>
  res.json({ messages: await listMessages({ status: req.query.status ? String(req.query.status) : null }) })));

router.get('/replies', wrap(async (_req, res) =>
  res.json({ replies: await listInbound() })));

// ── the queue a person works ───────────────────────────────────────────────
router.get('/tasks', wrap(async (req, res) =>
  res.json({ tasks: await listTasks({
    status: req.query.status ? String(req.query.status) : 'open',
    role: req.query.role ? String(req.query.role) : null,
  }) })));

router.post('/tasks/:id/resolve', wrap(async (req, res) =>
  res.json(await resolveTask(Number(req.params.id), req.session.user, req.body?.note))));

router.post('/waitlist', wrap(async (req, res) =>
  res.status(201).json(await addToWaitlist(req.body))));

/**
 * Development lever: run one dispatch pass now instead of waiting for the worker.
 * Guarded by SIMULATE_CHANNELS so it cannot become a production shorthand.
 */
router.post('/_tick', wrap(async (req, res) => {
  if (process.env.SIMULATE_CHANNELS === 'false') {
    throw httpError(404, 'No API endpoint at this path.', 'NOT_FOUND');
  }
  res.json(await tickClinic());
}));

// ── the provider's webhook ─────────────────────────────────────────────────
publicRouter.post('/inbound', wrap(async (req, res) => {
  const channel = String(req.body?.channel ?? 'sms');
  if (!['sms', 'whatsapp', 'email', 'voice'].includes(channel)) {
    throw httpError(400, 'channel must be sms, whatsapp, email or voice.', 'VALIDATION');
  }
  res.status(201).json(await receiveInbound({
    channel,
    from: req.body?.from ?? null,
    body: req.body?.body ?? '',
    appointmentId: req.body?.appointmentId ? Number(req.body.appointmentId) : null,
  }));
}));
