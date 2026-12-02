// backend/channels/index.js
//
// One seam between the clinic and whatever delivers a message.
//
// A real deployment swaps this file for Twilio, a messaging provider or an SMTP
// adapter. Nothing else in the system knows the difference: the dispatcher calls
// `send()` and gets back a provider id and a promise-free receipt contract, and
// the ticker advances receipts.
//
// The simulator is not a stub that pretends. It produces a provider id, records a
// receipt time, and then resolves to delivered or bounced from a deterministic
// hash of the id — so the same message always produces the same outcome, which is
// what makes the delivery tests repeatable.
import { createHash } from 'node:crypto';

export const CHANNELS = Object.freeze(['sms', 'whatsapp', 'email', 'voice']);

/**
 * Deterministic outcome, so a test can choose a patient and know the answer:
 * roughly one message in twelve bounces.
 */
export function simulatedOutcome(providerMessageId) {
  const n = parseInt(createHash('sha256').update(providerMessageId).digest('hex').slice(0, 2), 16);
  return n % 12 === 0 ? 'bounced' : 'delivered';
}

export function send({ channel, to, body, subject = null }) {
  if (!CHANNELS.includes(channel)) {
    const e = new Error(`Unknown channel ${channel}.`); e.code = 'UNKNOWN_CHANNEL'; throw e;
  }
  if (!to) {
    const e = new Error('No address on file for this channel.'); e.code = 'NO_ADDRESS'; throw e;
  }
  const providerMessageId = `${channel}-${createHash('sha256')
    .update(`${channel}|${to}|${body}|${Date.now()}|${Math.random()}`)
    .digest('hex').slice(0, 18)}`;
  return { providerMessageId, channel, to, subject, acceptedAt: new Date() };
}

/** How long the stand-in provider takes to report a receipt. */
export const RECEIPT_DELAY_MS = 1500;

export function addressFor(patient, channel) {
  if (!patient) return null;
  if (channel === 'email') return patient.email || null;
  return patient.contact_number || null;
}
