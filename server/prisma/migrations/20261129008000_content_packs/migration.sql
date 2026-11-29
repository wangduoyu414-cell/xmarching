-- CreateTable
CREATE TABLE `content_packs` (
    `event_id` CHAR(26) NOT NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'DRAFT',
    `items` JSON NOT NULL,
    `news_drafts` JSON NOT NULL,
    `provider` VARCHAR(30) NOT NULL DEFAULT 'MOCK',
    `ai_generated` BOOLEAN NOT NULL DEFAULT true,
    `published_at` DATETIME(3) NULL,
    `published_by` CHAR(26) NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `content_packs_status_created_at_idx`(`status`, `created_at`),
    PRIMARY KEY (`event_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `participation_cards` (
    `id` CHAR(26) NOT NULL,
    `event_id` CHAR(26) NOT NULL,
    `team_id` CHAR(26) NOT NULL,
    `show_id` CHAR(26) NOT NULL,
    `credit_id` CHAR(26) NOT NULL,
    `user_id` CHAR(26) NOT NULL,
    `visibility` VARCHAR(20) NOT NULL DEFAULT 'PRIVATE',
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `participation_cards_user_id_created_at_idx`(`user_id`, `created_at`),
    UNIQUE INDEX `participation_cards_event_id_credit_id_key`(`event_id`, `credit_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
