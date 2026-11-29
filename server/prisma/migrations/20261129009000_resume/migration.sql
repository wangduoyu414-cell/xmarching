-- CreateTable
CREATE TABLE `resume_privacy` (
    `user_id` CHAR(26) NOT NULL,
    `item_key` VARCHAR(100) NOT NULL,
    `visibility` VARCHAR(20) NOT NULL DEFAULT 'PRIVATE',
    `version` INTEGER NOT NULL DEFAULT 1,
    `updated_at` DATETIME(3) NOT NULL,

    PRIMARY KEY (`user_id`, `item_key`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `resume_certificates` (
    `id` CHAR(26) NOT NULL,
    `user_id` CHAR(26) NOT NULL,
    `source_key` VARCHAR(100) NOT NULL,
    `source_fingerprint` CHAR(64) NOT NULL,
    `title` VARCHAR(200) NOT NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
    `issued_by` CHAR(26) NOT NULL,
    `issued_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `expires_at` DATETIME(3) NULL,
    `reason` VARCHAR(500) NOT NULL,
    `version` INTEGER NOT NULL DEFAULT 1,

    INDEX `resume_certificates_user_id_status_idx`(`user_id`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `resume_exports` (
    `id` CHAR(26) NOT NULL,
    `user_id` CHAR(26) NOT NULL,
    `item_keys` JSON NOT NULL,
    `fingerprint` CHAR(64) NOT NULL,
    `format` VARCHAR(20) NOT NULL,
    `visibility` VARCHAR(20) NOT NULL,
    `lang` VARCHAR(10) NOT NULL,
    `verify_code` VARCHAR(32) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `resume_exports_verify_code_key`(`verify_code`),
    INDEX `resume_exports_user_id_created_at_idx`(`user_id`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
