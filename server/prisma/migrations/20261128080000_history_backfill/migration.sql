-- AlterTable
ALTER TABLE `teams` ADD COLUMN `merged_into_id` CHAR(26) NULL;

-- CreateTable
CREATE TABLE `backfill_settings` (
    `id` VARCHAR(32) NOT NULL,
    `year_from` INTEGER NOT NULL,
    `year_to` INTEGER NOT NULL,
    `event_slugs` JSON NOT NULL,
    `note` LONGTEXT NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `backfill_batches` (
    `id` CHAR(26) NOT NULL,
    `kind` VARCHAR(16) NOT NULL,
    `file_id` CHAR(26) NOT NULL,
    `content_hash` CHAR(64) NOT NULL,
    `records` JSON NOT NULL,
    `preview` JSON NOT NULL,
    `status` VARCHAR(16) NOT NULL DEFAULT 'UPLOADED',
    `created_by` CHAR(26) NOT NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `backfill_batches_status_created_at_idx`(`status`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;


INSERT INTO backfill_settings (id,year_from,year_to,event_slugs,note,created_at,updated_at)
VALUES ('global',2026,2026,JSON_ARRAY(),'历史资料正在补录',NOW(3),NOW(3));
