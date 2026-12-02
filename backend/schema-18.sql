-- backend/schema-18.sql
--
-- Module 18: the clinic gains two things it was missing.
--
--   1. A student can be a user. Until now `role` could only be nurse or doctor,
--      so the person the follow-up is about had no way into the system.
--   2. A user can be linked to the patient record they are. `patient_id` is
--      NULL for staff and for any account not yet linked.
--
-- The constraint and the index are added by scripts/migrate-18.js, because
-- MySQL and MariaDB disagree about `ADD CONSTRAINT IF NOT EXISTS`, and the
-- script asks information_schema instead of guessing.
ALTER TABLE users
  MODIFY COLUMN role ENUM('nurse','doctor','student') NOT NULL;

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS patient_id VARCHAR(50) NULL AFTER role;
