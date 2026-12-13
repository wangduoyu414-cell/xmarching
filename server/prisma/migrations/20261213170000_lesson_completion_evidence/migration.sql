-- Keep legacy course completions intact. Only a newly verified attempt supplies dated evidence.
ALTER TABLE `lesson_progress`
  ADD COLUMN `passed_at` DATETIME(3) NULL,
  ADD COLUMN `passed_timeline_version` INTEGER NULL;

ALTER TABLE `homework_submissions`
  ADD COLUMN `lesson_passed_at` DATETIME(3) NULL,
  ADD COLUMN `lesson_timeline_version` INTEGER NULL;

ALTER TABLE `homework_expired_attempts`
  ADD COLUMN `returned_at` DATETIME(3) NULL;
