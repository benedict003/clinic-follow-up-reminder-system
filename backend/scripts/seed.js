// backend/scripts/seed.js
//
// Fictional data for a working demonstration: staff, students, a roster worth
// looking at, and a first board that is not empty.
//
// Module 18 added the student role and a first board. Module 19 adds what the
// clinic console needs: every patient reachable on a channel, so a reminder has
// somewhere to go.
import { pool } from '../db.js';
import { passwordHash } from '../auth.js';

const PASSWORD = process.env.LAB_PASSWORD;
if (!PASSWORD || PASSWORD.length < 12) {
  console.error('Set $env:LAB_PASSWORD (12+ characters) before seeding.');
  process.exit(1);
}

const users = [
  { username: 'nurse1',   name: 'Nurse One',           role: 'nurse',   patientId: null },
  { username: 'doctor1',  name: 'Doctor One',          role: 'doctor',  patientId: null },
  { username: 'student1', name: 'Fictional Student A', role: 'student', patientId: '2026-00001' },
  { username: 'student2', name: 'Fictional Student B', role: 'student', patientId: '2026-00002' },
];

const patients = [
  ['2026-00001', 'Fictional Student A', 'student'],
  ['2026-00002', 'Fictional Student B', 'student'],
  ['E-0001',     'Fictional Employee C', 'employee'],
  ['2026-00003', 'Fictional Student D', 'student'],
  ['2026-00004', 'Fictional Student E', 'student'],
  ['2026-00005', 'Fictional Student F', 'student'],
  ['2026-00006', 'Fictional Student G', 'student'],
  ['2026-00007', 'Fictional Student H', 'student'],
  ['2026-00008', 'Fictional Student I', 'student'],
  ['2026-00009', 'Fictional Student J', 'student'],
  ['2026-00010', 'Fictional Student K', 'student'],
  ['2026-00011', 'Fictional Student L', 'student'],
  ['2026-00012', 'Fictional Student M', 'student'],
  ['E-0002',     'Fictional Employee N', 'employee'],
  ['E-0003',     'Fictional Employee O', 'employee'],
  ['E-0004',     'Fictional Employee P', 'employee'],
  ['2026-00013', 'Fictional Student Q', 'student'],
  ['2026-00014', 'Fictional Student R', 'student'],
  ['2026-00015', 'Fictional Student S', 'student'],
  ['2026-00016', 'Fictional Student T', 'student'],
];

const daysFromToday = (n) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const followUps = [
  ['2026-00003', -14, 'Blood pressure recheck after medication change'],
  ['E-0001',      -8, 'Annual wellness follow-up'],
  ['2026-00005',  -6, 'Dressing change review'],
  ['2026-00007',  -2, 'Repeat lipid panel review'],
  ['2026-00001',   0, 'Follow-up on the sprained ankle'],
  ['2026-00009',   0, 'Immunisation catch-up'],
  ['2026-00011',   3, 'Asthma inhaler technique review'],
  ['E-0003',       7, 'Hearing test results discussion'],
  ['2026-00013',  10, 'Nutrition plan check-in'],
  ['2026-00015',  14, 'Post-consultation review'],
];

for (const u of users) {
  await pool.execute(
    `INSERT INTO users (username, name, role, patient_id, password_hash)
     VALUES (?,?,?,?,?)
     ON DUPLICATE KEY UPDATE name=VALUES(name), role=VALUES(role), patient_id=VALUES(patient_id)`,
    [u.username, u.name, u.role, u.patientId, passwordHash(PASSWORD)]
  );
  console.log(`user ${u.username} (${u.role}${u.patientId ? `, patient ${u.patientId}` : ''}) ready`);
}

// Module 19 columns arrive with migration 19. The seed still works without them
// and says so, because a seed that throws on a fresh clone is a support ticket.
const [colRows] = await pool.query(
  `SELECT COUNT(*) AS n FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'patients' AND COLUMN_NAME = 'preferred_channel'`
);
const clinicColumns = Number(colRows[0].n) > 0;

let seq = 0;
for (const [id, name, category] of patients) {
  seq += 1;
  const phone = `+63 900 300 ${String(seq).padStart(4, '0')}`;
  const email = `${id.toLowerCase()}@example.test`;
  if (clinicColumns) {
    await pool.execute(
      `INSERT INTO patients (id, name, category, contact_number, email, preferred_channel, opt_out)
       VALUES (?,?,?,?,?,'sms',0)
       ON DUPLICATE KEY UPDATE name=VALUES(name), contact_number=VALUES(contact_number),
         email=VALUES(email)`,
      [id, name, category, phone, email]
    );
  } else {
    await pool.execute(
      `INSERT INTO patients (id, name, category, contact_number) VALUES (?,?,?,?)
       ON DUPLICATE KEY UPDATE name=VALUES(name), contact_number=VALUES(contact_number)`,
      [id, name, category, phone]
    );
  }
}
console.log(`patients ready: ${patients.length}${clinicColumns ? ', each with a number and a mailbox' : ' (run migrate:19 for channels and opt-out)'}`);

const [[{ n }]] = await pool.query('SELECT COUNT(*) AS n FROM follow_ups');
if (Number(n) > 0) {
  console.log(`follow-ups left alone: ${n} already present`);
} else {
  for (const [patientId, offset, reason] of followUps) {
    await pool.execute(
      `INSERT INTO follow_ups (patient_id, due_date, reason, created_by, created_at)
       VALUES (?,?,?,1,UTC_TIMESTAMP(3))`,
      [patientId, daysFromToday(offset), reason]
    );
  }
  console.log(`follow-ups ready: ${followUps.length} (3 past due, 2 due today, 5 ahead)`);
}

// ── a first appointment for the portal students ────────────────────────────
// The patient portal is only worth looking at if there is something in it. Two
// fictional bookings for the two student accounts, planned like any other, so a
// student sees a next visit, a reminder and a way to confirm it on first login.
const [apptCols] = await pool.query(
  `SELECT COUNT(*) AS n FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'appointments' AND COLUMN_NAME = 'starts_at'`
);
if (Number(apptCols[0].n) > 0) {
  const [[{ n: apptCount }]] = await pool.query('SELECT COUNT(*) AS n FROM appointments');
  if (Number(apptCount) === 0) {
    const at = (days, hour, minute) => {
      const d = new Date();
      d.setDate(d.getDate() + days);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} `
        + `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00`;
    };
    const bookings = [
      ['2026-00001', at(5, 9, 30), 'Dr. Cruz', 'Room 3', 'Follow-up on the sprained ankle'],
      ['2026-00002', at(12, 14, 0), 'Dr. Reyes', 'Room 1', 'Dressing change review'],
    ];
    // Plan the reminders through the same code the API uses, so a seeded booking
    // behaves like a real one: the portal then shows clinic messages, not only the
    // patient's side of the conversation.
    const { enqueueFor } = await import('../clinicops.js');
    for (const [patientId, startsAt, provider, location, note] of bookings) {
      const [res] = await pool.execute(
        `INSERT INTO appointments (patient_id, kind, starts_at, provider, location, channel, status, created_at, updated_at)
         VALUES (?, 'visit', ?, ?, ?, 'sms', 'booked', ?, ?)`,
        [patientId, startsAt, provider, location, new Date().toISOString(), new Date().toISOString()]
      );
      await enqueueFor(res.insertId, null);
    }
    console.log(`appointments ready: ${bookings.length} (one each for student1 and student2)`);
  } else {
    console.log(`appointments left alone: ${apptCount} already present`);
  }
}

console.log('Seed complete. No real personal data was used.');
await pool.end();
