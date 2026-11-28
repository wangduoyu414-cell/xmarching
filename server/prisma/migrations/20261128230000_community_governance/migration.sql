-- AlterTable
ALTER TABLE `files` MODIFY `purpose` ENUM('COMMUNITY_IMAGE', 'HOMEWORK_MEDIA', 'HOMEWORK_FEEDBACK', 'YEARBOOK_COVER', 'VERIFICATION_EVIDENCE', 'AVATAR', 'REGISTRATION_ATTACHMENT', 'CONTENT_IMAGE', 'BANNER_IMAGE', 'QR_CODE', 'DOCUMENT', 'RESULT_IMPORT', 'REGISTRATION_DOCUMENT', 'SHARE_POSTER') NOT NULL;

-- CreateTable
CREATE TABLE `community_spaces` (
    `id` CHAR(26) NOT NULL,
    `code` VARCHAR(80) NOT NULL,
    `name` VARCHAR(200) NOT NULL,
    `kind` VARCHAR(30) NOT NULL,
    `scope_type` VARCHAR(20) NOT NULL,
    `scope_id` VARCHAR(64) NOT NULL,
    `section_code` VARCHAR(64) NULL,
    `tier` VARCHAR(20) NOT NULL,
    `im_group_id` VARCHAR(64) NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
    `sort` INTEGER NOT NULL DEFAULT 0,
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `community_spaces_code_key`(`code`),
    INDEX `community_spaces_scope_type_scope_id_status_idx`(`scope_type`, `scope_id`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `space_members` (
    `id` CHAR(26) NOT NULL,
    `space_id` CHAR(26) NOT NULL,
    `user_id` CHAR(26) NOT NULL,
    `role` VARCHAR(20) NOT NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
    `muted_until` DATETIME(3) NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `space_members_user_id_status_idx`(`user_id`, `status`),
    UNIQUE INDEX `space_members_space_id_user_id_key`(`space_id`, `user_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `community_posts` (
    `id` CHAR(26) NOT NULL,
    `space_id` CHAR(26) NOT NULL,
    `type` VARCHAR(20) NOT NULL,
    `parent_id` CHAR(26) NULL,
    `author_user_id` CHAR(26) NOT NULL,
    `persona_snapshot` JSON NOT NULL,
    `title` VARCHAR(200) NULL,
    `body` TEXT NOT NULL,
    `structured` JSON NOT NULL,
    `file_ids` JSON NOT NULL,
    `visibility` VARCHAR(20) NOT NULL,
    `status` VARCHAR(30) NOT NULL DEFAULT 'DRAFT',
    `accepted_answer_id` CHAR(26) NULL,
    `expert_checked_by` CHAR(26) NULL,
    `expert_checked_at` DATETIME(3) NULL,
    `is_brand_content` BOOLEAN NOT NULL DEFAULT false,
    `sponsor_org_id` CHAR(26) NULL,
    `locale` VARCHAR(10) NOT NULL DEFAULT 'zh-CN',
    `useful_count` INTEGER NOT NULL DEFAULT 0,
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `community_posts_space_id_status_created_at_idx`(`space_id`, `status`, `created_at`),
    INDEX `community_posts_parent_id_status_idx`(`parent_id`, `status`),
    INDEX `community_posts_author_user_id_status_idx`(`author_user_id`, `status`),
    INDEX `community_posts_sponsor_org_id_created_at_idx`(`sponsor_org_id`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `community_reactions` (
    `id` CHAR(26) NOT NULL,
    `target_type` VARCHAR(30) NOT NULL,
    `target_id` CHAR(26) NOT NULL,
    `user_id` CHAR(26) NOT NULL,
    `kind` VARCHAR(20) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `community_reactions_target_type_target_id_user_id_kind_key`(`target_type`, `target_id`, `user_id`, `kind`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `entity_tags` (
    `id` CHAR(26) NOT NULL,
    `content_type` VARCHAR(30) NOT NULL,
    `content_id` CHAR(26) NOT NULL,
    `entity_type` VARCHAR(20) NOT NULL,
    `entity_id` CHAR(26) NOT NULL,
    `source` VARCHAR(20) NOT NULL,
    `confirmed` BOOLEAN NOT NULL DEFAULT false,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `entity_tags_entity_type_entity_id_confirmed_idx`(`entity_type`, `entity_id`, `confirmed`),
    UNIQUE INDEX `entity_tags_content_type_content_id_entity_type_entity_id_key`(`content_type`, `content_id`, `entity_type`, `entity_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `trust_levels` (
    `user_id` CHAR(26) NOT NULL,
    `level` INTEGER NOT NULL DEFAULT 0,
    `points` INTEGER NOT NULL DEFAULT 0,
    `override_level` INTEGER NULL,
    `reasons` JSON NOT NULL,
    `computed_at` DATETIME(3) NOT NULL,
    `version` INTEGER NOT NULL DEFAULT 1,

    PRIMARY KEY (`user_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `contribution_ledger` (
    `id` CHAR(26) NOT NULL,
    `user_id` CHAR(26) NOT NULL,
    `kind` VARCHAR(40) NOT NULL,
    `points` INTEGER NOT NULL,
    `ref_type` VARCHAR(30) NOT NULL,
    `ref_id` VARCHAR(64) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `contribution_ledger_user_id_created_at_idx`(`user_id`, `created_at`),
    UNIQUE INDEX `contribution_ledger_user_id_kind_ref_type_ref_id_key`(`user_id`, `kind`, `ref_type`, `ref_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `learning_credits` (
    `id` CHAR(26) NOT NULL,
    `user_id` CHAR(26) NOT NULL,
    `hours` DOUBLE NOT NULL,
    `source` VARCHAR(30) NOT NULL,
    `ref_id` CHAR(26) NOT NULL,
    `year` INTEGER NOT NULL,
    `approved_by` CHAR(26) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `learning_credits_user_id_year_idx`(`user_id`, `year`),
    UNIQUE INDEX `learning_credits_user_id_source_ref_id_key`(`user_id`, `source`, `ref_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `moderation_cases` (
    `id` CHAR(26) NOT NULL,
    `target_type` VARCHAR(30) NOT NULL,
    `target_id` CHAR(26) NOT NULL,
    `target_version` INTEGER NOT NULL,
    `author_user_id` CHAR(26) NULL,
    `scope_id` CHAR(26) NULL,
    `trigger` VARCHAR(30) NOT NULL,
    `original` TEXT NOT NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'OPEN',
    `requires_human` BOOLEAN NOT NULL DEFAULT true,
    `machine_verdict` VARCHAR(200) NULL,
    `decision` VARCHAR(20) NULL,
    `reason` TEXT NULL,
    `decided_by` CHAR(26) NULL,
    `decided_at` DATETIME(3) NULL,
    `sla_due_at` DATETIME(3) NOT NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `moderation_cases_target_type_target_id_status_idx`(`target_type`, `target_id`, `status`),
    INDEX `moderation_cases_status_sla_due_at_idx`(`status`, `sla_due_at`),
    INDEX `moderation_cases_author_user_id_created_at_idx`(`author_user_id`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `community_reports` (
    `id` CHAR(26) NOT NULL,
    `target_type` VARCHAR(30) NOT NULL,
    `target_id` CHAR(26) NOT NULL,
    `reporter_user_id` CHAR(26) NOT NULL,
    `reason` VARCHAR(200) NOT NULL,
    `detail` TEXT NULL,
    `case_id` CHAR(26) NOT NULL,
    `qualified` BOOLEAN NOT NULL DEFAULT false,
    `valid` BOOLEAN NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `community_reports_case_id_qualified_valid_idx`(`case_id`, `qualified`, `valid`),
    UNIQUE INDEX `community_reports_target_type_target_id_reporter_user_id_key`(`target_type`, `target_id`, `reporter_user_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `community_sanctions` (
    `id` CHAR(26) NOT NULL,
    `user_id` CHAR(26) NOT NULL,
    `level` VARCHAR(20) NOT NULL,
    `scope_type` VARCHAR(20) NOT NULL,
    `scope_id` VARCHAR(64) NOT NULL,
    `until` DATETIME(3) NULL,
    `reason` TEXT NOT NULL,
    `case_id` CHAR(26) NOT NULL,
    `revoked_at` DATETIME(3) NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `community_sanctions_user_id_revoked_at_until_idx`(`user_id`, `revoked_at`, `until`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `community_appeals` (
    `id` CHAR(26) NOT NULL,
    `case_id` CHAR(26) NOT NULL,
    `user_id` CHAR(26) NOT NULL,
    `text` TEXT NOT NULL,
    `evidence_file_ids` JSON NOT NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'PENDING',
    `decision_reason` TEXT NULL,
    `decided_by` CHAR(26) NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `community_appeals_case_id_key`(`case_id`),
    INDEX `community_appeals_user_id_status_idx`(`user_id`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `moderation_keywords` (
    `id` CHAR(26) NOT NULL,
    `term` VARCHAR(200) NOT NULL,
    `action` VARCHAR(20) NOT NULL,
    `enabled` BOOLEAN NOT NULL DEFAULT true,
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `moderation_keywords_term_key`(`term`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `community_digests` (
    `id` CHAR(26) NOT NULL,
    `user_id` CHAR(26) NOT NULL,
    `week` CHAR(10) NOT NULL,
    `post_ids` JSON NOT NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'DRAFT',
    `approved_by` CHAR(26) NULL,
    `sent_at` DATETIME(3) NULL,
    `provider` VARCHAR(20) NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `community_digests_status_created_at_idx`(`status`, `created_at`),
    UNIQUE INDEX `community_digests_user_id_week_key`(`user_id`, `week`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `community_posts` ADD CONSTRAINT `community_posts_space_id_fkey` FOREIGN KEY (`space_id`) REFERENCES `community_spaces`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `community_posts` ADD CONSTRAINT `community_posts_author_user_id_fkey` FOREIGN KEY (`author_user_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- Add a private upload purpose without altering existing upload settings.
UPDATE site_settings SET value=JSON_SET(value,'$.COMMUNITY_IMAGE',JSON_OBJECT('mime',JSON_ARRAY('image/jpeg','image/png','image/webp'),'maxBytes',10485760,'bucket','PRIVATE')),version=version+1
WHERE `key`='upload.limits' AND JSON_EXTRACT(value,'$.COMMUNITY_IMAGE') IS NULL;

-- Public spaces are configuration. Availability still follows the disabled-by-default community flag and section policy.
INSERT INTO community_spaces (id, code, name, kind, scope_type, scope_id, tier, sort, updated_at) VALUES
('00000000000000000000000001', 'general', '综合', 'SQUARE_SECTION', 'PLATFORM', 'PLATFORM', 'PUBLIC', 1, CURRENT_TIMESTAMP(3)),
('00000000000000000000000002', 'brass', '铜管', 'SQUARE_SECTION', 'PLATFORM', 'PLATFORM', 'PUBLIC', 2, CURRENT_TIMESTAMP(3)),
('00000000000000000000000003', 'woodwind', '木管', 'SQUARE_SECTION', 'PLATFORM', 'PLATFORM', 'PUBLIC', 3, CURRENT_TIMESTAMP(3)),
('00000000000000000000000004', 'percussion', '打击乐', 'SQUARE_SECTION', 'PLATFORM', 'PLATFORM', 'PUBLIC', 4, CURRENT_TIMESTAMP(3)),
('00000000000000000000000005', 'guard', '旗舞', 'SQUARE_SECTION', 'PLATFORM', 'PLATFORM', 'PUBLIC', 5, CURRENT_TIMESTAMP(3)),
('00000000000000000000000006', 'drill', '行进', 'SQUARE_SECTION', 'PLATFORM', 'PLATFORM', 'PUBLIC', 6, CURRENT_TIMESTAMP(3));
