ALTER TABLE `activity_events` ADD COLUMN `origin` VARCHAR(10) NOT NULL DEFAULT 'SERVER';
CREATE TABLE `activity_event_teams` (
  `event_id` CHAR(26) NOT NULL, `team_id` CHAR(26) NOT NULL,
  PRIMARY KEY (`event_id`, `team_id`),
  INDEX `activity_event_teams_team_id_event_id_idx` (`team_id`, `event_id`),
  CONSTRAINT `activity_event_teams_event_id_fkey` FOREIGN KEY (`event_id`) REFERENCES `activity_events` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE TABLE `team_activity_changes` (
  `id` CHAR(26) NOT NULL, `team_id` CHAR(26) NOT NULL,
  `kind` VARCHAR(20) NOT NULL, `dedupe_key` VARCHAR(191) NOT NULL,
  `at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`), UNIQUE INDEX `team_activity_changes_dedupe_key_key` (`dedupe_key`),
  INDEX `team_activity_changes_team_id_at_idx` (`team_id`, `at`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE INDEX `metric_snapshots_season_year_date_metric_idx` ON `metric_snapshots` (`season_year`, `date`, `metric`);
