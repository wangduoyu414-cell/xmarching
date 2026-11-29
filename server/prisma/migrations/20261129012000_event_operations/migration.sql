-- CreateTable
CREATE TABLE `event_broadcasts` (
    `event_id` CHAR(26) NOT NULL,
    `mode` VARCHAR(10) NOT NULL DEFAULT 'OFF',
    `live_session_id` CHAR(26) NULL,
    `cdn_url` VARCHAR(1000) NULL,
    `fallback_url` VARCHAR(1000) NULL,
    `notice` JSON NOT NULL,
    `escalation` TEXT NOT NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `updated_by` CHAR(26) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    PRIMARY KEY (`event_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
