-- AlterTable
ALTER TABLE `files` MODIFY `purpose` ENUM('MATCHING_ATTACHMENT', 'OPPORTUNITY_ATTACHMENT', 'ORG_PRODUCT_IMAGE', 'ORG_INVOICE', 'GEAR_MODEL_3D', 'COMMUNITY_IMAGE', 'HOMEWORK_MEDIA', 'HOMEWORK_FEEDBACK', 'YEARBOOK_COVER', 'VERIFICATION_EVIDENCE', 'AVATAR', 'REGISTRATION_ATTACHMENT', 'CONTENT_IMAGE', 'BANNER_IMAGE', 'QR_CODE', 'DOCUMENT', 'RESULT_IMPORT', 'REGISTRATION_DOCUMENT', 'SHARE_POSTER') NOT NULL;

-- AlterTable
ALTER TABLE `guardian_requests` ADD COLUMN `target_version` INTEGER NULL;

-- CreateTable
CREATE TABLE `opportunities` (
    `id` CHAR(26) NOT NULL,
    `poster_type` VARCHAR(20) NOT NULL,
    `poster_id` VARCHAR(26) NOT NULL,
    `created_by` CHAR(26) NULL,
    `type` VARCHAR(32) NOT NULL,
    `title` VARCHAR(200) NOT NULL,
    `description` TEXT NOT NULL,
    `requirements` TEXT NOT NULL,
    `region_code` VARCHAR(32) NOT NULL,
    `starts_at` DATETIME(3) NOT NULL,
    `ends_at` DATETIME(3) NOT NULL,
    `compensation` TEXT NULL,
    `deadline` DATETIME(3) NOT NULL,
    `accepts_minors` BOOLEAN NOT NULL DEFAULT false,
    `needs_guardian_consent` BOOLEAN NOT NULL DEFAULT true,
    `status` VARCHAR(20) NOT NULL DEFAULT 'PENDING_REVIEW',
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `opportunities_status_deadline_idx`(`status`, `deadline`),
    INDEX `opportunities_poster_type_poster_id_created_at_idx`(`poster_type`, `poster_id`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `opportunity_applications` (
    `id` CHAR(26) NOT NULL,
    `opportunity_id` CHAR(26) NOT NULL,
    `opportunity_version` INTEGER NOT NULL,
    `applicant_user_id` CHAR(26) NOT NULL,
    `resume_snapshot` JSON NOT NULL,
    `message` TEXT NOT NULL,
    `attachments` JSON NOT NULL,
    `guardian_consent_id` CHAR(26) NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'SUBMITTED',
    `reason` TEXT NULL,
    `resume_confirmed_at` DATETIME(3) NULL,
    `resume_visibility` VARCHAR(20) NOT NULL DEFAULT 'PRIVATE',
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `opportunity_applications_guardian_consent_id_key`(`guardian_consent_id`),
    INDEX `opportunity_applications_applicant_user_id_status_idx`(`applicant_user_id`, `status`),
    UNIQUE INDEX `opportunity_applications_opportunity_id_applicant_user_id_key`(`opportunity_id`, `applicant_user_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `opportunity_applications` ADD CONSTRAINT `opportunity_applications_opportunity_id_fkey` FOREIGN KEY (`opportunity_id`) REFERENCES `opportunities`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- Preserve configured upload limits and feature states.
UPDATE site_settings SET value=JSON_INSERT(value,'$.OPPORTUNITY_ATTACHMENT',JSON_OBJECT('mime',JSON_ARRAY('application/pdf','image/jpeg','image/png','image/webp'),'maxBytes',20971520,'bucket','PRIVATE')),version=version+1 WHERE `key`='upload.limits' AND JSON_CONTAINS_PATH(value,'one','$.OPPORTUNITY_ATTACHMENT')=0;
