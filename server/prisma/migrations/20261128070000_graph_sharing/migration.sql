-- AlterTable
ALTER TABLE `files` MODIFY `purpose` ENUM('AVATAR', 'REGISTRATION_ATTACHMENT', 'CONTENT_IMAGE', 'BANNER_IMAGE', 'QR_CODE', 'DOCUMENT', 'RESULT_IMPORT', 'REGISTRATION_DOCUMENT', 'SHARE_POSTER') NOT NULL;

-- CreateTable
CREATE TABLE `follows` (
    `id` CHAR(26) NOT NULL,
    `user_id` CHAR(26) NOT NULL,
    `target_type` VARCHAR(16) NOT NULL,
    `target_id` CHAR(26) NOT NULL,
    `level` VARCHAR(16) NOT NULL DEFAULT 'DIGEST',
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `follows_target_type_target_id_idx`(`target_type`, `target_id`),
    UNIQUE INDEX `follows_user_id_target_type_target_id_key`(`user_id`, `target_type`, `target_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `verify_codes` (
    `code` VARCHAR(32) NOT NULL,
    `target_type` VARCHAR(32) NOT NULL,
    `target_id` CHAR(26) NOT NULL,
    `issued_to` CHAR(26) NULL,
    `revoked_at` DATETIME(3) NULL,
    `reason` VARCHAR(200) NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `verify_codes_target_type_target_id_idx`(`target_type`, `target_id`),
    PRIMARY KEY (`code`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `share_cards` (
    `id` CHAR(26) NOT NULL,
    `target_type` VARCHAR(32) NOT NULL,
    `target_id` CHAR(26) NOT NULL,
    `template` VARCHAR(32) NOT NULL,
    `file_id` CHAR(26) NOT NULL,
    `source_code` VARCHAR(48) NOT NULL,
    `verify_code` VARCHAR(32) NULL,
    `created_by` CHAR(26) NOT NULL,
    `creator_type` VARCHAR(8) NOT NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `share_cards_source_code_key`(`source_code`),
    UNIQUE INDEX `share_cards_verify_code_key`(`verify_code`),
    INDEX `share_cards_created_by_created_at_idx`(`created_by`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;


-- Existing event followers retain immediate notices and original timestamps.
INSERT INTO `follows` (`id`,`user_id`,`target_type`,`target_id`,`level`,`created_at`,`updated_at`)
SELECT CONCAT('0', UPPER(LEFT(SHA2(CONCAT(`user_id`,':',`target_id`),256),25))), `user_id`, 'EVENT', `target_id`, 'INSTANT', `created_at`, `updated_at`
FROM `favorites` WHERE `target_type`='EVENT';
DELETE FROM `favorites` WHERE `target_type`='EVENT';
ALTER TABLE `favorites` MODIFY `target_type` ENUM('WORK') NOT NULL;
