-- backend/schema-19.sql
--
-- Module 19: the clinic operations layer. A follow-up register is not a clinic
-- service until it can book a slot, remind someone before it, hear back, and put
-- the exceptions in front of a person.
--
-- Nothing here removes or rewrites the follow-up register. `follow_ups` keeps
-- working exactly as Modules 13-18 left it. An appointment can exist on its own,
-- and `appointments.follow_up_id` links the two when a follow-up is what created
-- the booking.

-- ── an appointment, a recall, or a post-visit check-in ──────────────────────
CREATE TABLE IF NOT EXISTS appointments (
  id            INT PRIMARY KEY AUTO_INCREMENT,
  patient_id    VARCHAR(50) NOT NULL,
  follow_up_id  INT NULL,
  kind          ENUM('visit','recall','post_visit') NOT NULL DEFAULT 'visit',
  starts_at     DATETIME NOT NULL,
  duration_min  INT NOT NULL DEFAULT 30,
  provider      VARCHAR(120) NOT NULL,
  location      VARCHAR(120) NULL,
  channel       ENUM('sms','whatsapp','email','voice') NOT NULL DEFAULT 'sms',
  status        ENUM('booked','confirmed','cancelled','attended','no_show','completed')
                NOT NULL DEFAULT 'booked',
  template_key  VARCHAR(60) NULL,
  cancelled_at  DATETIME NULL,
  cancel_reason VARCHAR(200) NULL,
  created_by    INT NULL,
  created_at    DATETIME NOT NULL,
  updated_at    DATETIME NOT NULL,
  version       INT NOT NULL DEFAULT 1,
  CONSTRAINT fk_appt_patient FOREIGN KEY (patient_id) REFERENCES patients(id),
  KEY idx_appt_when (starts_at, status),
  KEY idx_appt_patient (patient_id)
) ENGINE=InnoDB;

-- ── what a patient is willing to receive, and on what ──────────────────────
ALTER TABLE patients
  ADD COLUMN IF NOT EXISTS preferred_channel ENUM('sms','whatsapp','email','voice') NOT NULL DEFAULT 'sms' AFTER category,
  ADD COLUMN IF NOT EXISTS opt_out TINYINT NOT NULL DEFAULT 0 AFTER preferred_channel,
  ADD COLUMN IF NOT EXISTS email VARCHAR(200) NULL AFTER contact_number;

-- ── approved copy, rendered from the booking, never hardcoded ──────────────
CREATE TABLE IF NOT EXISTS message_templates (
  template_key VARCHAR(60) PRIMARY KEY,
  channel     ENUM('sms','whatsapp','email','voice','any') NOT NULL DEFAULT 'any',
  subject     VARCHAR(160) NULL,
  body        VARCHAR(1000) NOT NULL,
  approved    TINYINT NOT NULL DEFAULT 1,
  note        VARCHAR(200) NULL
) ENGINE=InnoDB;

-- ── one row per message the clinic intends to send ─────────────────────────
CREATE TABLE IF NOT EXISTS outbound_messages (
  id                  BIGINT PRIMARY KEY AUTO_INCREMENT,
  appointment_id      INT NULL,
  patient_id          VARCHAR(50) NOT NULL,
  channel             ENUM('sms','whatsapp','email','voice') NOT NULL,
  template_key        VARCHAR(60) NOT NULL,
  window_key          VARCHAR(40) NOT NULL,
  dedup_key           CHAR(64) NOT NULL,
  rendered_body       VARCHAR(1200) NOT NULL,
  status              ENUM('queued','sent','delivered','bounced','failed','cancelled')
                      NOT NULL DEFAULT 'queued',
  due_at              DATETIME NOT NULL,
  provider_message_id VARCHAR(80) NULL,
  receipt_due_at      DATETIME NULL,
  sent_at             DATETIME NULL,
  delivered_at        DATETIME NULL,
  error_code          VARCHAR(40) NULL,
  created_at          DATETIME NOT NULL,
  updated_at          DATETIME NOT NULL,
  UNIQUE KEY uq_out_dedup (dedup_key),
  KEY idx_out_due (status, due_at),
  KEY idx_out_appt (appointment_id)
) ENGINE=InnoDB;

