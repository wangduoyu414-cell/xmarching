-- AlterTable
ALTER TABLE `files` MODIFY `purpose` ENUM('VERIFICATION_EVIDENCE', 'AVATAR', 'REGISTRATION_ATTACHMENT', 'CONTENT_IMAGE', 'BANNER_IMAGE', 'QR_CODE', 'DOCUMENT', 'RESULT_IMPORT', 'REGISTRATION_DOCUMENT', 'SHARE_POSTER') NOT NULL;

-- CreateTable
CREATE TABLE `verifications` (
    `id` CHAR(26) NOT NULL,
    `subject_type` VARCHAR(20) NOT NULL,
    `subject_id` CHAR(26) NOT NULL,
    `type` VARCHAR(30) NOT NULL,
    `applicant_id` CHAR(26) NOT NULL,
    `evidence_file_ids` JSON NOT NULL,
    `evidence_text_cipher` TEXT NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'PENDING',
    `reviewer_id` CHAR(26) NULL,
    `reviewed_at` DATETIME(3) NULL,
    `valid_to` DATETIME(3) NULL,
    `reject_reason` TEXT NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `verifications_subject_type_subject_id_type_status_idx`(`subject_type`, `subject_id`, `type`, `status`),
    INDEX `verifications_applicant_id_status_idx`(`applicant_id`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `claims` (
    `id` CHAR(26) NOT NULL,
    `subject_type` VARCHAR(20) NOT NULL,
    `subject_id` CHAR(26) NOT NULL,
    `claimant_id` CHAR(26) NOT NULL,
    `evidence_file_ids` JSON NOT NULL,
    `evidence_text_cipher` TEXT NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'PENDING',
    `active_subject_key` VARCHAR(64) NULL,
    `auto_rule_key` VARCHAR(80) NULL,
    `grant` JSON NULL,
    `reviewer_id` CHAR(26) NULL,
    `reviewed_at` DATETIME(3) NULL,
    `reason` TEXT NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `claims_active_subject_key_key`(`active_subject_key`),
    INDEX `claims_claimant_id_status_idx`(`claimant_id`, `status`),
    INDEX `claims_subject_type_subject_id_status_idx`(`subject_type`, `subject_id`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `claim_intents` (
    `id` CHAR(26) NOT NULL,
    `team_name` VARCHAR(200) NOT NULL,
    `team_id` CHAR(26) NULL,
    `contact_name` VARCHAR(200) NOT NULL,
    `contact_phone_cipher` VARCHAR(1024) NOT NULL,
    `persona` VARCHAR(200) NOT NULL,
    `handled` BOOLEAN NOT NULL DEFAULT false,
    `handled_by` CHAR(26) NULL,
    `handled_at` DATETIME(3) NULL,
    `handle_reason` TEXT NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `claim_intents_handled_created_at_idx`(`handled`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- Add the private evidence upload setting without replacing operator limits.
UPDATE `site_settings` SET `value` = JSON_INSERT(`value`, '$.VERIFICATION_EVIDENCE', JSON_OBJECT('mime', JSON_ARRAY('application/pdf','image/jpeg','image/png'), 'maxBytes', 10485760, 'bucket', 'PRIVATE')), `version` = `version` + 1
WHERE `key` = 'upload.limits' AND JSON_CONTAINS_PATH(`value`, 'one', '$.VERIFICATION_EVIDENCE') = 0;
