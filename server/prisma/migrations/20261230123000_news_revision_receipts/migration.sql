CREATE TABLE `news_revision_receipts` (
    `batch_id` CHAR(26) NOT NULL,
    `article_id` CHAR(26) NOT NULL,
    `admin_id` CHAR(26) NOT NULL,
    `grant_id` CHAR(26) NULL,
    `field` VARCHAR(16) NOT NULL,
    `locale` VARCHAR(16) NOT NULL,
    `status` VARCHAR(48) NOT NULL,
    `base_version` INTEGER NOT NULL,
    `draft_version` INTEGER NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    INDEX `news_revision_receipts_admin_id_created_at_idx`(`admin_id`, `created_at`),
    PRIMARY KEY (`batch_id`, `article_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
