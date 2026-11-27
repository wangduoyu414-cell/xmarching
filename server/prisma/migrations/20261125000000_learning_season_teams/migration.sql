-- AlterTable
ALTER TABLE `event_results` ADD COLUMN `award` VARCHAR(30) NULL,
    ADD COLUMN `award_label` JSON NULL;

-- AlterTable
ALTER TABLE `events` ADD COLUMN `alliance_role` ENUM('HOST', 'ORGANIZER', 'CO_ORGANIZER', 'PARTICIPANT', 'LISTED') NOT NULL DEFAULT 'HOST',
    ADD COLUMN `date_precision` ENUM('DAY', 'MONTH', 'TBD') NOT NULL DEFAULT 'DAY',
    ADD COLUMN `official_url` VARCHAR(500) NULL,
    ADD COLUMN `organizer` JSON NULL,
    MODIFY `registration_mode` ENUM('CONTACT', 'ONLINE', 'EXTERNAL') NOT NULL DEFAULT 'CONTACT';

-- AlterTable
ALTER TABLE `expert_specialties` ADD COLUMN `track` BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE `favorites` MODIFY `target_type` ENUM('WORK', 'EVENT') NOT NULL;

-- AlterTable
ALTER TABLE `files` MODIFY `purpose` ENUM('AVATAR', 'REGISTRATION_ATTACHMENT', 'CONTENT_IMAGE', 'BANNER_IMAGE', 'QR_CODE', 'DOCUMENT', 'RESULT_IMPORT', 'REGISTRATION_DOCUMENT') NOT NULL;

-- AlterTable
ALTER TABLE `leaders` ADD COLUMN `region` JSON NULL,
    ADD COLUMN `region_code` VARCHAR(10) NULL;

-- AlterTable
ALTER TABLE `registrations` ADD COLUMN `team_intro` VARCHAR(1000) NULL,
    ADD COLUMN `team_photo_file_id` CHAR(26) NULL;

-- AlterTable
ALTER TABLE `status_logs` MODIFY `entity_type` ENUM('REGISTRATION', 'ORDER', 'MEMBERSHIP', 'ENROLLMENT') NOT NULL;

-- AlterTable
ALTER TABLE `vote_items` ADD COLUMN `team_id` CHAR(26) NULL,
    MODIFY `work_id` CHAR(26) NULL;

