const num = (v, d, min, max) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : d;
};

export const cfg = Object.freeze({
  port: num(process.env.PORT, 3400, 1024, 65535),
  db: Object.freeze({
    host: process.env.DB_HOST || '127.0.0.1',
    port: num(process.env.DB_PORT, 3306, 1, 65535),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'clinic_followup_lab',
  }),
  endpoint: process.env.INTEGRATION_ENDPOINT || 'http://127.0.0.1:4699/notify',
  pollMs: num(process.env.INTEGRATION_POLL_MS, 2000, 250, 60000),
  maxAttempts: num(process.env.INTEGRATION_MAX_ATTEMPTS, 4, 1, 10),
  timeoutMs: num(process.env.INTEGRATION_TIMEOUT_MS, 3000, 500, 30000),
  baseBackoffMs: num(process.env.INTEGRATION_BACKOFF_MS, 500, 50, 30000),
  maxBackoffMs: num(process.env.INTEGRATION_MAX_BACKOFF_MS, 4000, 500, 120000),
  stuckAfterMs: num(process.env.INTEGRATION_STUCK_MS, 60000, 5000, 600000),
  devCors: process.env.DEV_CORS === 'true',
  // Module 18: a clinic reminds because a date arrived, not because a nurse
  // pressed a button. A follow-up that is due and still scheduled is queued by
  // the worker itself; the batch bounds one sweep so a thousand records coming
  // due after a holiday cannot flood the queue or the partner in one tick.
  autoQueue: process.env.AUTO_QUEUE !== 'false',
  autoQueueBatch: num(process.env.AUTO_QUEUE_BATCH, 25, 1, 200),
  // Rate limits are deployment settings. Measured in Module 16: keyed by address,
  // a clinic behind one NAT shares a single budget between every workstation, so
  // the per-user limit is the one that shapes normal use and the address limit is
  // only a flood net. Both are configurable so a deployment can raise them
  // without editing code.
  rateLimit: Object.freeze({
    userPerMinute: num(process.env.RATE_LIMIT_USER_PER_MIN, 300, 10, 100000),
    addressPerMinute: num(process.env.RATE_LIMIT_ADDRESS_PER_MIN, 3000, 10, 1000000),
    loginPerMinute: num(process.env.RATE_LIMIT_LOGIN_PER_MIN, 10, 2, 1000),
  }),
  alertRole: 'doctor',
  sessionAge: 8 * 60 * 60 * 1000,
});

/** Loopback-only: pointing at a real host becomes a startup failure. */
export function assertLocalEndpoint() {
  let u;
  try { u = new URL(cfg.endpoint); }
  catch { throw new Error('INTEGRATION_ENDPOINT is not a valid URL.'); }
  if (!['127.0.0.1', 'localhost', '::1', '[::1]'].includes(u.hostname)) {
    throw new Error('INTEGRATION_ENDPOINT must be a loopback address. Refusing to start.');
  }
  return u;
}