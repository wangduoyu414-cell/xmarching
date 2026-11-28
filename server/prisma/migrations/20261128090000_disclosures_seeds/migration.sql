-- AlterTable
ALTER TABLE `organizations` ADD COLUMN `founding_benefits` TEXT NULL,
    ADD COLUMN `founding_obligations` TEXT NULL;

-- CreateTable
CREATE TABLE `disclosures` (
    `id` CHAR(26) NOT NULL,
    `relation_type` VARCHAR(30) NOT NULL,
    `statement` JSON NOT NULL,
    `targets` JSON NOT NULL,
    `starts_at` DATETIME(3) NULL,
    `ends_at` DATETIME(3) NULL,
    `public` BOOLEAN NOT NULL DEFAULT false,
    `deleted_at` DATETIME(3) NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `disclosures_public_starts_at_ends_at_idx`(`public`, `starts_at`, `ends_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `seed_program_entries` (
    `id` CHAR(26) NOT NULL,
    `program` VARCHAR(16) NOT NULL,
    `target_type` VARCHAR(20) NOT NULL,
    `target_id` CHAR(26) NOT NULL,
    `contact_note` TEXT NULL,
    `status` VARCHAR(16) NOT NULL DEFAULT 'CANDIDATE',
    `owner` CHAR(26) NULL,
    `benefits` TEXT NULL,
    `obligations` TEXT NULL,
    `follow_up_at` DATETIME(3) NULL,
    `deleted_at` DATETIME(3) NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `seed_program_entries_status_follow_up_at_idx`(`status`, `follow_up_at`),
    UNIQUE INDEX `seed_program_entries_program_target_type_target_id_key`(`program`, `target_type`, `target_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