-- CreateTable
CREATE TABLE `season_documents` (
    `id` CHAR(26) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `season_id` CHAR(26) NOT NULL,
    `file_id` CHAR(26) NOT NULL,
    `title` JSON NOT NULL,
    `sort` INTEGER NOT NULL DEFAULT 0,

INDEX `season_documents_season_id_sort_idx`(`season_id`, `sort`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `event_notices` (
    `event_id` CHAR(26) NOT NULL,
    `kind` VARCHAR(30) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `sent_count` INTEGER NOT NULL DEFAULT 0,

PRIMARY KEY (`event_id`, `kind`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `registration_documents` (
    `id` CHAR(26) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `registration_id` CHAR(26) NOT NULL,
    `kind` ENUM('CERTIFICATE', 'JUDGE_AUDIO', 'OTHER') NOT NULL,
    `file_id` CHAR(26) NOT NULL,
    `title` VARCHAR(100) NOT NULL,
    `sort` INTEGER NOT NULL DEFAULT 0,
    `created_by` CHAR(26) NULL,

INDEX `registration_documents_registration_id_sort_idx`(`registration_id`, `sort`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `enrollments` (
    `id` CHAR(26) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `no` VARCHAR(20) NOT NULL,
    `article_id` CHAR(26) NOT NULL,
    `user_id` CHAR(26) NOT NULL,
    `contact_name` VARCHAR(50) NOT NULL,
    `contact_phone_country` VARCHAR(6) NOT NULL,
    `contact_phone` VARCHAR(20) NOT NULL,
    `contact_email` VARCHAR(254) NULL,
    `organization` VARCHAR(100) NULL,
    `participant_count` INTEGER NOT NULL,
    `participants` JSON NOT NULL,
    `remark` VARCHAR(500) NULL,
    `quote` JSON NOT NULL,
    `status` ENUM('SUBMITTED', 'AWAITING_PAYMENT', 'CONFIRMED', 'REJECTED', 'CANCELLED', 'REFUNDED') NOT NULL,
    `active_key` VARCHAR(80) NULL,
    `approved_at` DATETIME(3) NULL,
    `paid_at` DATETIME(3) NULL,
    `payment_method` ENUM('OFFLINE_WECHAT', 'OFFLINE_ALIPAY', 'BANK_TRANSFER', 'CASH', 'PAYPAL_MANUAL', 'OTHER', 'WECHAT_PAY', 'ALIPAY', 'PAYPAL') NULL,
    `payment_remark` VARCHAR(200) NULL,
    `reject_reason` VARCHAR(200) NULL,
    `cancel_reason` VARCHAR(200) NULL,
    `cancelled_by` ENUM('USER', 'ADMIN', 'SYSTEM') NULL,
    `admin_remark` VARCHAR(500) NULL,
    `locale` VARCHAR(10) NOT NULL,
    `submitted_at` DATETIME(3) NOT NULL,

UNIQUE INDEX `enrollments_no_key`(`no`),
    UNIQUE INDEX `enrollments_active_key_key`(`active_key`),
    INDEX `enrollments_article_id_status_idx`(`article_id`, `status`),
    INDEX `enrollments_user_id_created_at_idx`(`user_id`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `courses` (
    `id` CHAR(26) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `sort` INTEGER NOT NULL DEFAULT 0,
    `version` INTEGER NOT NULL DEFAULT 0,
    `created_by` CHAR(26) NULL,
    `updated_by` CHAR(26) NULL,
    `deleted_at` DATETIME(3) NULL,
    `translation_meta` JSON NULL,
    `slug` VARCHAR(80) NOT NULL,
    `track` VARCHAR(30) NOT NULL,
    `level` ENUM('BEGINNER', 'INTERMEDIATE', 'ADVANCED') NOT NULL,
    `title` JSON NOT NULL,
    `summary` JSON NULL,
    `description` JSON NULL,
    `cover_file_id` CHAR(26) NULL,
    `teacher_id` CHAR(26) NULL,
    `access` ENUM('LOGIN', 'MEMBER') NOT NULL DEFAULT 'LOGIN',
    `status` ENUM('DRAFT', 'PUBLISHED', 'OFFLINE') NOT NULL,
    `published_at` DATETIME(3) NULL,

UNIQUE INDEX `courses_slug_key`(`slug`),
    INDEX `courses_track_level_status_idx`(`track`, `level`, `status`),
    INDEX `courses_teacher_id_idx`(`teacher_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `lessons` (
    `id` CHAR(26) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `sort` INTEGER NOT NULL DEFAULT 0,
    `version` INTEGER NOT NULL DEFAULT 0,
    `created_by` CHAR(26) NULL,
    `updated_by` CHAR(26) NULL,
    `deleted_at` DATETIME(3) NULL,
    `translation_meta` JSON NULL,
    `course_id` CHAR(26) NOT NULL,
    `title` JSON NOT NULL,
    `summary` JSON NULL,
    `video` JSON NOT NULL,
    `free_preview` BOOLEAN NOT NULL DEFAULT false,

INDEX `lessons_course_id_sort_idx`(`course_id`, `sort`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `lesson_progress` (
    `user_id` CHAR(26) NOT NULL,
    `lesson_id` CHAR(26) NOT NULL,
    `course_id` CHAR(26) NOT NULL,
    `position_sec` INTEGER NOT NULL DEFAULT 0,
    `duration_sec` INTEGER NULL,
    `completed` BOOLEAN NOT NULL DEFAULT false,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

INDEX `lesson_progress_user_id_course_id_updated_at_idx`(`user_id`, `course_id`, `updated_at`),
    PRIMARY KEY (`user_id`, `lesson_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE UNIQUE INDEX `vote_items_campaign_id_team_id_key` ON `vote_items`(`campaign_id`, `team_id`);

-- Data: shared discipline dictionary. Rename only rows that still carry the original defaults.
UPDATE `expert_specialties`
SET `name` = JSON_OBJECT('zh-CN', '行进编导', 'en', 'Marching choreography', 'zh-TW', '行進編導', 'ja', 'マーチング振付', 'ko', '마칭 안무', 'es', 'Coreografía de marcha', 'fr', 'Chorégraphie de marche', 'de', 'Marsch-Choreografie')
WHERE `code` = 'DRILL_DESIGN' AND JSON_UNQUOTE(JSON_EXTRACT(`name`, '$."zh-CN"')) = '队形设计';

UPDATE `expert_specialties`
SET `name` = JSON_OBJECT('zh-CN', '行进指挥', 'en', 'Marching conducting', 'zh-TW', '行進指揮', 'ja', 'マーチング指揮', 'ko', '마칭 지휘', 'es', 'Dirección de marcha', 'fr', 'Direction de marche', 'de', 'Marschdirigat')
WHERE `code` = 'CONDUCTING' AND JSON_UNQUOTE(JSON_EXTRACT(`name`, '$."zh-CN"')) = '指挥';

INSERT INTO `expert_specialties` (`code`, `name`, `enabled`, `sort`, `track`, `created_at`, `updated_at`)
SELECT 'MARCHING', JSON_OBJECT('zh-CN', '行进', 'en', 'Marching', 'zh-TW', '行進', 'ja', 'マーチング', 'ko', '마칭', 'es', 'Marcha', 'fr', 'Marche', 'de', 'Marsch'), TRUE, -1, TRUE, NOW(3), NOW(3)
FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM `expert_specialties` WHERE `code` = 'MARCHING');

UPDATE `expert_specialties` SET `track` = TRUE WHERE `code` IN ('MARCHING', 'COLOR_GUARD', 'PERCUSSION', 'DRILL_DESIGN');

-- Data: admin-only upload purpose for certificates and judge recordings.
UPDATE `site_settings`
SET `value` = JSON_SET(`value`, '$.REGISTRATION_DOCUMENT', JSON_OBJECT('mime', JSON_ARRAY('application/pdf', 'image/jpeg', 'image/png', 'audio/mpeg', 'audio/mp4'), 'maxBytes', 52428800, 'bucket', 'PRIVATE'))
WHERE `key` = 'upload.limits' AND JSON_EXTRACT(`value`, '$.REGISTRATION_DOCUMENT') IS NULL;

-- Data: nameplate order requested for Liu Xinbo (only when the imported order is unchanged).
UPDATE `experts`
SET `bio` = JSON_SET(`bio`, '$."zh-CN"', REPLACE(JSON_UNQUOTE(JSON_EXTRACT(`bio`, '$."zh-CN"')), '<li>XMarching国际行进艺术联盟主席</li><li>原中国人民解放军军乐团编导、行进指挥</li>', '<li>原中国人民解放军军乐团编导、行进指挥</li><li>XMarching国际行进艺术联盟主席</li>'))
WHERE JSON_UNQUOTE(JSON_EXTRACT(`bio`, '$."zh-CN"')) LIKE '%<li>XMarching国际行进艺术联盟主席</li><li>原中国人民解放军军乐团编导、行进指挥</li>%';

UPDATE `experts`
SET `bio` = JSON_SET(`bio`, '$.en', REPLACE(JSON_UNQUOTE(JSON_EXTRACT(`bio`, '$.en')), '<li>President, Xmarching Arts International</li><li>Former choreographer and marching conductor, PLA Military Band</li>', '<li>Former choreographer and marching conductor, PLA Military Band</li><li>President, Xmarching Arts International</li>'))
WHERE JSON_UNQUOTE(JSON_EXTRACT(`bio`, '$.en')) LIKE '%<li>President, Xmarching Arts International</li><li>Former choreographer and marching conductor, PLA Military Band</li>%';
