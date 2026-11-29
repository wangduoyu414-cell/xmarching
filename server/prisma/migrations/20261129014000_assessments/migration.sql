-- AlterTable
ALTER TABLE `files` MODIFY `purpose` ENUM('ASSESSMENT_AUDIO', 'IM_MEDIA', 'MATCHING_ATTACHMENT', 'OPPORTUNITY_ATTACHMENT', 'ORG_PRODUCT_IMAGE', 'ORG_INVOICE', 'GEAR_MODEL_3D', 'COMMUNITY_IMAGE', 'HOMEWORK_MEDIA', 'HOMEWORK_FEEDBACK', 'YEARBOOK_COVER', 'VERIFICATION_EVIDENCE', 'AVATAR', 'REGISTRATION_ATTACHMENT', 'CONTENT_IMAGE', 'BANNER_IMAGE', 'QR_CODE', 'DOCUMENT', 'RESULT_IMPORT', 'REGISTRATION_DOCUMENT', 'SHARE_POSTER') NOT NULL;

-- CreateTable
CREATE TABLE `assessments` (
    `id` CHAR(26) NOT NULL,
    `user_id` CHAR(26) NOT NULL,
    `lesson_id` CHAR(26) NOT NULL,
    `kind` VARCHAR(10) NOT NULL,
    `score` DOUBLE NOT NULL,
    `completion` DOUBLE NULL,
    `metrics` JSON NOT NULL,
    `raw_file_id` CHAR(26) NULL,
    `raw_expires_at` DATETIME(3) NULL,
    `consent_id` CHAR(26) NULL,
    `check_in_ids` JSON NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `assessments_raw_file_id_key`(`raw_file_id`),
    INDEX `assessments_user_id_created_at_idx`(`user_id`, `created_at`),
    INDEX `assessments_lesson_id_created_at_idx`(`lesson_id`, `created_at`),
    INDEX `assessments_raw_expires_at_idx`(`raw_expires_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `assessment_consents` (
    `id` CHAR(26) NOT NULL,
    `user_id` CHAR(26) NOT NULL,
    `kind` VARCHAR(10) NOT NULL,
    `accepted` BOOLEAN NOT NULL DEFAULT false,
    `notice_version` INTEGER NOT NULL DEFAULT 1,
    `version` INTEGER NOT NULL DEFAULT 1,
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `assessment_consents_user_id_kind_key`(`user_id`, `kind`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;


-- Preserve existing upload limits; only supply the new private recording purpose.
UPDATE site_settings SET value=JSON_SET(value,'$.ASSESSMENT_AUDIO',JSON_OBJECT('mime',JSON_ARRAY('audio/mpeg','audio/mp4','audio/x-m4a','audio/aac','audio/webm','audio/wav'),'maxBytes',20971520,'bucket','PRIVATE')),version=version+1 WHERE `key`='upload.limits' AND JSON_EXTRACT(value,'$.ASSESSMENT_AUDIO') IS NULL;
