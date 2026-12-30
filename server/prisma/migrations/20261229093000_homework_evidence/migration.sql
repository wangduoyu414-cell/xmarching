ALTER TABLE `homework`
  ADD COLUMN `evidence_since` DATETIME(3) NULL,
  ADD INDEX `homework_deadline_idx` (`status`, `due_at`, `reminded_at`);
