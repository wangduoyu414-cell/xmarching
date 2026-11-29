-- AlterTable
ALTER TABLE `events` ADD COLUMN `judge_names` JSON NULL,
    ADD COLUMN `results_published_at` DATETIME(3) NULL,
    ADD COLUMN `scoring_explanation` JSON NULL;

-- CreateTable
CREATE TABLE `results_inquiries` (
    `id` CHAR(26) NOT NULL,
    `event_id` CHAR(26) NOT NULL,
    `team_id` CHAR(26) NOT NULL,
    `registration_id` CHAR(26) NOT NULL,
    `submitted_by` CHAR(26) NOT NULL,
    `item` VARCHAR(200) NOT NULL,
    `question` TEXT NOT NULL,
    `evidence_file_ids` JSON NOT NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'SUBMITTED',
    `answer` TEXT NULL,
    `answered_by` CHAR(26) NULL,
    `answered_at` DATETIME(3) NULL,
    `answer_due_at` DATETIME(3) NOT NULL,
    `publish_anonymized` BOOLEAN NOT NULL DEFAULT false,
    `public_summary` TEXT NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `results_inquiries_event_id_status_idx`(`event_id`, `status`),
    INDEX `results_inquiries_team_id_created_at_idx`(`team_id`, `created_at`),
    INDEX `results_inquiries_status_answer_due_at_idx`(`status`, `answer_due_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- Historical publication time was not stored; preserve the earliest surviving published timestamp.
UPDATE events e JOIN (SELECT event_id, MIN(updated_at) AS released_at FROM event_results WHERE published = true GROUP BY event_id) r ON r.event_id = e.id
SET e.results_published_at = r.released_at WHERE e.results_published_at IS NULL;
