ALTER TABLE `homework`
    ADD COLUMN `practice_target` JSON NULL;

ALTER TABLE `homework_submissions`
    ADD COLUMN `primary_comment_id` CHAR(26) NULL,
    ADD COLUMN `original_timing` JSON NULL,
    ADD COLUMN `prior_requirement` TEXT NULL,
    ADD COLUMN `alignment` JSON NULL,
    ADD COLUMN `outcome` VARCHAR(24) NULL,
    ADD COLUMN `follow_up` VARCHAR(16) NULL,
    ADD COLUMN `rechecked_at` DATETIME(3) NULL,
    ADD COLUMN `resolved_at` DATETIME(3) NULL,
    ADD INDEX `homework_submissions_homework_id_follow_up_submitted_at_idx`(`homework_id`, `follow_up`, `submitted_at`);

CREATE TABLE `homework_expired_attempts` (
    `homework_id` CHAR(26) NOT NULL,
    `user_key` CHAR(64) NOT NULL,
    `attempt` INTEGER NOT NULL,
    `submission_id` CHAR(26) NOT NULL,
    `status` VARCHAR(20) NOT NULL,
    `source_key` CHAR(64) NOT NULL,
    PRIMARY KEY (`homework_id`, `user_key`, `attempt`),
    CONSTRAINT `homework_expired_attempts_homework_id_fkey`
      FOREIGN KEY (`homework_id`) REFERENCES `homework`(`id`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
