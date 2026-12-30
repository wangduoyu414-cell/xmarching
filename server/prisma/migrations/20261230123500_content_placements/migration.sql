CREATE TABLE `content_placements` (
    `key` VARCHAR(64) NOT NULL,
    `version` INTEGER NOT NULL,
    `entries` JSON NOT NULL,
    `updated_at` DATETIME(3) NOT NULL,
    `updated_by` CHAR(26) NOT NULL,
    PRIMARY KEY (`key`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `article_dispatch` (
    `article_id` CHAR(26) NOT NULL,
    `version` INTEGER NOT NULL,
    `tags` JSON NOT NULL,
    `attempts` INTEGER NOT NULL DEFAULT 0,
    `available_at` DATETIME(3) NOT NULL,
    INDEX `article_dispatch_available_at_idx`(`available_at`),
    PRIMARY KEY (`article_id`, `version`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
