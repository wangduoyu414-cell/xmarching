-- AlterTable
ALTER TABLE `knowledge_cards` ADD COLUMN `ai_provider` VARCHAR(20) NULL,
    ADD COLUMN `reviewer_user_id` CHAR(26) NULL;

-- CreateTable
CREATE TABLE `knowledge_topics` (
    `id` CHAR(26) NOT NULL,
    `slug` VARCHAR(200) NOT NULL,
    `title` VARCHAR(200) NOT NULL,
    `intro` TEXT NOT NULL,
    `items` JSON NOT NULL,
    `kind` VARCHAR(20) NOT NULL DEFAULT 'COLLECTION',
    `event_id` CHAR(26) NULL,
    `publish_at` DATETIME(3) NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'DRAFT',
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_by` CHAR(26) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `knowledge_topics_slug_key`(`slug`),
    INDEX `knowledge_topics_status_publish_at_idx`(`status`, `publish_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

