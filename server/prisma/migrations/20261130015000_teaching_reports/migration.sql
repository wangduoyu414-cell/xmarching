CREATE TABLE `teaching_reports` (
 `id` CHAR(26) NOT NULL, `team_id` CHAR(26) NOT NULL,
 `from_date` CHAR(10) NOT NULL, `to_date` CHAR(10) NOT NULL,
 `title` VARCHAR(200) NOT NULL, `summary` TEXT NOT NULL,
 `achievements` TEXT NOT NULL, `next_steps` TEXT NOT NULL,
 `metrics` JSON NOT NULL, `methodology` TEXT NOT NULL,
 `generated_at` DATETIME(3) NOT NULL, `created_by` CHAR(26) NOT NULL,
 `version` INTEGER NOT NULL DEFAULT 1,
 `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3), `updated_at` DATETIME(3) NOT NULL,
 PRIMARY KEY (`id`), INDEX `teaching_reports_team_id_created_at_idx` (`team_id`, `created_at`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
