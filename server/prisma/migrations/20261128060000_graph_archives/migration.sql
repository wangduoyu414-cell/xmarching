-- AlterTable
ALTER TABLE `registrations` ADD COLUMN `show_id` CHAR(26) NULL;

-- AlterTable
ALTER TABLE `works` ADD COLUMN `show_id` CHAR(26) NULL;

-- AlterTable
ALTER TABLE `event_results` ADD COLUMN `show_id` CHAR(26) NULL;

-- CreateTable
CREATE TABLE `people` (
    `is_minor` BOOLEAN NOT NULL DEFAULT true,
    `id` CHAR(26) NOT NULL,
    `slug` VARCHAR(200) NOT NULL,
    `display_name` VARCHAR(200) NOT NULL,
    `names` JSON NULL,
    `avatar_file_id` CHAR(26) NULL,
    `bio` JSON NULL,
    `country` VARCHAR(200) NULL,
    `city` VARCHAR(200) NULL,
    `user_id` CHAR(26) NULL,
    `expert_id` CHAR(26) NULL,
    `visibility` VARCHAR(20) NOT NULL DEFAULT 'PRIVATE',
    `status` VARCHAR(20) NOT NULL DEFAULT 'DRAFT',
    `merged_into_id` CHAR(26) NULL,
    `deleted_at` DATETIME(3) NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `people_slug_key`(`slug`),
    UNIQUE INDEX `people_user_id_key`(`user_id`),
    UNIQUE INDEX `people_expert_id_key`(`expert_id`),
    INDEX `people_status_visibility_idx`(`status`, `visibility`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `shows` (
    `id` CHAR(26) NOT NULL,
    `team_id` CHAR(26) NOT NULL,
    `season_id` CHAR(26) NOT NULL,
    `title` JSON NOT NULL,
    `theme` JSON NULL,
    `description` JSON NULL,
    `cover_file_id` CHAR(26) NULL,
    `bpm` DOUBLE NULL,
    `count_map` JSON NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'DRAFT',
    `source` VARCHAR(20) NOT NULL,
    `source_key` VARCHAR(100) NULL,
    `merged_into_id` CHAR(26) NULL,
    `deleted_at` DATETIME(3) NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `shows_source_key_key`(`source_key`),
    INDEX `shows_team_id_season_id_status_idx`(`team_id`, `season_id`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `credits` (
    `id` CHAR(26) NOT NULL,
    `show_id` CHAR(26) NOT NULL,
    `subject_type` VARCHAR(20) NOT NULL,
    `subject_id` CHAR(26) NULL,
    `name_text` VARCHAR(200) NULL,
    `role` VARCHAR(30) NOT NULL,
    `role_note` VARCHAR(200) NULL,
    `section_code` VARCHAR(64) NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'INVITED',
    `initiated_by` VARCHAR(20) NOT NULL,
    `initiator_user_id` CHAR(26) NOT NULL,
    `deal_id` CHAR(26) NULL,
    `confirmed_at` DATETIME(3) NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `credits_show_id_status_idx`(`show_id`, `status`),
    INDEX `credits_subject_type_subject_id_status_idx`(`subject_type`, `subject_id`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `music_pieces` (
    `id` CHAR(26) NOT NULL,
    `title` VARCHAR(200) NOT NULL,
    `composer` VARCHAR(200) NULL,
    `arranger` VARCHAR(200) NULL,
    `publisher` VARCHAR(200) NULL,
    `rights_status` VARCHAR(30) NOT NULL,
    `note` TEXT NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'DRAFT',
    `merged_into_id` CHAR(26) NULL,
    `deleted_at` DATETIME(3) NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `music_pieces_status_title_idx`(`status`, `title`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `show_music` (
    `id` CHAR(26) NOT NULL,
    `show_id` CHAR(26) NOT NULL,
    `music_id` CHAR(26) NOT NULL,
    `arranged_by_person_id` CHAR(26) NULL,
    `arranged_by_text` VARCHAR(200) NULL,
    `license_note` TEXT NULL,
    `sort` INTEGER NOT NULL DEFAULT 0,
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `show_music_show_id_music_id_key`(`show_id`, `music_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `mentorships` (
    `id` CHAR(26) NOT NULL,
    `mentor_person_id` CHAR(26) NOT NULL,
    `mentee_person_id` CHAR(26) NOT NULL,
    `since_year` INTEGER NULL,
    `note` TEXT NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'PENDING',
    `initiated_by` CHAR(26) NOT NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `mentorships_mentor_person_id_mentee_person_id_key`(`mentor_person_id`, `mentee_person_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `organizations` (
    `id` CHAR(26) NOT NULL,
    `slug` VARCHAR(200) NOT NULL,
    `name` JSON NOT NULL,
    `type` VARCHAR(30) NOT NULL,
    `categories` JSON NOT NULL,
    `region_code` VARCHAR(32) NOT NULL,
    `city` VARCHAR(200) NULL,
    `logo_file_id` CHAR(26) NULL,
    `intro` JSON NULL,
    `website` VARCHAR(500) NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'DRAFT',
    `claim_status` VARCHAR(20) NOT NULL DEFAULT 'UNCLAIMED',
    `membership_status` VARCHAR(20) NOT NULL DEFAULT 'NONE',
    `founding_partner` BOOLEAN NOT NULL DEFAULT false,
    `founding_partner_until` DATETIME(3) NULL,
    `partner_id` CHAR(26) NULL,
    `base_id` CHAR(26) NULL,
    `payout_status` VARCHAR(30) NOT NULL DEFAULT 'UNCONFIGURED',
    `merged_into_id` CHAR(26) NULL,
    `deleted_at` DATETIME(3) NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `organizations_slug_key`(`slug`),
    UNIQUE INDEX `organizations_partner_id_key`(`partner_id`),
    UNIQUE INDEX `organizations_base_id_key`(`base_id`),
    INDEX `organizations_region_code_status_idx`(`region_code`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `org_members` (
    `id` CHAR(26) NOT NULL,
    `org_id` CHAR(26) NOT NULL,
    `user_id` CHAR(26) NOT NULL,
    `role` VARCHAR(20) NOT NULL,
    `title` VARCHAR(200) NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `org_members_user_id_status_idx`(`user_id`, `status`),
    UNIQUE INDEX `org_members_org_id_user_id_key`(`org_id`, `user_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `org_categories` (
    `id` CHAR(26) NOT NULL,
    `code` VARCHAR(64) NOT NULL,
    `name` VARCHAR(200) NOT NULL,
    `parent_code` VARCHAR(64) NULL,
    `rfq_template_id` CHAR(26) NULL,
    `default_lead_days` INTEGER NOT NULL DEFAULT 14,
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `org_categories_code_key`(`code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

