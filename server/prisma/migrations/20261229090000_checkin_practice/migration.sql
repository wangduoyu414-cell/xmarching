ALTER TABLE `check_ins`
  ADD COLUMN `practiced_at` DATETIME(3) NULL,
  ADD COLUMN `practice_section_code` VARCHAR(64) NULL;
