-- Preserve only the consent reference and explicit access-withdrawal fact across normal cleanup.
ALTER TABLE `homework_expired_attempts`
  ADD COLUMN `recording_consent_id` CHAR(26) NULL,
  ADD COLUMN `recording_revoked_at` DATETIME(3) NULL,
  ADD INDEX `homework_expired_attempts_recording_consent_id_idx` (`recording_consent_id`);