-- ── what the patient sent back ─────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS inbound_messages (
  id             BIGINT PRIMARY KEY AUTO_INCREMENT,
  patient_id     VARCHAR(50) NULL,
  appointment_id INT NULL,
  channel        ENUM('sms','whatsapp','email','voice','portal') NOT NULL,
  from_address   VARCHAR(120) NULL,
  body           VARCHAR(1000) NOT NULL,
  action         ENUM('confirm','reschedule','cancel','question','symptom','unknown')
                 NOT NULL DEFAULT 'unknown',
  handled_at     DATETIME NULL,
  handled_by     INT NULL,
  created_at     DATETIME NOT NULL,
  KEY idx_in_action (action, handled_at)
) ENGINE=InnoDB;

-- ── the queue a person actually works: front desk or clinical ──────────────
CREATE TABLE IF NOT EXISTS staff_tasks (
  id             BIGINT PRIMARY KEY AUTO_INCREMENT,
  kind           ENUM('delivery_failure','unconfirmed','clinical_handoff','waitlist','other')
                 NOT NULL,
  role           ENUM('nurse','doctor','front_desk') NOT NULL DEFAULT 'front_desk',
  appointment_id INT NULL,
  patient_id     VARCHAR(50) NULL,
  inbound_id     BIGINT NULL,
  title          VARCHAR(160) NOT NULL,
  detail         VARCHAR(1000) NULL,
  status         ENUM('open','in_progress','done') NOT NULL DEFAULT 'open',
  created_at     DATETIME NOT NULL,
  resolved_at    DATETIME NULL,
  resolved_by    INT NULL,
  KEY idx_task_open (status, role, created_at)
) ENGINE=InnoDB;

-- ── a released slot is offered to someone waiting for one ──────────────────
CREATE TABLE IF NOT EXISTS waitlist (
  id            INT PRIMARY KEY AUTO_INCREMENT,
  patient_id    VARCHAR(50) NOT NULL,
  provider      VARCHAR(120) NOT NULL,
  preferred_from DATETIME NULL,
  preferred_to   DATETIME NULL,
  created_at    DATETIME NOT NULL,
  notified_at   DATETIME NULL,
  booked_appointment_id INT NULL,
  CONSTRAINT fk_wait_patient FOREIGN KEY (patient_id) REFERENCES patients(id)
) ENGINE=InnoDB;

-- A portal message is a reply that never went through a provider. Widening the
-- enum keeps one inbox for the clinic instead of a second table nobody reads.
ALTER TABLE inbound_messages
  MODIFY COLUMN channel ENUM('sms','whatsapp','email','voice','portal') NOT NULL;

-- ── the copy that ships with the system ────────────────────────────────────
INSERT INTO message_templates (template_key, channel, subject, body, approved, note) VALUES
  ('visit_reminder_7d', 'any', NULL,
   'Hello {{name}}, this is {{clinic}}. You have an appointment with {{provider}} on {{when}}. Reply C to confirm, R to reschedule, or X to cancel.',
   1, 'Pre-visit, seven days out'),
  ('visit_reminder_3d', 'any', NULL,
   'Reminder: {{name}}, your appointment with {{provider}} is on {{when}}. Reply C to confirm, R to reschedule, or X to cancel.',
   1, 'Pre-visit, three days out'),
  ('visit_reminder_24h', 'any', NULL,
   'Your appointment with {{provider}} is tomorrow at {{time}}. Reply C to confirm or X to cancel. {{clinic}}',
   1, 'Pre-visit, twenty-four hours out'),
  ('post_visit_care', 'any', NULL,
   'Thanks for coming in today, {{name}}. Your care notes are with {{provider}}. Reply if anything changes, or call {{clinic}} if it is urgent.',
   1, 'Same day as the visit'),
  ('check_in_3d', 'any', NULL,
   'Hello {{name}}, checking in after your visit with {{provider}} on {{when}}. How are you feeling? Reply with any concern, or call {{clinic}} if it is urgent.',
   1, 'Three days after the visit')
ON DUPLICATE KEY UPDATE body = VALUES(body), approved = VALUES(approved), note = VALUES(note);
