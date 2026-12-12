-- Associate only new collections with their actual consent. Historical rows are not guessed.
ALTER TABLE `homework_submissions`
  ADD COLUMN `recording_consent_id` CHAR(26) NULL,
  ADD COLUMN `recording_revoked_at` DATETIME(3) NULL,
  ADD INDEX `homework_submissions_recording_consent_id_idx` (`recording_consent_id`);
