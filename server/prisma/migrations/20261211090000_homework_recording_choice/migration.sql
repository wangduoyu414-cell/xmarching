ALTER TABLE `homework`
    ADD COLUMN `requires_recording_consent` BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE `homework_submissions`
    ADD COLUMN `recording_viewers` VARCHAR(20) NULL;

CREATE TABLE `homework_offline_demos` (
    `homework_id` CHAR(26) NOT NULL,
    `user_key` CHAR(64) NOT NULL,
    `confirmed_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    PRIMARY KEY (`homework_id`, `user_key`),
    CONSTRAINT `homework_offline_demos_homework_id_fkey`
      FOREIGN KEY (`homework_id`) REFERENCES `homework`(`id`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
