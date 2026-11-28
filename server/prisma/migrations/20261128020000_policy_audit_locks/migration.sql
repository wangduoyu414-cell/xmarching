-- Preserve lock transitions alongside values, including lock-only updates.
ALTER TABLE `policy_audits`
  ADD COLUMN `before_locked` BOOLEAN NULL,
  ADD COLUMN `after_locked` BOOLEAN NOT NULL DEFAULT FALSE;
